import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function caseIdentity(data) {
  if (!data.name || !data.file || !data.line) return null;
  const file = path.relative(process.cwd(), data.file).split(path.sep).join('/');
  return [file, data.line, data.column, data.name];
}

export default async function* report(source) {
  const stack = [];
  const identities = new Set();
  const failed = [];
  const observed = { passed: 0, failed: 0, skipped: 0, todo: 0 };
  const diagnostics = [];
  let testStderr = '';
  let executedLeaves = 0;
  let unsupported = false;

  for await (const { type, data } of source) {
    if (type === 'test:stderr') testStderr = (testStderr + data.message).slice(-6000);
    if (type === 'test:start') {
      const identity = caseIdentity(data);
      if (data.nesting !== stack.length || !identity) unsupported = true;
      if (stack.length) stack.at(-1).hasChildren = true;
      stack.push({ identity, hasChildren: false });
    }

    if (type === 'test:pass' || type === 'test:fail') {
      const outcome = type === 'test:pass' ? 'passed' : 'failed';
      const error = data.details?.error;
      const processFailure = error && ('exitCode' in error || 'signal' in error);
      if (error && (processFailure || !['testCodeFailure', 'subtestsFailed'].includes(error.failureType))) {
        unsupported = true;
        diagnostics.push(`${data.name}: ${error.message} (${error.signal ?? error.exitCode ?? error.failureType})`);
      }
      const isSuite = data.details?.type === 'suite';
      const node = stack.pop();
      if (data.nesting !== stack.length || !node?.identity || JSON.stringify(node.identity) !== JSON.stringify(caseIdentity(data))) {
        unsupported = true;
        continue;
      }
      const skipped = data.skip != null && data.skip !== false;
      const todo = data.todo != null && data.todo !== false;
      if (!isSuite) observed[todo ? 'todo' : skipped ? 'skipped' : outcome]++;
      if (node.hasChildren || isSuite) {
        if (!skipped && !todo && outcome === 'failed' && error?.failureType !== 'subtestsFailed') unsupported = true;
        continue;
      }

      const hierarchy = [...stack.map(parent => parent.identity), node.identity];
      const identity = JSON.stringify(hierarchy);
      if (identities.has(identity)) unsupported = true;
      identities.add(identity);
      if (skipped || todo || processFailure) continue;
      if (outcome === 'failed' && error?.failureType !== 'testCodeFailure') {
        unsupported = true;
        continue;
      }
      executedLeaves++;
      if (outcome === 'failed') {
        const cause = error.cause ?? error;
        failed.push(JSON.stringify([
          hierarchy, cause.name, cause.code, String(cause.message).replaceAll(process.cwd(), '<workspace>'),
        ]));
      }
    }

    if (type === 'test:summary' && !data.file) {
      yield JSON.stringify({
        counts: data.counts, success: data.success, failed, executedLeaves, observed, diagnostics, testStderr: unsupported ? testStderr : undefined,
        unsupported: unsupported || stack.length !== 0,
      }) + '\n';
    }
  }
}

export function compareResults(baseline, current) {
  const empty = { added: [], removed: [] };
  if (current.status === 'pass') return { status: 'PASS', ...empty };
  if (current.status !== 'fail' || !current.failed.length) return { status: 'BLOCKED_BASELINE', ...empty };
  if (baseline?.status === 'pass') return { status: 'FAIL_NEW', added: current.failed, removed: [] };
  if (baseline?.status !== 'fail' || !baseline.failed.length) return { status: 'BLOCKED_BASELINE', ...empty };
  const base = new Set(baseline.failed);
  const now = new Set(current.failed);
  const added = [...now].filter(item => !base.has(item)).sort();
  const removed = [...base].filter(item => !now.has(item)).sort();
  if (added.length) return { status: 'FAIL_NEW', added, removed };
  return { status: removed.length ? 'PASS_IMPROVED' : 'PASS_WITH_BASELINE', added, removed };
}

export function runCheck(command, args, cwd, reportFile) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  if (/--test-reporter(?:-destination)?(?:=|\s|$)/.test(env.NODE_OPTIONS ?? '')) {
    return { status: 'blocked', failed: [], reason: 'Existing Node reporter settings' };
  }

  fs.closeSync(fs.openSync(reportFile, 'wx'));
  const destination = path.resolve(reportFile).split(path.sep).join('/');
  env.NODE_OPTIONS = [
    env.NODE_OPTIONS,
    `--test-reporter=${new URL(import.meta.url).href}`,
    `--test-reporter-destination="${destination}"`,
  ].filter(Boolean).join(' ');
  const isWindowsCmd = process.platform === 'win32' && command.endsWith('.cmd');
  const result = spawnSync(
    isWindowsCmd ? 'cmd.exe' : command,
    isWindowsCmd ? ['/d', '/s', '/c', command, ...args] : args,
    { cwd, env, encoding: 'utf8' },
  );
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
  let summary;
  try {
    summary = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
  } catch {
    return { status: 'blocked', failed: [], output, reason: 'Missing or invalid backend test summary' };
  }
  const { counts, success, failed, unsupported, executedLeaves, observed, diagnostics, testStderr } = summary ?? {};
  const outcomes = ['passed', 'failed', 'skipped', 'todo'];
  const fields = ['tests', 'passed', 'failed', 'skipped', 'todo', 'cancelled'];
  if (result.error || result.signal || unsupported !== false || !Array.isArray(failed) ||
      !fields.every(field => Number.isSafeInteger(counts?.[field]) && counts[field] >= 0) ||
      counts.cancelled || !Number.isSafeInteger(executedLeaves) ||
      executedLeaves < 1 || executedLeaves > counts.passed + counts.failed ||
      outcomes.some(key => observed?.[key] !== counts[key]) ||
      counts.tests !== outcomes.reduce((sum, key) => sum + counts[key], 0) ||
      failed.length > executedLeaves || failed.length !== new Set(failed).size ||
      success !== (failed.length === 0) || result.status !== (success ? 0 : 1)) {
    const detail = result.error?.message || result.signal || diagnostics?.[0];
    const reason = detail ? `Backend test infrastructure failed: ${detail}` : 'Incomplete or inconsistent backend test summary';
    return { status: 'blocked', failed: [], output: [output, testStderr].filter(Boolean).join('\n'), reason };
  }
  return { status: success ? 'pass' : 'fail', failed, output };
}
