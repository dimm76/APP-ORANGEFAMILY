import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const normalize = value => value.replaceAll('\\', '/').replace(/^\.\//, '');
const matches = (file, pattern) => {
  const p = normalize(pattern);
  if (p.endsWith('/**')) return file.startsWith(p.slice(0, -2));
  if (p.includes('**')) {
    const [prefix, suffix] = p.split('**');
    return file.startsWith(prefix) && file.endsWith(suffix.replace(/^\//, ''));
  }
  return file === p || file.startsWith(`${p}/`);
};

export function inAllowedPaths(file, allowedPaths = []) {
  return allowedPaths.some(pattern => matches(file, pattern));
}

export function classifyChangedFiles(files) {
  const checks = new Set(['diff']);
  for (const file of files) {
    if (file.startsWith('src/') || /^vite|^eslint|^package\.json$/.test(file)) checks.add('frontend');
    if (file.startsWith('src/') && /\.(css|jsx|tsx)$/.test(file) || file === 'docs/10-architecture/UI-STYLE-GUIDE.md') checks.add('ui');
    if (file.startsWith('backend/')) checks.add('backend');
    if (file.startsWith('mobile/orange-photos-sync-agent/')) checks.add('android');
    if (file.startsWith('docs/') || file === 'AGENTS.md' || file.startsWith('.agents/')) checks.add('documentation');
    if (file.startsWith('docs/30-database/migration/') || file.startsWith('database/')) checks.add('database');
    if (/auth|permission|ownership|membership|module_access|session|cookie|cors|upload|download|public|share|token|password|\.sql$|workflow|package-lock|build\.gradle|AndroidManifest|network.security|MediaStore|Room|WorkManager|filesystem|Wasabi/i.test(file)) checks.add('security');
    if (file.startsWith('scripts/ai/') || file.startsWith('.codex/') || file.startsWith('.agents/') || file === 'AGENTS.md' || file === '.github/workflows/verify.yml') checks.add('harness');
  }
  return [...checks];
}

const supportedChecks = new Set([
  'diff', 'frontend', 'ui', 'backend', 'database', 'android', 'documentation', 'security', 'harness',
]);

function validTaskId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

export function validateVerificationContract(contract) {
  if (!validTaskId(contract?.task_id)) {
    throw new Error('Task Contract task_id must be kebab-case');
  }
  if (typeof contract.base_sha !== 'string' || !/^[a-f0-9]{40}$/.test(contract.base_sha) || /^0{40}$/.test(contract.base_sha)) {
    throw new Error('Task Contract must specify a full base_sha');
  }
  if (!Array.isArray(contract.allowed_paths) || !contract.allowed_paths.length
      || !contract.allowed_paths.every(file => typeof file === 'string' && file.trim())) {
    throw new Error('Task Contract must specify non-empty allowed_paths');
  }
  if (!Array.isArray(contract.required_checks)) throw new Error('Task Contract must specify required_checks');
  for (const check of contract.required_checks) {
    if (!supportedChecks.has(check)) throw new Error(`Unknown verification check: ${check}`);
  }
}

export function verificationLogDirectory(taskId, root = process.cwd()) {
  if (!validTaskId(taskId)) throw new Error('Invalid verification task_id');
  let directory = fs.realpathSync(root);
  for (const component of ['.agent-runtime', taskId, 'verify']) {
    const next = path.join(directory, component);
    try {
      fs.mkdirSync(next);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (!fs.lstatSync(next).isDirectory() || path.relative(next, fs.realpathSync(next))) {
      throw new Error(`Verification log directory is redirected: ${next}`);
    }
    directory = next;
  }
  return fs.mkdtempSync(path.join(directory, 'run-'));
}

export function selectChecks(files, contract = {}) {
  const checks = new Set(classifyChangedFiles(files));
  for (const check of contract.required_checks ?? []) checks.add(check);
  if (contract.change_types?.includes('api-contract') || (contract.semantic_boundaries ?? []).some(item => /Android|React.*Node|Node.*API/i.test(item.boundary ?? ''))) checks.add('android');
  if (contract.requires_security_review === true) checks.add('security');
  return [...checks];
}

export function securityRisk(files, contents = '') {
  const text = `${files.join('\n')}\n${contents}`;
  const significant = /secret|credential|keystore|cleartext|exported|AndroidManifest|FileProvider|WebView|auth bypass|public route|force.?push|production|(?:^|[\\/])\.env(?:\.|$)|id_(?:rsa|ed25519)/i.test(text);
  return { level: significant ? 'significant' : /auth|permission|upload|download|AndroidManifest|Room|WorkManager/i.test(text) ? 'review' : 'low', significant };
}

export function semanticBoundaryEvidence(boundary, evidence = []) {
  return evidence.some(item => item.boundary === boundary && item.entrypoint && item.downstream && item.test_file && item.integration_test === true && item.observed === true);
}

export function declaresVisual(contract) {
  return contract.required_checks?.includes('ui') || contract.visual_validation?.required === true;
}

export function visualEvidenceState(required, visual, revision) {
  if (!required) return 'NOT_APPLICABLE';
  if (visual?.performed !== true || typeof visual.evidence !== 'string' || !visual.evidence.trim()) return 'PENDING';
  const lines = visual.evidence.trim().split(/\r?\n/);
  const fields = Object.fromEntries(lines.map(line => {
    const colon = line.indexOf(':');
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
  }));
  if (lines.length !== 5 || !['artifact', 'base', 'target', 'scope', 'confirmed_by'].every(key => fields[key])) {
    return 'EVIDENCE_DECLARED';
  }
  return revision && fields.base === revision.base && fields.target === revision.target.id
    ? 'EVIDENCE_VERIFIED'
    : 'EVIDENCE_DECLARED';
}

function completionVisual(contract, visual) {
  const declared = declaresVisual(contract);
  if (!contract.base_sha) return declared ? 'visual_revision_unavailable' : null;
  try {
    const range = verificationRange({ contract });
    const files = verificationChanges(range).files;
    const selected = classifyChangedFiles(files).includes('ui');
    if (selected && !declared) return 'visual_requirement_missing';
    if (!selected && !declared) return null;
    const revision = { base: range.base, ...deliveryRevision() };
    return visualEvidenceState(true, visual, revision) === 'EVIDENCE_VERIFIED' ? null : 'visual_validation_pending';
  } catch {
    return 'visual_revision_unavailable';
  }
}

export function validateCompletionContract(contract = {}) {
  const errors = [];
  const unresolvedBlockers = (contract.blockers ?? []).filter(blocker => blocker.resolved !== true);
  const criteriaPending = (contract.acceptance_criteria ?? []).filter(criterion => !(criterion.satisfied === true && criterion.evidence?.length > 0));
  const boundariesPending = (contract.semantic_boundaries ?? []).filter(boundary => boundary.required !== false && !(boundary.satisfied === true && boundary.evidence?.length > 0));
  const accepted = new Set(['PASS', 'PASS_WITH_BASELINE', 'PASS_IMPROVED']);
  const checksPending = (contract.required_checks ?? []).filter(check => check !== 'ui').filter(check => {
    const result = (contract.check_results ?? []).find(item => item.check === check);
    return !result || !accepted.has(result.status) || !result.evidence;
  });
  const visualPending = ['AUTO_CONTINUE', 'COMPLETE'].includes(contract.state) && completionVisual(contract, contract.visual_validation);
  if (contract.state === 'HARD_STOP') return { valid: false, errors: ['HARD_STOP: task cannot complete'] };
  if (!['AUTO_CONTINUE', 'BLOCKED', 'COMPLETE'].includes(contract.state)) return { valid: false, errors: ['invalid state'] };
  if (contract.state === 'AUTO_CONTINUE') {
    if (unresolvedBlockers.length > 0) errors.push('AUTO_CONTINUE has unresolved blockers');
    if (criteriaPending.length === 0 && boundariesPending.length === 0 && checksPending.length === 0 && !visualPending) errors.push('AUTO_CONTINUE has no pending work; use COMPLETE');
  }
  if (contract.state === 'COMPLETE') {
    if (unresolvedBlockers.length > 0) errors.push('COMPLETE has unresolved blockers');
    if (criteriaPending.length > 0) errors.push(`acceptance criteria pending: ${criteriaPending.map(item => item.id ?? 'unknown').join(', ')}`);
    if (boundariesPending.length > 0) errors.push(`semantic boundaries pending: ${boundariesPending.map(item => item.boundary ?? 'unknown').join(', ')}`);
    if (checksPending.length > 0) errors.push(`required checks pending: ${checksPending.join(', ')}`);
    if (visualPending) errors.push(visualPending);
  }
  if (contract.state === 'BLOCKED') {
    if (unresolvedBlockers.length === 0 || !unresolvedBlockers.some(blocker => blocker.evidence)) errors.push('BLOCKED requires blocker evidence');
    if (!(contract.recovery_attempts?.length > 0)) errors.push('BLOCKED requires recovery_attempts');
  }
  return { valid: errors.length === 0, errors };
}

export function completionResult(contract = {}, report = {}) {
  if (!contract?.task_id || report?.task_id !== contract.task_id) return { status: 'CONTINUE', reason: 'task_id_mismatch' };

  const expectedCriteria = contract.acceptance_criteria ?? [];
  const actualCriteria = report.acceptance_criteria ?? [];
  const expectedIds = expectedCriteria.map(item => item.id);
  const actualIds = actualCriteria.map(item => item?.id);
  if (actualIds.length !== expectedIds.length || new Set(actualIds).size !== actualIds.length || actualIds.some(id => !expectedIds.includes(id))) {
    return { status: 'CONTINUE', reason: 'acceptance_criteria_mismatch' };
  }

  const unresolvedBlockers = (report.blockers ?? []).filter(blocker => blocker?.resolved !== true);
  if (report.state === 'BLOCKED' || report.state === 'HARD_STOP') {
    const hasEvidence = unresolvedBlockers.length > 0
      && unresolvedBlockers.every(blocker => blocker?.category && blocker?.reason && blocker?.evidence);
    const hasRecovery = Array.isArray(report.recovery_attempts) && report.recovery_attempts.length > 0;
    if (!hasEvidence || !hasRecovery) return { status: 'CONTINUE', reason: 'invalid_blocker_evidence' };
    return { status: 'BLOCKED', reason: 'documented_blocked' };
  }

  const criteriaPending = actualCriteria.filter(item => !(item?.satisfied === true && item.evidence?.length > 0));
  if (criteriaPending.length > 0) return { status: 'CONTINUE', reason: 'acceptance_pending' };

  const expectedBoundaries = (contract.semantic_boundaries ?? []).filter(item => item.required !== false);
  const actualBoundaries = report.semantic_boundaries ?? [];
  for (const boundary of expectedBoundaries) {
    const actual = actualBoundaries.find(item => item?.boundary === boundary.boundary);
    if (!(actual?.satisfied === true && actual.evidence?.length > 0)) {
      return { status: 'CONTINUE', reason: 'semantic_boundary_pending' };
    }
  }

  const accepted = new Set(['PASS', 'PASS_WITH_BASELINE', 'PASS_IMPROVED']);
  for (const check of contract.required_checks ?? []) {
    if (check === 'ui') continue;
    const result = (report.check_results ?? []).find(item => item?.check === check);
    if (!result || !accepted.has(result.status) || !result.evidence) {
      return { status: 'CONTINUE', reason: `required_check_pending:${check}` };
    }
  }

  const visualPending = completionVisual(contract, report.visual_validation);
  if (visualPending) return { status: 'CONTINUE', reason: visualPending };

  if (unresolvedBlockers.length > 0) return { status: 'CONTINUE', reason: 'unresolved_blockers_without_blocked_state' };
  return { status: 'COMPLETE', reason: 'all_required_evidence_present' };
}

export function extractNumberedHeadings(markdown = '') {
  return [...markdown.matchAll(/^## (\d+)\./gm)].map(match => Number(match[1]));
}

export function validateHeadingSequence(markdown = '') {
  const numbers = extractNumberedHeadings(markdown);
  const errors = [];
  for (let index = 1; index < numbers.length; index += 1) {
    if (numbers[index] <= numbers[index - 1]) errors.push(`duplicate or descending heading: ${numbers[index]}`);
    if (numbers[index] !== numbers[index - 1] + 1) errors.push(`non-consecutive heading: ${numbers[index - 1]} -> ${numbers[index]}`);
  }
  return { valid: errors.length === 0, numbers, errors };
}

export function resolveHarnessBaseRef({ override = '', eventName = '', payload = {} } = {}) {
  if (override.trim()) return override;
  if (eventName === 'pull_request') {
    const sha = payload.pull_request?.base?.sha;
    if (typeof sha === 'string' && /^[0-9a-f]{40}$/i.test(sha)) return sha;
  }
  if (eventName === 'push') {
    const before = payload.before;
    if (typeof before === 'string' && /^[0-9a-f]{40}$/i.test(before) && !/^0{40}$/.test(before)) return before;
  }
  return 'origin/main';
}

function gitOutput(args) {
  return execFileSync('git', args);
}

function gitText(args) {
  return gitOutput(args).toString('utf8').trim();
}

function gitPaths(args) {
  const output = gitOutput(args);
  const decoded = output.toString('utf8');
  if (!Buffer.from(decoded).equals(output)) throw new Error('Git path is not representable in UTF-8');
  return decoded.split('\0').filter(Boolean);
}

function commit(ref) {
  return gitText(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
}

function eventCommit(value, field) {
  if (typeof value !== 'string' || !/^[0-9a-f]{40}$/i.test(value) || /^0{40}$/.test(value)) {
    throw new Error(`Invalid GitHub event SHA: ${field}`);
  }
  return commit(value);
}

export function verificationRange({ override = '', contract, actions = false, eventName, payload, eventSha } = {}) {
  const head = commit('HEAD');
  if (actions) {
    if (eventCommit(eventSha, 'GITHUB_SHA') !== head) throw new Error('GitHub checkout does not match GITHUB_SHA');
    if (eventName === 'pull_request') {
      const base = eventCommit(payload?.pull_request?.base?.sha, 'pull_request.base.sha');
      const prHead = eventCommit(payload?.pull_request?.head?.sha, 'pull_request.head.sha');
      const parents = gitText(['show', '-s', '--format=%P', head]);
      if (parents !== `${base} ${prHead}`) throw new Error('GitHub PR merge parents do not match the event');
      return { base, head };
    }
    if (eventName === 'push') {
      const base = eventCommit(payload?.before, 'before');
      if (eventCommit(payload?.after, 'after') !== head) throw new Error('GitHub push after does not match HEAD');
      return { base, head };
    }
    throw new Error(`Unsupported GitHub event: ${eventName}`);
  }

  if (contract) {
    const base = eventCommit(contract.base_sha, 'contract.base_sha');
    if ((override && commit(override) !== base) || gitText(['merge-base', base, head]) !== base) {
      throw new Error('The effective Git range disagrees with the Task Contract');
    }
    return { base, head };
  }

  const base = gitText(['merge-base', commit(override || 'origin/main'), head]);
  return { base, head };
}

export function verificationChanges({ base, head, includeWorkingTree = true }) {
  const layers = [[base, head]];
  let untracked = [];
  if (includeWorkingTree) {
    if (gitOutput(['ls-files', '--unmerged', '-z']).length) throw new Error('The index has unmerged entries');
    layers.push(['--cached', head], []);
    untracked = gitPaths(['ls-files', '--others', '--exclude-standard', '-z']);
  }
  const tracked = layers.flatMap(layer => gitPaths(['diff', '--name-only', '--no-renames', '-z', ...layer, '--']));
  return { layers, untracked, files: [...new Set([...tracked, ...untracked])].sort() };
}

export function deliveryRevision({ inActions = false } = {}) {
  const root = gitText(['rev-parse', '--show-toplevel']);
  if (path.resolve(root) !== process.cwd()) throw new Error('Run final verification from the repository root');
  const head = commit('HEAD');
  const staged = gitOutput(['diff', '--cached', '--name-only', '-z', '--']).length > 0;
  if (inActions && staged) throw new Error('GitHub Actions requires an index identical to HEAD');
  if (gitOutput(['ls-files', '--unmerged', '-z']).length) throw new Error('The index has unmerged entries');
  if (gitOutput(['diff', '--name-only', '--ignore-submodules=none', '-z', '--']).length) {
    throw new Error('The working tree differs from the index');
  }
  if (gitOutput(['ls-files', '--others', '--exclude-standard', '-z']).length) {
    throw new Error('Untracked files must be staged, ignored or moved before final verification');
  }
  if (gitPaths(['ls-files', '-v', '-z']).some(entry => /^[Sa-z] /.test(entry))) {
    throw new Error('The index contains skip-worktree or assume-unchanged entries');
  }
  const index = createHash('sha256').update(gitOutput(['ls-files', '--stage', '-z'])).digest('hex');
  return { head, index, target: staged ? { kind: 'index', id: index } : { kind: 'commit', id: head } };
}

export function assertDeliveryRevision(revision, options) {
  const current = deliveryRevision(options);
  if (current.head !== revision.head || current.index !== revision.index) {
    throw new Error('HEAD or the index changed during verification');
  }
}

export function collectDeliveryChanges(range, collect, options) {
  const revision = { base: range.base, ...deliveryRevision(options) };
  if (revision.head !== range.head) throw new Error('HEAD changed before verification');
  const changes = collect();
  assertDeliveryRevision(revision, options);
  return { revision, changes };
}

export function taskFiles({ base = 'origin/main', includeWorkingTree = true } = {}) {
  const range = verificationRange({ override: base });
  return verificationChanges({ ...range, includeWorkingTree }).files;
}

export function readJson(file) { return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); }
