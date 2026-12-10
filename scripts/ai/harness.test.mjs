import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { verificationLogDirectory } from './harness-lib.mjs';
import { compareResults, runCheck } from './baseline-delta.mjs';
import { classifyChangedFiles, completionResult, inAllowedPaths, resolveHarnessBaseRef, securityRisk, selectChecks, semanticBoundaryEvidence, validateCompletionContract, validateHeadingSequence } from './harness-lib.mjs';

test('allowed paths and outside scope', () => { assert.equal(inAllowedPaths('scripts/ai/verify.mjs', ['scripts/ai/**']), true); assert.equal(inAllowedPaths('src/App.jsx', ['scripts/ai/**']), false); });
test('security secrets and dangerous Android files', () => { assert.equal(securityRisk(['AndroidManifest.xml']).significant, true); assert.equal(securityRisk(['auth-service.js']).level, 'review'); });
test('selects frontend, backend, database and Android', () => { assert.deepEqual(classifyChangedFiles(['src/App.jsx']), ['diff', 'frontend', 'ui']); assert.ok(classifyChangedFiles(['backend/app.js']).includes('backend')); assert.ok(classifyChangedFiles(['docs/30-database/migration/1.sql']).includes('database')); assert.deepEqual(classifyChangedFiles(['mobile/orange-photos-sync-agent/app/src/main/X.kt']), ['diff', 'android']); });
test('Android manifest selects security', () => { assert.ok(classifyChangedFiles(['mobile/orange-photos-sync-agent/app/src/main/AndroidManifest.xml']).includes('security')); });
test('semantic boundary requires concrete evidence', () => { assert.equal(semanticBoundaryEvidence('Android Worker -> API Node', []), false); assert.equal(semanticBoundaryEvidence('Android Worker -> API Node', [{ boundary: 'Android Worker -> API Node', entrypoint: 'worker', downstream: 'api', test_file: 'test.js', integration_test: true, observed: true }]), true); });
test('API contract changes activate Android only when declared by surface', () => { assert.ok(classifyChangedFiles(['docs/20-development/API.md']).includes('documentation')); assert.ok(!classifyChangedFiles(['docs/20-development/API.md']).includes('android')); });
test('API contract task selects Android consumer review', () => { assert.ok(selectChecks(['backend/src/api.js'], { change_types: ['api-contract'] }).includes('android')); });
test('workflow and storage changes are security-sensitive', () => { assert.ok(classifyChangedFiles(['.github/workflows/verify.yml']).includes('security')); assert.ok(classifyChangedFiles(['backend/src/wasabi.js']).includes('security')); });
test('documentation paths are classified', () => { assert.ok(classifyChangedFiles(['AGENTS.md']).includes('documentation')); assert.ok(classifyChangedFiles(['.agents/RULES.md']).includes('documentation')); });
test('scope supports nested allowed paths', () => { assert.equal(inAllowedPaths('mobile/orange-photos-sync-agent/app/src/main/X.kt', ['mobile/orange-photos-sync-agent/**']), true); });
test('security risk distinguishes ordinary files', () => { assert.equal(securityRisk(['src/App.jsx']).level, 'low'); assert.equal(securityRisk(['AndroidManifest.xml']).level, 'significant'); });
test('boundary evidence needs entrypoint, downstream and test file', () => { assert.equal(semanticBoundaryEvidence('React -> Node', [{ boundary: 'React -> Node', entrypoint: 'handler', downstream: 'endpoint' }]), false); });
test('database migration is selected only for real migration paths', () => { assert.ok(classifyChangedFiles(['docs/30-database/migration/20260101_init.sql']).includes('database')); assert.ok(!classifyChangedFiles(['docs/10-architecture/DATABASE.md']).includes('database')); });
test('frontend source classification covers TypeScript and Vite', () => { assert.ok(classifyChangedFiles(['src/main.tsx']).includes('frontend')); assert.ok(classifyChangedFiles(['vite.config.js']).includes('frontend')); });
test('API/backend and Android remain separate checks', () => { const checks = classifyChangedFiles(['backend/app.js', 'mobile/orange-photos-sync-agent/app/src/main/X.kt']); assert.ok(checks.includes('backend')); assert.ok(checks.includes('android')); });
test('public/auth changes select security', () => { assert.ok(classifyChangedFiles(['backend/src/auth.js']).includes('security')); assert.ok(classifyChangedFiles(['backend/src/publicRoutes.js']).includes('security')); });
test('UI style guide selects UI and documentation', () => { const checks = classifyChangedFiles(['docs/10-architecture/UI-STYLE-GUIDE.md']); assert.ok(checks.includes('ui')); assert.ok(checks.includes('documentation')); });
test('sensitive filenames are classified without reading content', () => { assert.ok(securityRisk(['.env.production']).significant); assert.ok(securityRisk(['id_ed25519']).significant); });
test('task schema declares autonomous boundary and completion fields', () => { const schema = JSON.parse(fs.readFileSync('.codex/task-contract.schema.json', 'utf8')); assert.ok(schema.required.includes('state')); assert.ok(schema.required.includes('base_sha')); assert.ok(schema.required.includes('working_branch')); assert.ok(schema.properties.allowed_paths.minItems === 1); assert.ok(schema.properties.authorized_repositories); assert.ok(schema.properties.required_checks.items.enum.includes('harness')); assert.deepEqual(schema.properties.state.enum, ['AUTO_CONTINUE', 'BLOCKED', 'HARD_STOP', 'COMPLETE']); assert.ok(schema.properties.blockers); assert.ok(schema.properties.recovery_attempts); assert.ok(schema.properties.check_results); });
test('baseline identical failures are accepted', () => { assert.equal(compareResults({ status: 'fail', failed: ['A', 'B'] }, { status: 'fail', failed: ['B', 'A'] }).status, 'PASS_WITH_BASELINE'); });
test('baseline new failure is rejected', () => { const result = compareResults({ status: 'fail', failed: ['A'] }, { status: 'fail', failed: ['A', 'B'] }); assert.equal(result.status, 'FAIL_NEW'); assert.deepEqual(result.added, ['B']); });
test('baseline improvement is accepted', () => { assert.equal(compareResults({ status: 'fail', failed: ['A', 'B'] }, { status: 'fail', failed: ['A'] }).status, 'PASS_IMPROVED'); });
test('uncomparable baseline is blocked', () => { assert.equal(compareResults(null, { status: 'fail', failed: ['A'] }).status, 'BLOCKED_BASELINE'); });
test('harness files activate the harness check', () => { assert.ok(classifyChangedFiles(['scripts/ai/harness-lib.mjs']).includes('harness')); assert.ok(classifyChangedFiles(['.codex/task-contract.schema.json']).includes('harness')); });
test('release workflow numbered headings are consecutive', () => { const markdown = fs.readFileSync('docs/40-features/orange-photos/ANDROID_RELEASE_WORKFLOW.md', 'utf8'); const result = validateHeadingSequence(markdown); assert.equal(result.valid, true, result.errors.join('; ')); assert.equal(validateHeadingSequence('## 17. one\n## 18. updater\n## 18. duplicate').valid, false); });
test('AUTO_CONTINUE accepts pending work without blockers', () => { const result = validateCompletionContract({ state: 'AUTO_CONTINUE', acceptance_criteria: [{ id: 'pending', satisfied: false }], blockers: [] }); assert.equal(result.valid, true); });
test('AUTO_CONTINUE rejects completed work and blockers', () => { assert.equal(validateCompletionContract({ state: 'AUTO_CONTINUE', acceptance_criteria: [{ id: 'done', satisfied: true, evidence: [{}] }], blockers: [] }).valid, false); assert.equal(validateCompletionContract({ state: 'AUTO_CONTINUE', acceptance_criteria: [{ id: 'pending', satisfied: false }], blockers: [{ resolved: false, evidence: 'blocked' }] }).valid, false); });
test('COMPLETE remains strict', () => { const base = { state: 'COMPLETE', acceptance_criteria: [{ id: 'ok', satisfied: true, evidence: [{}] }], required_checks: ['harness'], check_results: [{ check: 'harness', status: 'PASS', evidence: 'pass' }], blockers: [] }; assert.equal(validateCompletionContract(base).valid, true); assert.equal(validateCompletionContract({ ...base, acceptance_criteria: [{ id: 'pending', satisfied: false }] }).valid, false); assert.equal(validateCompletionContract({ ...base, required_checks: ['harness', 'diff'] }).valid, false); assert.equal(validateCompletionContract({ ...base, visual_validation: { required: true, performed: false } }).valid, false); });
test('BLOCKED requires evidence and recovery', () => { const blocked = { state: 'BLOCKED', blockers: [{ resolved: false, evidence: 'concrete' }], recovery_attempts: [{ action: 'retry', result: 'failed' }] }; assert.equal(validateCompletionContract(blocked).valid, true); assert.equal(validateCompletionContract({ ...blocked, recovery_attempts: [] }).valid, false); assert.equal(validateCompletionContract({ ...blocked, blockers: [{ resolved: false }] }).valid, false); });
test('HARD_STOP is always terminal', () => { assert.equal(validateCompletionContract({ state: 'HARD_STOP' }).valid, false); });
test('external completion result continues until deterministic evidence is complete', () => { const contract = { task_id: 'task', acceptance_criteria: [{ id: 'done', description: 'done' }], required_checks: ['harness'] }; const pending = { task_id: 'task', state: 'AUTO_CONTINUE', acceptance_criteria: [{ id: 'done', description: 'done', satisfied: false, evidence: [] }], blockers: [], check_results: [] }; assert.equal(completionResult(contract, pending).status, 'CONTINUE'); const complete = { ...pending, state: 'COMPLETE', acceptance_criteria: [{ id: 'done', description: 'done', satisfied: true, evidence: [{}] }], check_results: [{ check: 'harness', status: 'PASS', evidence: 'node tests passed' }] }; assert.equal(completionResult(contract, complete).status, 'COMPLETE'); });
test('external completion result preserves recoverable BLOCKED for supervisor recovery', () => { const contract = { task_id: 'task', acceptance_criteria: [{ id: 'done', description: 'done' }], required_checks: [] }; const report = { task_id: 'task', state: 'BLOCKED', acceptance_criteria: [{ id: 'done', description: 'done', satisfied: false, evidence: [] }], blockers: [{ category: 'technical_unavailable', reason: 'runtime unavailable', evidence: 'safe probes failed', resolved: false }], recovery_attempts: [{ action: 'probe', result: 'failed' }], check_results: [] }; assert.equal(completionResult(contract, report).status, 'BLOCKED'); });
test('completion contract validates required semantic boundaries', () => { const base = { state: 'COMPLETE', acceptance_criteria: [{ id: 'ok', satisfied: true, evidence: [{}] }], required_checks: ['harness'], check_results: [{ check: 'harness', status: 'PASS', evidence: 'pass' }], blockers: [] }; const pending = { boundary: 'Android -> Node', required: true, satisfied: false, evidence: [] }; assert.equal(validateCompletionContract({ ...base, semantic_boundaries: [pending] }).valid, false); assert.equal(validateCompletionContract({ ...base, semantic_boundaries: [{ ...pending, satisfied: true, evidence: [{}] }] }).valid, true); });
test('legacy base ref prioritizes explicit override', () => { assert.equal(resolveHarnessBaseRef({ override: 'custom-ref', eventName: 'push', payload: { before: 'b'.repeat(40) } }), 'custom-ref'); });
test('legacy base ref uses pull request base sha', () => { const sha = 'a'.repeat(40); assert.equal(resolveHarnessBaseRef({ eventName: 'pull_request', payload: { pull_request: { base: { sha } } } }), sha); });
test('legacy base ref uses push before sha', () => { const sha = 'b'.repeat(40); assert.equal(resolveHarnessBaseRef({ eventName: 'push', payload: { before: sha } }), sha); });
test('legacy base ref rejects branch creation zero sha', () => { assert.equal(resolveHarnessBaseRef({ eventName: 'push', payload: { before: '0'.repeat(40) } }), 'origin/main'); });
test('legacy base ref falls back locally', () => { assert.equal(resolveHarnessBaseRef(), 'origin/main'); });

test("AGENTS routes semantically complex implementation tasks to the autonomous skill", () => {
  const agents = fs.readFileSync("AGENTS.md", "utf8");
  assert.match(agents, /clasificación es semántica/i);
  assert.match(agents, /No se exigen palabras mágicas/i);
  assert.match(agents, /\.agents\/skills\/autonomous-task\/SKILL\.md/);
  assert.match(agents, /\.codex\/autonomous-bootstrap\.mjs/);
  assert.match(agents, /complejidad no equivale a autorización/i);
});

test("autonomous task skill materializes a complete supervisor handoff", () => {
  const skill = fs.readFileSync(".agents/skills/autonomous-task/SKILL.md", "utf8");
  for (const field of [
    "task_id",
    "objective",
    "base_ref",
    "base_sha",
    "working_branch",
    "allowed_paths",
    "acceptance_criteria",
    "out_of_scope",
    "required_checks",
    "hard_stop_conditions",
  ]) {
    assert.match(skill, new RegExp(field));
  }
  assert.match(skill, /Activation is semantic/i);
  assert.match(skill, /Never require magic words/i);
  assert.match(skill, /\.codex\/autonomous-bootstrap\.mjs/);
  assert.match(skill, /agent\/<task-id>/);
  assert.match(skill, /prompt\.md/);
  assert.match(skill, /task-contract\.json/);
  assert.match(skill, /Complexity is not authorization/i);
  assert.match(skill, /Do not tell the user to manually run the bootstrap/i);
  assert.match(fs.readFileSync(".codex/rules/default.rules", "utf8"), /pattern\s*=\s*\["node", "\.codex\/autonomous-bootstrap\.mjs"\]/);
  assert.match(fs.readFileSync(".codex/config.toml", "utf8"), /default_permissions\s*=\s*":workspace"/);
});


test("all Codex skills expose valid routing frontmatter", () => {
  const root = ".agents/skills";
  for (const entry of fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const markdown = fs.readFileSync(`${root}/${entry.name}/SKILL.md`, "utf8");
    assert.match(markdown, /^---\r?\n/);
    assert.match(markdown, new RegExp(`^name:\\s*${entry.name.replace(/[.*+?^$()|[\\]{}]/g, "\\$&")}\\s*$`, "m"));
    assert.match(markdown, /^description:\s*\S.+$/m);
    assert.match(markdown, /\r?\n---\r?\n/);
  }
});

test("Codex agent role files use the current role metadata format", () => {
  for (const file of fs.readdirSync(".codex/agents").filter(file => file.endsWith(".toml"))) {
    const toml = fs.readFileSync(`.codex/agents/${file}`, "utf8");
    assert.match(toml, /^name\s*=\s*"[^"]+"/m);
    assert.match(toml, /^description\s*=\s*"[^"]+"/m);
    assert.match(toml, /^developer_instructions\s*=\s*"[^"]+"/m);
    assert.match(toml, /^default_permissions\s*=\s*":(?:workspace|read-only)"/m);
    assert.doesNotMatch(toml, /^role\s*=/m);
    assert.doesNotMatch(toml, /^permissions\s*=\s*"[^"]+"/m);
    assert.doesNotMatch(toml, /^instructions\s*=/m);
  }
});


test("agent instructions enforce context economy without weakening gates", () => {
  const agents = fs.readFileSync("AGENTS.md", "utf8");
  const words = agents.trim().split(/\s+/).length;
  assert.ok(words < 1200, `AGENTS.md should stay compact, got ${words} words`);
  assert.match(agents, /Economía de contexto/i);
  assert.match(agents, /rangos concretos/i);
  assert.match(agents, /logs completos se guardan en \.agent-runtime/i);
  assert.match(agents, /Task Contract -> allowed_paths -> authorized_operations -> gates/);
});

test("autonomous execution requires compact source access", () => {
  const skill = fs.readFileSync(".agents/skills/autonomous-task/SKILL.md", "utf8");
  const supervisor = fs.readFileSync("scripts/ai/autonomous-run.mjs", "utf8");
  assert.match(skill, /compact execution brief/i);
  assert.match(skill, /search\/headings\/ranges/i);
  assert.match(supervisor, /Context economy is mandatory/i);
  assert.match(supervisor, /do not reread full sources already inspected/i);
});

test("verification persists verbose logs and emits compact evidence", () => {
  const verify = fs.readFileSync("scripts/ai/verify.mjs", "utf8");
  assert.match(verify, /verificationLogDirectory\(/);
  assert.match(verify, /failureExcerpt/);
  assert.match(verify, /status: 'PASS'/);
  assert.match(verify, /excerpt: failureExcerpt/);
});


test("multi-agent concurrency stays token-economical", () => {
  const config = fs.readFileSync(".codex/config.toml", "utf8");
  const agents = fs.readFileSync("AGENTS.md", "utf8");
  const match = config.match(/max_concurrent_threads_per_session\s*=\s*(\d+)/);
  assert.ok(match, "max_concurrent_threads_per_session must be configured");
  assert.ok(Number(match[1]) <= 2, `multi-agent concurrency must stay <= 2, got ${match[1]}`);
  assert.match(config, /multi_agent\s*=\s*true/);
  assert.match(agents, /No hacer fan-out exploratorio/i);
  assert.match(agents, /como máximo un subagente especializado adicional/i);
});


test('walking skeleton verifies documentation and runs CI harness once', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'orangefamily-verify-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const write = (file, contents) => {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), contents);
  };
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Harness fixture',
    '-c', 'user.email=harness@example.invalid',
    '-c', 'commit.gpgsign=false',
    '-c', 'core.autocrlf=false',
    '-c', 'core.hooksPath=.agent-runtime/hooks',
    ...args,
  ], { cwd, encoding: 'utf8' }).trim();

  const taskContract = { task_id: 'fixture', required_checks: [] };
  const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const workflow = fs.readFileSync('.github/workflows/verify.yml', 'utf8');
  assert.match(workflow, /^permissions:\r?\n  contents: read$/m);
  assert.match(workflow, /^          persist-credentials: false$/m);
  const verifyCommand = workflow
    .split(/\r?\n/).filter(line => line.includes('run: npm run agent:verify'));
  assert.deepEqual(verifyCommand.map(line => line.trim()), [
    '- run: npm run agent:verify -- --final --always-harness',
  ]);
  const ciFlags = verifyCommand[0].split(' -- ')[1].split(' ');

  write('.gitignore', '.agent-runtime/\n');
  write('package.json', JSON.stringify(packageJson));
  for (const file of ['verify.mjs', 'harness-lib.mjs', 'baseline-delta.mjs', 'docs-impact.mjs', 'scope-check.mjs']) {
    write(`scripts/ai/${file}`, fs.readFileSync(`scripts/ai/${file}`));
  }
  write('scripts/ai/harness.test.mjs', [
    "import fs from 'node:fs';",
    "fs.appendFileSync('.agent-runtime/harness-calls', 'run\\n');",
    "if (process.env.HARNESS_FIXTURE_FAIL === 'yes') process.exitCode = 1;",
  ].join('\n'));
  for (const suite of ['autonomous-run.test.mjs', 'autonomous-bootstrap.test.mjs']) {
    write(`scripts/ai/${suite}`, 'export {};\n');
  }
  git('init', '-q');
  git('add', '--', '.gitignore', 'package.json', 'scripts/ai');
  git('commit', '-qm', 'Fixture base');
  const base = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', base);
  write('docs/example.md', '# Walking skeleton\n');
  git('add', '--', 'docs/example.md');
  git('commit', '-qm', 'Fixture documentation');
  write('docs/second.md', '# Multi-commit push fixture\n');
  git('add', '--', 'docs/second.md');
  git('commit', '-qm', 'Fixture second documentation commit');
  const head = git('rev-parse', 'HEAD');
  write('.agent-runtime/event.json', JSON.stringify({ before: base, after: head }));

  const env = {
    ...process.env,
    GITHUB_ACTIONS: '',
    GITHUB_EVENT_NAME: '',
    GITHUB_EVENT_PATH: '',
    HARNESS_BASE_REF: '',
    HARNESS_TASK_CONTRACT: '',
    HARNESS_FIXTURE_FAIL: '',
  };
  delete env.NODE_TEST_CONTEXT;
  const ci = {
    GITHUB_ACTIONS: 'true',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_EVENT_PATH: path.join(cwd, '.agent-runtime/event.json'),
    GITHUB_SHA: head,
  };
  function verify(flags, extraEnv = {}) {
    const npmArgs = ['run', 'agent:verify', '--', ...flags];
    const command = process.platform === 'win32' ? 'cmd.exe' : 'npm';
    const args = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm.cmd', ...npmArgs] : npmArgs;
    const result = spawnSync(command, args, { cwd, env: { ...env, ...extraEnv }, encoding: 'utf8' });
    assert.ifError(result.error);
    const records = result.stdout.split(/\r?\n/).filter(line => line.startsWith('{')).map(JSON.parse);
    const summaries = records.filter(record => record.final_verification);
    assert.equal(summaries.length, Number(flags.includes('--final')), result.stdout + result.stderr);
    return { status: result.status, summary: summaries[0], records, stderr: result.stderr };
  }

  const validContract = { ...taskContract, base_sha: head, allowed_paths: ['docs/**'] };
  for (const [invalid, reason] of [
    [{ ...validContract, required_checks: ['harnes'] }, /Unknown verification check: harnes/],
    [{ ...validContract, allowed_paths: undefined }, /non-empty allowed_paths/],
    [{ ...validContract, required_checks: undefined }, /must specify required_checks/],
    [{ ...validContract, task_id: '../fixture' }, /task_id must be kebab-case/],
  ]) {
    write('.agent-runtime/invalid.json', JSON.stringify(invalid));
    const result = verify(['--final'], { HARNESS_TASK_CONTRACT: '.agent-runtime/invalid.json' });
    assert.notEqual(result.status, 0);
    assert.equal(result.summary.final_verification, 'BLOCKED');
    assert.match(result.stderr, reason);
  }

  const race = `import fs from 'node:fs';
    import { execFileSync } from 'node:child_process';
    import { collectDeliveryChanges, verificationChanges, verificationRange } from './scripts/ai/harness-lib.mjs';
    const range = verificationRange();
    try {
      collectDeliveryChanges(range, () => {
        const changes = verificationChanges(range);
        fs.writeFileSync('docs/late.md', 'change');
        execFileSync('git', ['add', '--', 'docs/late.md']);
        return changes;
      });
      console.log('unexpected accepted');
    } catch (error) {
      console.log(error.message);
    }
  `;
  assert.match(execFileSync(process.execPath, ['--input-type=module', '-e', race], { cwd, env, encoding: 'utf8' }), /index changed/);
  git('rm', '--cached', '--', 'docs/late.md');
  fs.unlinkSync(path.join(cwd, 'docs/late.md'));

  const local = verify(['--final']);
  assert.equal(local.status, 0);
  assert.deepEqual(local.summary.revision.target, { kind: 'commit', id: head });
  assert.equal(local.summary.automated_verification, 'PASS');
  assert.equal(local.summary.visual_validation, 'NOT_APPLICABLE');
  assert.equal(local.summary.final_verification, 'ACCEPTED');
  assert.ok(local.records.some(record => record.check === 'documentation' && record.status === 'PASS'));
  const explicitVisual = {
    ...validContract,
    visual_validation: { required: true, performed: true, evidence: '' },
  };
  write('.agent-runtime/visual-required.json', JSON.stringify(explicitVisual));
  const pendingVisual = verify(['--final'], { HARNESS_TASK_CONTRACT: '.agent-runtime/visual-required.json' });
  assert.equal(pendingVisual.status, 0);
  assert.equal(pendingVisual.summary.final_verification, 'PENDING_VISUAL');

  const calls = path.join(cwd, '.agent-runtime/harness-calls');
  assert.equal(fs.existsSync(calls), false);

  const forced = verify(ciFlags, ci);
  assert.equal(forced.status, 0);
  assert.deepEqual(forced.summary, local.summary);
  assert.equal(forced.records.filter(record => record.check === 'harness').length, 1);
  assert.equal(fs.readFileSync(calls, 'utf8'), 'run\n');

  const failed = verify(ciFlags, { ...ci, HARNESS_FIXTURE_FAIL: 'yes' });
  assert.notEqual(failed.status, 0);
  assert.equal(failed.summary.automated_verification, 'FAIL');
  assert.equal(failed.summary.final_verification, 'FAIL');
  assert.equal(fs.readFileSync(calls, 'utf8'), 'run\nrun\n');

  write('.agent-runtime/event.json', JSON.stringify({ before: 'f'.repeat(40), after: head }));
  assert.equal(verify(ciFlags, ci).summary.final_verification, 'BLOCKED');
  write('.agent-runtime/event.json', JSON.stringify({ before: base, after: base }));
  assert.equal(verify(ciFlags, ci).summary.final_verification, 'BLOCKED');

  const branch = git('branch', '--show-current');
  const tree = git('rev-parse', 'HEAD^{tree}');
  const merge = git('commit-tree', tree, '-p', base, '-p', head, '-m', 'Fixture PR merge');
  git('checkout', '--quiet', '--detach', merge);
  const pr = { ...ci, GITHUB_EVENT_NAME: 'pull_request', GITHUB_SHA: merge };
  write('.agent-runtime/event.json', JSON.stringify({ pull_request: { base: { sha: base }, head: { sha: head } } }));
  assert.equal(verify(ciFlags, pr).summary.final_verification, 'ACCEPTED');
  write('.agent-runtime/event.json', JSON.stringify({ pull_request: { base: { sha: base }, head: { sha: base } } }));
  assert.equal(verify(ciFlags, pr).summary.final_verification, 'BLOCKED');
  git('checkout', '--quiet', branch);

  const newPath = 'docs/allowed-extra/space \u00e9.md';
  git('config', 'core.autocrlf', 'true');
  write(newPath, '# Clean addition\n');
  assert.equal(verify([]).status, 0);
  write('.agent-runtime/scope.json', JSON.stringify({ ...taskContract, base_sha: head, allowed_paths: ['docs/allowed/**'] }));
  const outside = verify([], { HARNESS_TASK_CONTRACT: '.agent-runtime/scope.json' });
  assert.notEqual(outside.status, 0);
  assert.match(outside.stderr, /outside allowed_paths/);
  write(newPath, '# Trailing whitespace  \n');
  const whitespace = verify([]);
  assert.notEqual(whitespace.status, 0);
  assert.match(whitespace.stderr, /trailing whitespace/);
  fs.unlinkSync(path.join(cwd, newPath));

  write('docs/10-architecture/UI-STYLE-GUIDE.md', '# Fixture UI\n');
  git('add', '--', 'docs/10-architecture/UI-STYLE-GUIDE.md');
  const ui = verify(['--final']);
  assert.equal(ui.status, 0);
  assert.equal(ui.summary.revision.target.kind, 'index');
  assert.equal(ui.summary.visual_validation, 'PENDING');
  assert.equal(ui.summary.final_verification, 'PENDING_VISUAL');
  write('.agent-runtime/contract.json', JSON.stringify({ ...taskContract, base_sha: base, allowed_paths: ['docs/**'] }));
  const omittedUi = verify(['--final'], { HARNESS_TASK_CONTRACT: '.agent-runtime/contract.json' });
  assert.notEqual(omittedUi.status, 0);
  assert.equal(omittedUi.summary.visual_validation, 'PENDING');
  assert.equal(omittedUi.summary.final_verification, 'BLOCKED');

  const contractFile = '.agent-runtime/contract.json';
  const task = { ...taskContract, state: 'COMPLETE', base_sha: base, allowed_paths: ['docs/**'] };
  function complete(visual) {
    const source = `import { completionResult, validateCompletionContract } from './scripts/ai/harness-lib.mjs';
      const [contract, report] = JSON.parse(process.argv[1]);
      console.log(JSON.stringify([validateCompletionContract(contract), completionResult(contract, report)]));`;
    const report = { task_id: 'fixture', state: 'COMPLETE', visual_validation: visual };
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', source, JSON.stringify([task, report])],
      { cwd, env, encoding: 'utf8' }));
  }
  assert.equal(complete()[1].reason, 'visual_requirement_missing');
  task.required_checks = ['ui'];
  task.visual_validation = { performed: true, evidence: 'old capture' };
  let completion = complete(task.visual_validation);
  assert.equal(completion[0].valid, false);
  assert.equal(completion[1].reason, 'visual_validation_pending');
  const evidence = target => [
    'artifact: capture.png', `base: ${base}`, `target: ${target}`, 'scope: visual fixture', 'confirmed_by: reviewer',
  ].join('\n');
  task.visual_validation.evidence = evidence(head);
  write(contractFile, JSON.stringify(task));
  const stale = verify(['--final'], { HARNESS_TASK_CONTRACT: contractFile });
  assert.equal(stale.summary.visual_validation, 'EVIDENCE_DECLARED');
  assert.equal(stale.summary.final_verification, 'PENDING_VISUAL');
  task.visual_validation.evidence = evidence(ui.summary.revision.target.id);
  write(contractFile, JSON.stringify(task));
  const current = verify(['--final'], { HARNESS_TASK_CONTRACT: contractFile });
  assert.equal(current.summary.visual_validation, 'EVIDENCE_VERIFIED');
  assert.equal(current.summary.final_verification, 'ACCEPTED');
  completion = complete(task.visual_validation);
  assert.equal(completion[0].valid, true);
  assert.equal(completion[1].status, 'COMPLETE');

  write('backend/package.json', JSON.stringify({ scripts: { test: 'node --test example.test.cjs' } }));
  write('backend/example.test.cjs', "require('node:test')('green', () => {});");
  git('add', '--', 'backend');
  const backend = verify(['--final']);
  assert.equal(backend.summary.automated_verification, 'PASS');
  assert.ok(backend.records.some(record => record.check === 'backend-tests' && record.baseline_sha === null));
  assert.ok(!backend.records.some(record => record.check === 'baseline-worktree-add'));

  write('docs/example.md', '# Staged whitespace defect  \n');
  assert.match(verify([]).stderr, /diff-check-unstaged/);
  git('add', '--', 'docs/example.md');
  const badStaged = verify(['--final']);
  assert.equal(badStaged.summary.final_verification, 'FAIL');
  write('docs/example.md', '# Different worktree content\n');
  const blocked = verify(['--final']);
  assert.notEqual(blocked.status, 0);
  assert.equal(blocked.summary.final_verification, 'BLOCKED');
  assert.equal(blocked.summary.revision, null);

  write('docs/example.md', '# Walking skeleton\n');
  git('add', '--', 'docs/example.md');
  write('backend/package-lock.json', JSON.stringify({ lockfileVersion: 3, packages: { '': {} } }));
  write('backend/example.test.cjs', "require('node:test')('known debt', () => { throw new Error('known debt'); });");
  git('add', '--', 'backend');
  git('commit', '-qm', 'Fixture baseline with known debt');
  const debtBase = git('rev-parse', 'HEAD');
  const diagnosticSha = git('commit-tree', git('rev-parse', 'HEAD^{tree}'), '-p', debtBase, '-m', 'Diagnostic baseline');
  write('backend/changed.txt', 'Backend delta\n');
  git('add', '--', 'backend/changed.txt');

  const withDebt = verify(['--final'], { HARNESS_BASE_REF: debtBase });
  assert.equal(withDebt.summary.automated_verification, 'PASS_WITH_BASELINE', JSON.stringify(withDebt.records));
  assert.equal(withDebt.records.find(record => record.check === 'backend-tests').baseline_sha, debtBase);
  const diagnostic = verify(['--final'], { HARNESS_BASE_REF: debtBase, HARNESS_BASE_SHA: diagnosticSha });
  assert.notEqual(diagnostic.status, 0);
  assert.equal(diagnostic.summary.final_verification, 'FAIL');
  assert.equal(diagnostic.records.find(record => record.check === 'backend-tests').status, 'FAIL_DIAGNOSTIC_BASELINE');
  assert.equal(git('worktree', 'list', '--porcelain').split(/\r?\n/).filter(line => line.startsWith('worktree ')).length, 1);

  write('.agent-runtime/rename-scope.json', JSON.stringify({ ...taskContract, base_sha: debtBase, allowed_paths: ['docs/**', 'backend/**'] }));
  git('mv', 'docs/example.md', 'outside.md');
  const rename = verify([], { HARNESS_TASK_CONTRACT: '.agent-runtime/rename-scope.json' });
  assert.notEqual(rename.status, 0);
  assert.match(rename.stderr, /outside allowed_paths: outside\.md/);

  const blob = git('rev-parse', 'HEAD:docs/example.md');
  execFileSync('git', ['update-index', '--index-info'], {
    cwd,
    input: `100644 ${blob} 1\tdocs/conflicted.md\n100644 ${blob} 2\tdocs/conflicted.md\n`,
  });
  const unmerged = verify(['--final']);
  assert.equal(unmerged.summary.final_verification, 'BLOCKED');
  assert.match(unmerged.stderr, /unmerged entries/);
});


test('backend reporter runs through npm and rejects an empty or missing report', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'orangefamily backend '));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const backend = path.join(cwd, 'backend');
  fs.mkdirSync(backend);
  const pkg = command => fs.writeFileSync(path.join(backend, 'package.json'), JSON.stringify({ scripts: { test: command } }));
  const writeTest = source => fs.writeFileSync(path.join(backend, 'fixture.test.cjs'), source);
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  let invocation = 0;
  const run = () => runCheck(npm, ['test', '--prefix', 'backend'], cwd, path.join(cwd, `report-${++invocation}.json`));
  pkg('node --test fixture.test.cjs');
  writeTest("require('node:test')('green', () => {});");
  const pass = run();
  assert.equal(pass.status, 'pass', JSON.stringify(pass));
  writeTest("require('node:test')('red', () => { throw new Error('red fixture'); });");
  const fail = run();
  assert.equal(fail.status, 'fail', JSON.stringify(fail));
  assert.equal(fail.failed.length, 1);
  assert.match(fail.failed[0], /fixture\.test\.cjs.*red fixture/);
  writeTest("require('node:test')('skipped', { skip: true }, () => {});");
  assert.equal(run().status, 'blocked');
  writeTest(`const test = require('node:test');
    test('parent', async t => {
      await t.test('nested failure', () => { throw new Error('ordinary nested fault'); });
    });`);
  const nested = run();
  assert.equal(nested.status, 'fail', JSON.stringify(nested));
  assert.equal(nested.failed.length, 1);
  assert.equal(compareResults(nested, nested).status, 'PASS_WITH_BASELINE');
  writeTest(`const test = require('node:test');
    test('parent', async t => { await t.test('only skipped leaf', { skip: true }, () => {}); });`);
  assert.equal(run().status, 'blocked');
  const homonyms = group => `const test = require('node:test');
    const leaf = (p, bad) => p.test('same title', () => { if (bad) throw new Error('same fault'); });
    test('alpha', async p => { await leaf(p, ${group === 'alpha'}); });
    test('beta', async p => { await leaf(p, ${group === 'beta'}); });`;
  writeTest(homonyms('alpha'));
  const alpha = run();
  writeTest(homonyms('beta'));
  const beta = run();
  assert.equal(alpha.status, 'fail');
  assert.equal(beta.status, 'fail');
  assert.equal(compareResults(alpha, beta).status, 'FAIL_NEW');
  writeTest(`const test = require('node:test');
    const leaf = p => p.test('ambiguous', () => {});
    test('parent', async p => { await leaf(p); await leaf(p); });`);
  assert.equal(run().status, 'blocked');
  writeTest("require('./missing-backend-fixture.cjs');");
  const infrastructure = run();
  assert.equal(infrastructure.status, 'blocked');
  assert.match(infrastructure.reason, /infrastructure failed/);
  assert.match(infrastructure.output, /Cannot find module/);
  pkg('node -e "process.exit(0)"');
  assert.equal(run().status, 'blocked');
});


test('verification logs reject redirected task directories and isolate concurrent reports', async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'orangefamily report isolation '));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const backend = path.join(cwd, 'backend');
  fs.mkdirSync(backend);
  fs.writeFileSync(path.join(backend, 'package.json'), JSON.stringify({ scripts: { test: 'node --test fixture.cjs' } }));
  fs.writeFileSync(path.join(backend, 'fixture.cjs'), `const test = require('node:test');
    test('isolated case', async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
      if (process.env.HARNESS_ISOLATION_RED === 'yes') throw new Error('isolated red run');
    });`);

  const runtime = path.join(cwd, '.agent-runtime');
  const outside = path.join(cwd, 'external');
  fs.mkdirSync(runtime);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'sentinel'), 'untouched');
  fs.symlinkSync(outside, path.join(runtime, 'redirected'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => verificationLogDirectory('../external', cwd), /task_id/);
  assert.throws(() => verificationLogDirectory('redirected', cwd), /redirected/);
  assert.deepEqual(fs.readdirSync(outside), ['sentinel']);
  assert.equal(fs.readFileSync(path.join(outside, 'sentinel'), 'utf8'), 'untouched');

  const helper = pathToFileURL(path.resolve('scripts/ai/harness-lib.mjs')).href;
  const reporter = pathToFileURL(path.resolve('scripts/ai/baseline-delta.mjs')).href;
  const source = `import path from 'node:path';
    import { verificationLogDirectory } from ${JSON.stringify(helper)};
    import { runCheck } from ${JSON.stringify(reporter)};
    const directory = verificationLogDirectory('same-task');
    const destination = path.join(directory, 'backend-current.json');
    const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const result = runCheck(command, ['test', '--prefix', 'backend'], process.cwd(), destination);
    console.log(JSON.stringify({ destination, status: result.status }));
  `;
  const run = async red => {
    const env = { ...process.env, HARNESS_ISOLATION_RED: red };
    delete env.NODE_TEST_CONTEXT;
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', source], { cwd, env });
    return JSON.parse(stdout);
  };
  const [green, red] = await Promise.all([run('no'), run('yes')]);
  assert.equal(green.status, 'pass');
  assert.equal(red.status, 'fail');
  assert.notEqual(green.destination, red.destination);
  assert.equal(JSON.parse(fs.readFileSync(green.destination, 'utf8')).success, true);
  assert.equal(JSON.parse(fs.readFileSync(red.destination, 'utf8')).success, false);
  assert.throws(() => runCheck('npm', [], cwd, red.destination), /EEXIST/);
});
