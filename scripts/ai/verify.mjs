import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertDeliveryRevision, collectDeliveryChanges, declaresVisual, inAllowedPaths, selectChecks,
  validateVerificationContract, verificationChanges, verificationLogDirectory, verificationRange, visualEvidenceState,
} from './harness-lib.mjs';
import { compareResults, runCheck } from './baseline-delta.mjs';

const args = process.argv.slice(2);
const final = args.includes('--final');
const inActions = process.env.GITHUB_ACTIONS === 'true';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const summary = {
  automated_verification: 'BLOCKED',
  visual_validation: 'NOT_APPLICABLE',
  final_verification: 'BLOCKED',
  revision: null,
};
let logDir;

class VerificationFailure extends Error {
  constructor(message, status, exitCode) {
    super(message ?? '');
    this.status = status;
    this.exitCode = exitCode;
  }
}

function block(message) {
  throw new VerificationFailure(message, 'BLOCKED', 3);
}

function safeName(value) {
  return value.replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '') || 'check';
}

function failureExcerpt(output, maxLines = 40, maxChars = 6000) {
  const lines = String(output ?? '').split(/\r?\n/).filter(Boolean);
  let excerpt = lines.slice(-maxLines).join('\n');
  if (excerpt.length > maxChars) excerpt = excerpt.slice(-maxChars);
  return excerpt;
}

function runCompact(name, command, commandArgs, cwd = process.cwd(), { fatal = true } = {}) {
  const isWindowsCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);
  const result = spawnSync(
    isWindowsCmd ? 'cmd.exe' : command,
    isWindowsCmd ? ['/d', '/s', '/c', command, ...commandArgs] : commandArgs,
    { cwd, encoding: 'utf8' },
  );
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
  const logPath = path.join(logDir, `${safeName(name)}.log`);
  fs.writeFileSync(logPath, output, 'utf8');

  if (result.status === 0) {
    console.log(JSON.stringify({ check: name, status: 'PASS', log: path.relative(process.cwd(), logPath) }));
    return true;
  }

  console.error(JSON.stringify({
    check: name,
    status: 'FAIL',
    exit_code: result.status,
    log: path.relative(process.cwd(), logPath),
    excerpt: failureExcerpt(output),
  }));
  if (fatal) throw new VerificationFailure(null, 'FAIL', result.status ?? 1);
  return false;
}

function checkDiff({ layers, untracked }) {
  const names = ['branch', 'staged', 'unstaged'];
  for (const [index, layer] of layers.entries()) {
    runCompact(`diff-check-${names[index]}`, 'git', ['diff', '--check', '--no-renames', ...layer, '--']);
  }
  const empty = process.platform === 'win32' ? 'NUL' : '/dev/null';
  for (const file of untracked) {
    const result = spawnSync('git', ['-c', 'core.safecrlf=false', 'diff', '--no-index', '--check', '--', empty, file], { encoding: 'utf8' });
    if (result.error || ![0, 1].includes(result.status) || result.stdout || result.stderr) {
      throw new VerificationFailure(`Diff check failed for ${file}: ${result.stdout || result.stderr || result.error?.message}`, 'FAIL', 1);
    }
  }
  console.log(JSON.stringify({ check: 'diff', status: 'PASS' }));
}

function verify() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const contractFile = process.env.HARNESS_TASK_CONTRACT;
  const contract = contractFile ? JSON.parse(fs.readFileSync(contractFile, 'utf8')) : {};
  if (contractFile) validateVerificationContract(contract);
  const range = verificationRange({
    override: process.env.HARNESS_BASE_REF ?? '',
    contract: contractFile ? contract : undefined,
    actions: inActions,
    eventName: process.env.GITHUB_EVENT_NAME,
    eventSha: process.env.GITHUB_SHA,
    payload: inActions ? JSON.parse(fs.readFileSync(eventPath, 'utf8')) : undefined,
  });
  const { base } = range;
  const collect = () => verificationChanges({ ...range, includeWorkingTree: !inActions });
  const result = final ? collectDeliveryChanges(range, collect, { inActions }) : { changes: collect() };
  const { changes } = result;
  if (final) summary.revision = result.revision;
  const { files } = changes;
  const checks = selectChecks(files, contract);
  if (args.includes('--always-harness') && !checks.includes('harness')) checks.push('harness');

  const requiredVisual = checks.includes('ui') || declaresVisual(contract);
  summary.visual_validation = visualEvidenceState(requiredVisual, contract.visual_validation);
  if (final && checks.includes('ui') && contractFile && !declaresVisual(contract)) {
    summary.visual_validation = 'PENDING';
    block('The Task Contract must declare the visual verification requirement');
  }
  if (contractFile) {
    const outside = files.filter(file => !inAllowedPaths(file, contract.allowed_paths));
    if (outside.length) block(`Files outside allowed_paths: ${outside.join(', ')}`);
  }

  logDir = verificationLogDirectory(contract.task_id ?? 'verification');
  let automatedStatus = 'PASS';
  console.log(JSON.stringify({ checks, files: files.length, log_dir: path.relative(process.cwd(), logDir) }));
  if (contractFile) console.log(JSON.stringify({ check: 'scope', status: 'PASS' }));
  checkDiff(changes);

  if (checks.includes('frontend')) {
    runCompact('frontend-build', npm, ['run', 'build']);
    const lintFiles = files.filter(file => /\.(mjs|js|jsx|ts|tsx)$/.test(file) && fs.existsSync(file));
    if (lintFiles.length) {
      runCompact('frontend-eslint', process.execPath, ['node_modules/eslint/bin/eslint.js', '--', ...lintFiles]);
    }
  }

  if (checks.includes('backend')) {
    function backendRun(label, cwd) {
      const result = runCheck(npm, ['test', '--prefix', 'backend'], cwd, path.join(logDir, `backend-${label}.json`));
      fs.writeFileSync(path.join(logDir, `backend-${label}.log`), result.output ?? '');
      return result;
    }

    const current = backendRun('current', process.cwd());
    if (current.status === 'blocked') block(current.reason);
    let baselineSha = null;
    let baseline = null;
    if (current.status === 'fail') {
      console.log(JSON.stringify({ check: 'backend-current', status: 'FAIL', failures: current.failed }));
      const override = !inActions ? process.env.HARNESS_BASE_SHA : undefined;
      if (override && !/^[0-9a-f]{40}$/i.test(override)) block('HARNESS_BASE_SHA must be a full commit SHA');
      const baselineRef = override || base;
      baselineSha = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${baselineRef}^{commit}`], {
        encoding: 'utf8',
      }).trim();
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'orangefamily-baseline-'));
      let added = false;
      try {
        runCompact('baseline-worktree-add', 'git', ['worktree', 'add', '--detach', temp, baselineSha]);
        added = true;
        runCompact('baseline-backend-ci', npm, ['ci', '--prefix', 'backend'], temp);
        baseline = backendRun('baseline', temp);
      } finally {
        if (added) {
          const cleaned = runCompact('baseline-worktree-remove', 'git', ['worktree', 'remove', '--force', temp], process.cwd(), { fatal: false });
          if (!cleaned) block(`Unable to remove the temporary baseline worktree: ${temp}`);
        } else {
          try { fs.rmdirSync(temp); } catch { console.error(`Baseline path retained: ${temp}`); }
        }
      }
    }

    const delta = compareResults(baseline, current);
    const status = baselineSha && baselineSha !== base ? 'FAIL_DIAGNOSTIC_BASELINE' : delta.status;
    console.log(JSON.stringify({
      check: 'backend-tests',
      status,
      effective_base: base,
      baseline_sha: baselineSha,
      current_failures: current.failed,
      baseline_failures: baseline?.failed ?? [],
      baseline_reason: baseline?.reason,
      added_failures: delta.added,
      removed_failures: delta.removed,
    }));
    if (!['PASS', 'PASS_WITH_BASELINE', 'PASS_IMPROVED'].includes(status)) {
      throw new VerificationFailure(null, status === 'BLOCKED_BASELINE' ? 'BLOCKED' : 'FAIL', 4);
    }
    automatedStatus = status;
  }

  if (checks.includes('database')) {
    runCompact('database', process.execPath, ['scripts/ai/migration-schema-check.mjs', ...files]);
  }
  if (checks.includes('documentation')) {
    runCompact('documentation', process.execPath, [
      'scripts/ai/docs-impact.mjs',
      ...(contractFile ? ['--contract', contractFile] : []),
      '--files',
      ...files,
    ]);
  }
  if (checks.includes('security')) {
    runCompact('security', process.execPath, ['scripts/ai/security-risk.mjs', ...files]);
  }
  if (checks.includes('android')) {
    const androidDir = 'mobile/orange-photos-sync-agent';
    const gradle = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    if (!fs.existsSync(`${androidDir}/${gradle}`)) {
      block('Gradle wrapper unavailable');
    }
    const command = process.platform === 'win32' ? gradle : 'sh';
    const wrapperArgs = process.platform === 'win32' ? [] : [gradle];
    runCompact('android-unit-tests', command, [...wrapperArgs, ':app:testDebugUnitTest', '--no-configuration-cache'], androidDir);
    runCompact('android-assemble', command, [...wrapperArgs, ':app:assembleDebug', '--no-configuration-cache'], androidDir);
  }
  if (checks.includes('harness')) {
    runCompact('harness', npm, ['run', 'agent:test']);
  }

  summary.automated_verification = automatedStatus;
  if (final) {
    assertDeliveryRevision(summary.revision, { inActions });
    summary.visual_validation = visualEvidenceState(requiredVisual, contract.visual_validation, summary.revision);
    summary.final_verification = ['NOT_APPLICABLE', 'EVIDENCE_VERIFIED'].includes(summary.visual_validation)
      ? 'ACCEPTED'
      : 'PENDING_VISUAL';
  }
  if (requiredVisual) console.log(JSON.stringify({ check: 'ui', status: summary.visual_validation }));
}

try {
  verify();
} catch (error) {
  const status = error instanceof VerificationFailure ? error.status : 'BLOCKED';
  if (summary.automated_verification === 'BLOCKED') summary.automated_verification = status;
  summary.final_verification = status;
  process.exitCode = error instanceof VerificationFailure ? error.exitCode : 3;
  if (error.message) console.error(error.message);
}
if (final) console.log(JSON.stringify(summary));
