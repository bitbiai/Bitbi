import { releaseValidationSource } from './lib/release-validation-source.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { selectCiTests } from './lib/ci-test-selection.mjs';
import { createReleasePlanFromRepo, evaluateStaticDeploySafety } from './lib/release-plan.mjs';
import { canonicalInterfaces, canonicalRoutes, networkFieldDiff, assertHostedCompletion, throwHostedFailures, parseRuntimeArgs, assertHostedBootstrapAllowed, stageInputPlan, stageRuntimeInputs, resolveArtifactParent, stageNodeExecutable } from '../tests/helpers/q2-runtime/linux-hosted.mjs';

import { assertIsolatedBoundary } from '../tests/helpers/q2-runtime/linux-isolation-contract.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => name === '.github/workflows/static.yml' ? releaseValidationSource(root) : fs.readFileSync(path.join(root, name), 'utf8');

// Callback-discovery fixtures record consent setup; they never execute SQL or
// claim D1 acceptance. Reject unrelated statements rather than silently mocking
// every database operation introduced by a future product change.
function discoveryConsentPrepare(sql) {
  assert.match(sql, /^INSERT INTO minimax_consent_(events|current)\(/);
  return {bind(...values) { return {sql,values}; }};
}

test('discovery consent statements retain both grant records and reject unrelated SQL', async () => {
  const {minimaxGrantStatements}=await import('../workers/auth/src/lib/minimax-consent.js');
  const rows=minimaxGrantStatements({DB:{prepare:discoveryConsentPrepare}},'synthetic-owner',{at:'2026-11-16T00:00:00.000Z'});
  assert.equal(rows.length,2);
  assert.match(rows[0].sql,/^INSERT INTO minimax_consent_events/);
  assert.match(rows[1].sql,/^INSERT INTO minimax_consent_current/);
  assert.equal(rows[0].values[1],'synthetic-owner');assert.equal(rows[1].values[0],'synthetic-owner');
  for(const sql of ['DELETE FROM users','INSERT INTO unrelated(id) VALUES(?)'])
    assert.throws(()=>discoveryConsentPrepare(sql));
});

// These are orchestration regressions, not Linux namespace acceptance. The real
// hosted job must separately emit kernel/UID/network/native-runtime evidence.
test('launcher inputs retain Worker coverage while static release tooling keeps its bounded selection', () => {
  for (const name of [
    'scripts/test-q2-runtime.mjs', 'scripts/test-q2-runtime-launcher.mjs',
    'tests/helpers/q2-runtime/linux-hosted.mjs', 'tests/helpers/q2-runtime/linux-runtime-child.mjs',
    'tests/helpers/q2-runtime/linux-bootstrap.py',
    'tests/helpers/q2-runtime/test_linux_bootstrap.py',
    'tests/helpers/q2-runtime/linux-child-probe.mjs',
    'tests/helpers/q2-runtime/linux-isolated.mjs',
    'tests/helpers/q2-runtime/environment.mjs',
    '.github/workflows/static.yml', '.github/workflows/full-regression.yml',
  ]) {
    const selection = selectCiTests([name]);
    const staticTooling = name === '.github/workflows/static.yml';
    assert.equal(selection.workers, !staticTooling, name);
    assert.equal(selection.full, name === '.github/workflows/full-regression.yml', name);
    if (staticTooling) {
      assert.equal(selection.static, true, name);
      assert.equal(selection.homepage, false, name);
    }
    assert.equal(selection.docsOnly, false, name);
    const plan = createReleasePlanFromRepo(root, { files: [name] });
    assert.deepEqual(plan.deploySteps, [], name);
    assert.deepEqual(plan.impacts.uncategorizedFiles, [], name);
    const safety = evaluateStaticDeploySafety(plan, { eventName: 'push' });
    assert.equal(safety.mode, 'validation_only', name);
    assert.equal(safety.staticRequired, false, name);
  }
});

test('argument parser rejects ambiguity; artifacts override is explicit', () => {
  assert.deepEqual(parseRuntimeArgs([], {}), { preflight: false, artifacts: null });
  assert.deepEqual(parseRuntimeArgs(['--preflight'], { Q2_RUNTIME_ARTIFACTS: '/tmp/outer' }), { preflight: true, artifacts: '/tmp/outer' });
  assert.deepEqual(parseRuntimeArgs(['--artifacts', '/tmp/chosen', '--preflight'], { Q2_RUNTIME_ARTIFACTS: '/tmp/outer' }), { preflight: true, artifacts: '/tmp/chosen' });
  for (const args of [['--preflight', '--preflight'], ['--artifacts'], ['--artifacts', '--preflight'], ['--artifacts', '/tmp/a', '--artifacts', '/tmp/b'], ['--remote'], ['--host-network']]) {
    assert.throws(() => parseRuntimeArgs(args), /Usage:/);
  }
});

test('privileged path is unavailable without explicit hosted Linux context', () => {
  const env = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_OS: 'Linux', Q2_RUNTIME_ALLOW_HOSTED_BOOTSTRAP: '1' };
  const identity = { platform: 'linux', uid: 1001, gid: 1001 };
  assert.doesNotThrow(() => assertHostedBootstrapAllowed(env, identity));
  for (const key of Object.keys(env)) {
    const missing = { ...env }; delete missing[key];
    assert.throws(() => assertHostedBootstrapAllowed(missing, identity));
  }
  for (const patch of [{ platform: 'darwin' }, { uid: 0 }, { gid: 0 }, { uid: 65534 }, { gid: 65534 }, { uid: NaN }]) {
    assert.throws(() => assertHostedBootstrapAllowed(env, { ...identity, ...patch }));
  }
  assert.throws(() => assertHostedBootstrapAllowed({ ...env, RUNNER_ENVIRONMENT: 'self-hosted' }, identity));
  // This tests admission to the launcher, not any claim of kernel isolation.
});

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'q2-launcher-unit-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = path.join(base, 'repo'), staged = path.join(base, 'staged');
  fs.mkdirSync(repo); fs.mkdirSync(staged);
  const put = (name, bytes = 'synthetic') => {
    const file = path.join(repo, name); fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes); return file;
  };
  return { base, repo, staged, put };
}

test('a writable toolcache source yields a separate protected snapshot of the running bytes', t => {
  const f = fixture(t), source = f.put('node', 'synthetic executable bytes; never executed');
  fs.chmodSync(source, 0o777);
  const before = fs.statSync(source), bytes = fs.readFileSync(source);
  const target = path.join(f.staged, 'toolchain-node');
  const result = stageNodeExecutable(source, source, target);
  assert.equal(result.source.mode, '777');
  assert.equal(result.runningInodeMatched, true);
  assert.equal(result.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(fs.readFileSync(target), bytes);
  assert.equal(fs.statSync(target).mode & 0o7777, 0o500);
  assert.notEqual(fs.statSync(target).ino, before.ino);
  assert.equal(fs.statSync(source).mode, before.mode);
  assert.deepEqual(fs.readFileSync(source), bytes);
  fs.writeFileSync(source, 'subsequent host change');
  assert.deepEqual(fs.readFileSync(target), bytes, 'Host in-place changes cannot alter the snapshot');
  // The old guard rejects this input; the new boundary protects its own copy.
  assert.notEqual(before.mode & 0o022, 0);
});

test('executable staging rejects another running inode, symlinks, non-executables and overwrite', t => {
  const f = fixture(t), source = f.put('node', 'same bytes'), other = f.put('other', 'same bytes');
  fs.chmodSync(source, 0o755); fs.chmodSync(other, 0o755);
  const target = path.join(f.staged, 'node');
  assert.throws(() => stageNodeExecutable(source, other, target), /running executable inode/);
  assert.equal(fs.existsSync(target), false);
  const link = path.join(f.repo, 'node-link'); fs.symlinkSync('node', link);
  assert.throws(() => stageNodeExecutable(link, source, target), /ELOOP/);
  fs.chmodSync(source, 0o644);
  assert.throws(() => stageNodeExecutable(source, source, target), /regular executable/);
  fs.chmodSync(source, 0o755); fs.writeFileSync(target, 'retained');
  assert.throws(() => stageNodeExecutable(source, source, target), /EEXIST/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'retained');
});

test('staging rejects a changed source and set-ID stat before publishing bytes', t => {
  const f = fixture(t), source = f.put('node', 'synthetic'), target = path.join(f.staged, 'node');
  fs.chmodSync(source, 0o755);
  const original = fs.fstatSync;
  let reads = 0;
  t.mock.method(fs, 'fstatSync', function (...args) {
    const info = original.apply(fs, args);
    if (++reads === 2) info.ctimeNs += 1n;
    return info;
  });
  assert.throws(() => stageNodeExecutable(source, source, target), /changed while staging/);
  assert.equal(fs.existsSync(target), false);
  t.mock.restoreAll();
  t.mock.method(fs, 'fstatSync', function (...args) { const info = original.apply(fs, args); info.mode |= 0o4000n; return info; });
  assert.throws(() => stageNodeExecutable(source, source, target), /without set-ID/);
  assert.equal(fs.existsSync(target), false);
});

test('fixed Python snapshot behavior is covered without sudo, namespaces or product execution', t => {
  const result = spawnSync('/usr/bin/python3', ['-I', '-S', path.join(root, 'tests/helpers/q2-runtime/test_linux_bootstrap.py')],
    { env: { PATH: '/usr/bin:/bin', TMPDIR: os.tmpdir(), PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 15000 });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /OK/);
  t.diagnostic(result.stderr.trim());
});

test('staging copies bytes and internal dependency links without executing packages', t => {
  const f = fixture(t);
  f.put('node_modules/tool/cli.js', 'throw new Error("must not execute");');
  fs.mkdirSync(path.join(f.repo, 'node_modules/.bin'));
  fs.symlinkSync('../tool/cli.js', path.join(f.repo, 'node_modules/.bin/tool'));
  f.put('workers/auth/src/index.js', 'export default {};');
  const result = stageRuntimeInputs(f.repo, f.staged, ['node_modules', 'workers/auth/src']);
  assert.equal(result.files, 2); assert.equal(result.symlinks, 1);
  assert.equal(fs.readFileSync(path.join(f.staged, 'workers/auth/src/index.js'), 'utf8'), 'export default {};');
  assert.equal(fs.readlinkSync(path.join(f.staged, 'node_modules/.bin/tool')), '../tool/cli.js');
  assert.ok(stageInputPlan().includes('workers/auth/migrations'));
  assert.ok(stageInputPlan().includes('tests/helpers/q2-runtime'));
  assert.ok(stageInputPlan().every(name => !name.split('/').includes('.git')));
});

test('staging rejects credential files and never overwrites existing artifacts', t => {
  const f = fixture(t);
  for (const name of ['.git/config', '.npmrc', '.env', 'workers/auth/.dev.vars', 'node_modules/pkg/.env.production']) {
    f.put(name);
    assert.throws(() => stageRuntimeInputs(f.repo, f.staged, [name]), /Credential\/Git input/);
  }
  f.put('input.js', 'new'); fs.writeFileSync(path.join(f.staged, 'input.js'), 'retained');
  assert.throws(() => stageRuntimeInputs(f.repo, f.staged, ['input.js']), /EEXIST/);
  assert.equal(fs.readFileSync(path.join(f.staged, 'input.js'), 'utf8'), 'retained');
  assert.throws(() => stageRuntimeInputs(f.repo, f.repo, ['input.js']), /outside/);
  assert.throws(() => stageRuntimeInputs(f.repo, f.staged, ['../secret']));
});

test('staging refuses source symlinks and escaping dependency links', t => {
  const f = fixture(t);
  f.put('source.js'); fs.symlinkSync('source.js', path.join(f.repo, 'alias.js'));
  assert.throws(() => stageRuntimeInputs(f.repo, f.staged, ['alias.js']), /dependency-internal/);
  f.put('node_modules/pkg/real.js');
  fs.symlinkSync('../source.js', path.join(f.repo, 'node_modules/escape'));
  assert.throws(() => stageRuntimeInputs(f.repo, f.staged, ['node_modules/escape']), /escapes/);
});

test('staging refuses set-ID metadata before copying a file', t => {
  const f = fixture(t), setId = f.put('set-id');
  const canonicalSetId = fs.realpathSync(setId);
  const alias = path.join(f.base, 'repo-alias'); fs.symlinkSync(f.repo, alias);
  // The macOS execution sandbox strips set-ID bits on chmod. Inject only the
  // reported stat mode here; this policy unit is not a kernel-isolation test.
  // Staging resolves its source root, including macOS's /var -> /private/var.
  const lstat = fs.lstatSync;
  let injected = 0;
  t.mock.method(fs, 'lstatSync', function (file, ...args) {
    const info = lstat.call(fs, file, ...args);
    if (file === canonicalSetId) { info.mode |= 0o4000; injected++; }
    return info;
  });
  assert.throws(() => stageRuntimeInputs(alias, f.staged, ['set-id']), /Set-ID/);
  assert.equal(injected, 1, 'The real staging caller inspected the synthetic set-ID metadata');
  assert.equal(fs.existsSync(path.join(f.staged, 'set-id')), false);
});

test('artifact paths are checked through existing symlink ancestors before creation', t => {
  const f = fixture(t);
  const absent = path.join(f.repo, 'must-not-create', 'artifacts');
  assert.throws(() => resolveArtifactParent(f.repo, absent), /outside/);
  assert.equal(fs.existsSync(path.dirname(absent)), false);
  const alias = path.join(f.base, 'repo-alias'); fs.symlinkSync(f.repo, alias);
  assert.throws(() => resolveArtifactParent(f.repo, path.join(alias, 'missing')), /outside/);
  const external = path.join(f.staged, 'new', 'artifacts');
  const canonicalExternal = path.join(fs.realpathSync(f.staged), 'new', 'artifacts');
  assert.equal(resolveArtifactParent(f.repo, external), canonicalExternal);
  const externalAlias = path.join(f.base, 'staged-alias'); fs.symlinkSync(f.staged, externalAlias);
  assert.equal(resolveArtifactParent(f.repo, path.join(externalAlias, 'new', 'artifacts')), canonicalExternal);
  assert.equal(fs.existsSync(external), false);
});

test('existing Worker gates retain native suite, fail early and upload only after execution', t => {
  const pkg = JSON.parse(read('package.json'));
  const command = pkg.scripts['test:workers'];
  const steps = command.split(/\s*&&\s*/);
  const required = ['node scripts/check-media-tools.mjs', 'node scripts/check-q4-selection.mjs',
    'playwright test -c playwright.workers.config.js',
    'npm run test:homepage-ffmpeg-processor', 'npm run test:q2-runtime'];
  let previous = -1;
  for (const step of required) {
    const index = steps.indexOf(step);
    assert.ok(index > previous, `Required step in order: ${step}`);
    assert.equal(steps.lastIndexOf(step), index, `Run required step once: ${step}`);
    previous = index;
  }
  // Exercise the real shell chain with harmless command doubles. Inserting a
  // required intermediate check must preserve stop-on-error, not adjacency.
  const f = fixture(t), bin = path.join(f.base, 'bin'), trace = path.join(f.base, 'trace');
  fs.mkdirSync(bin);
  for (const step of steps) assert.match(step, /^(?:node|playwright|npm) [a-zA-Z0-9_./: -]+$/);
  for (const name of ['node', 'playwright', 'npm']) {
    fs.writeFileSync(path.join(bin, name), '#!/bin/sh\ncommand="${0##*/} $*"\nprintf "%s\\n" "$command" >> "$TRACE"\n[ "$command" != "$FAIL_COMMAND" ] || exit 37\n', { mode: 0o700 });
  }
  for (const failedIndex of [-1, ...steps.map((_, index) => index)]) {
    fs.writeFileSync(trace, '');
    const result = spawnSync('/bin/sh', ['-c', command], { cwd: f.base,
      env: { PATH: bin, TRACE: trace, FAIL_COMMAND: steps[failedIndex] || '' }, encoding: 'utf8', timeout: 5000 });
    assert.equal(result.error, undefined);
    assert.equal(result.status, failedIndex < 0 ? 0 : 37, result.stderr);
    assert.deepEqual(fs.readFileSync(trace, 'utf8').trim().split('\n'),
      failedIndex < 0 ? steps : steps.slice(0, failedIndex + 1), 'No downstream check starts after failure');
  }
  assert.match(pkg.scripts['test:q2-runtime'], /tests\/q2-recovery-staging\.test\.mjs/);
  assert.match(pkg.scripts['test:q2-runtime'], /scripts\/test-q2-runtime-launcher\.mjs/);
  assert.match(pkg.scripts['test:q2-runtime'], /&& node scripts\/test-q2-runtime\.mjs$/);
  for (const [file, job, runName] of [
    ['.github/workflows/static.yml', 'worker-validation', 'Run worker route tests'],
    ['.github/workflows/full-regression.yml', 'worker-tests', 'Run full Worker regression'],
  ]) {
    const content = read(file);
    const block = content.split(`  ${job}:\n`)[1]?.split(/^  [a-z][a-z-]+:\n/m)[0];
    assert.ok(block, `${file}: worker job exists`);
    assert.match(block, /runs-on: ubuntu-latest/);
    const origin=file==='.github/workflows/static.yml'?'BITBI_LOCAL_RELEASE_CONTAINER':'Q2_RUNTIME_ALLOW_HOSTED_BOOTSTRAP';
    assert.match(block,new RegExp(`${origin}: '1'`));
    assert.doesNotMatch(block,new RegExp(`${origin==='BITBI_LOCAL_RELEASE_CONTAINER'?'Q2_RUNTIME_ALLOW_HOSTED_BOOTSTRAP':'BITBI_LOCAL_RELEASE_CONTAINER'}: '1'`));
    assert.match(block, /persist-credentials: false/);
    const authInstall = block.indexOf('run: npm --prefix workers/auth ci');
    const preflight = block.indexOf('run: node scripts/test-q2-runtime.mjs --preflight');
    const main = block.indexOf(`name: ${runName}`);
    const upload = block.indexOf(nativeArtifactUpload(block.split(/^      - /m).slice(1)));
    assert.ok(authInstall > 0 && authInstall < preflight && preflight < main && main < upload, file);
    assert.match(block.slice(main, upload), /npm run test:workers/);
    assert.match(block, /if: always\(\)/);
    assert.doesNotMatch(block, /continue-on-error|sudo npm|release:apply|wrangler deploy|migrations apply/);
  }
});

// GitHub resolves job.env before assigning a runner. YAML syntax alone cannot
// reject runner.temp there. Keep this focused on the two real Q2 callers:
// https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability
function nativeArtifactUpload(steps) {
  const matches = steps.filter(step => /^name: Upload native Linux acceptance evidence$/m.test(step)
    || /^          name: q2-linux-runtime-\$\{\{ github\.sha \}\}$/m.test(step));
  assert.equal(matches.length, 1, 'Native evidence upload must exist exactly once');
  const upload = matches[0];
  assert.match(upload, /^name: Upload native Linux acceptance evidence$/m);
  assert.match(upload, /^        uses: actions\/upload-artifact@v6$/m);
  assert.match(upload, /^          name: q2-linux-runtime-\$\{\{ github\.sha \}\}$/m);
  return upload;
}
function assertArtifactContext(content, job) {
  const block = content.split(`  ${job}:\n`)[1]?.split(/^  [a-z][a-z-]+:\n/m)[0];
  assert.ok(block, 'Worker job must exist');
  const [beforeSteps] = block.split('    steps:\n');
  assert.doesNotMatch(beforeSteps, /\$\{\{[^\n}]*\brunner\s*\./, 'Runner context is unavailable in job env');
  const steps = block.split(/^      - /m).slice(1);
  for (const command of ['node scripts/test-q2-runtime.mjs --preflight', 'npm run test:workers']) {
    const matches = steps.filter(step => step.split('\n').some(line => [command,`run: ${command}`].includes(line.trim())));
    assert.equal(matches.length, 1, `Actual native caller must exist once: ${command}`);
    assert.match(matches[0], /^        env:\n          Q2_RUNTIME_ARTIFACTS: \$\{\{ runner\.temp \}\}\/q2-runtime-evidence$/m,
      'Artifact environment must be available on each actual execution step');
  }
  const upload = nativeArtifactUpload(steps);
  assert.match(upload, /^          path: \$\{\{ runner\.temp \}\}\/q2-runtime-evidence\/$/m);
}

test('native artifact paths use runner context only after runner assignment', () => {
  for (const [file, job] of [['.github/workflows/static.yml', 'worker-validation'], ['.github/workflows/full-regression.yml', 'worker-tests']]) {
    const content = read(file);
    assertArtifactContext(content, job);
    const block = content.split(`  ${job}:\n`)[1].split(/^  [a-z][a-z-]+:\n/m)[0];
    const upload = '      - ' + nativeArtifactUpload(block.split(/^      - /m).slice(1));
    assert.ok(content.includes(upload));
    const unrelated = '      - name: Preserve other tested artifact\n        uses: actions/upload-artifact@v6\n        with:\n          name: other-tested-artifact\n          path: test-results/private-media-image/\n';
    assertArtifactContext(content.replace(upload, unrelated + upload), job);
    for (const replacement of ['', upload + upload,
      upload + upload.replace('name: Upload native Linux acceptance evidence', 'name: Duplicate artifact identity')]) {
      assert.throws(() => assertArtifactContext(content.replace(upload, replacement), job), /must exist exactly once/);
    }
    for (const wrongPath of ['test-results/private-media-image/', '${{ github.workspace }}/q2-runtime-evidence/']) {
      const wrong = upload.replace('${{ runner.temp }}/q2-runtime-evidence/', wrongPath);
      assert.throws(() => assertArtifactContext(content.replace(upload, wrong), job), /regular expression/);
    }
    const wrongIdentity = upload.replace('name: q2-linux-runtime-', 'name: different-runtime-');
    assert.throws(() => assertArtifactContext(content.replace(upload, wrongIdentity), job), /regular expression/);
    // Reintroduce exactly the rejected job-level assignment from f316019d.
    const origin=file==='.github/workflows/static.yml'?'BITBI_LOCAL_RELEASE_CONTAINER':'Q2_RUNTIME_ALLOW_HOSTED_BOOTSTRAP';
    const marker=`      ${origin}: '1'\n`;assert.ok(content.includes(marker));
    const broken = content.replace(marker,marker+"      Q2_RUNTIME_ARTIFACTS: ${{ runner.temp }}/q2-runtime-evidence\n");
    assert.throws(() => assertArtifactContext(broken, job), /Runner context is unavailable/);
    // Losing the path on either caller must not hide its result from upload.
    const stepEnv = '        env:\n          Q2_RUNTIME_ARTIFACTS: ${{ runner.temp }}/q2-runtime-evidence\n';
    for (const command of ['node scripts/test-q2-runtime.mjs --preflight', 'npm run test:workers']) {
      const matches = block.split(/^      - /m).slice(1).filter(step =>
        step.split('\n').some(line => [command, `run: ${command}`].includes(line.trim())));
      assert.equal(matches.length, 1, `Mutation must target one actual caller in ${job}: ${command}`);
      const caller = matches[0];
      assert.ok(caller.includes(stepEnv), `Caller must have the artifact environment before mutation: ${command}`);
      const brokenBlock = block.replace(caller, caller.replace(stepEnv, ''));
      assert.throws(() => assertArtifactContext(content.replace(block, brokenBlock), job), /Artifact environment/);
    }
  }
});

// Resolve the actual repository module graph. This validates staging closure,
// not kernel isolation or native product acceptance; no suite executes here.
test('default native runtime plan stages every actual suite and control input', async t => {
  const { runtimeSuites } = await import('../tests/helpers/q2-runtime/runner.mjs');
  const expected = [
    ['q4-public-video', 'tests/q4-runtime-public-video.mjs', 'runPublicVideoTests'],
    ['q4-stream', 'tests/q4-runtime-stream.mjs', 'runStreamTests'],
    ['q4-memory', 'tests/q4-runtime-memory.mjs', 'runMemoryTests'],
    ['q4-video', 'tests/q4-runtime-video.mjs', 'runVideoTests'],
    ['q4-subscription', 'tests/q4-runtime-subscription.mjs', 'runSubscriptionTests'],
  ];
  assert.deepEqual(runtimeSuites.filter(([name]) => name.startsWith('q4-')).map(([name]) => name), expected.map(([name]) => name));
  for (const [name, filename, exportName] of expected) {
    const actual = await import(pathToFileURL(path.join(root, filename)).href);
    assert.equal(runtimeSuites.find(([suite]) => suite === name)[1], actual[exportName], 'Run the actual exported suite function');
  }
  assert.equal(runtimeSuites.find(([name])=>name==='model-status')[1],
    (await import('../tests/admin-model-status-runtime.mjs')).runModelStatusTests);
  assert.equal(runtimeSuites.find(([name])=>name==='website-assistant')[1],
    (await import('../tests/website-assistant-runtime.mjs')).runWebsiteAssistantTests);
  const controls = [...new Set(runtimeSuites.filter(([, , options]) => !options.referenceOnly)
    .map(([, , options]) => options.q4Control
      ? `tests/helpers/${options.q4Control}` : 'tests/helpers/q2-runtime/control.mjs'))];
  const entryPoints = ['tests/helpers/q2-runtime/runner.mjs', 'tests/helpers/q2-runtime/linux-isolated.mjs',
    'tests/helpers/q2-runtime/linux-runtime-child.mjs', ...controls];
  const requireAuth = createRequire(path.join(root, 'workers/auth/package.json'));
  const esbuild = requireAuth('esbuild');
  const compiled = esbuild.buildSync({ absWorkingDir: root, entryPoints, bundle: true, write: false,
    metafile: true, packages: 'external', platform: 'node', format: 'esm',
    outdir: 'unused-q4-closure-output', logLevel: 'silent' });
  const imports = Object.keys(compiled.metafile.inputs).sort();
  const plan = stageInputPlan();
  const coveredBy = (input, candidatePlan) => candidatePlan.some(item => input === item || input.startsWith(`${item}/`));
  // esbuild's import graph excludes fs reads. Resolve media literals from the
  // actual suite/control graph too, including the bounded music extension
  // template. Do not derive this inventory from the staging allowlist itself.
  const mediaInputs = new Set();
  for (const input of imports.filter(name => name !== 'tests/helpers/q2-runtime/linux-hosted.mjs')) {
    assert.doesNotMatch(read(input), /readFile(?:Sync)?\(\s*['"`][^'"`\r\n]*fixtures\/media\//,
      `${input}: native media reads must resolve against their module or explicit repository root, never cwd`);
    for (const match of read(input).matchAll(/(['"`])([^'"`\r\n]*fixtures\/media\/[^'"`\r\n]*)\1/g)) {
      const reference = match[2];
      const resolved = reference.startsWith('tests/') ? reference : path.posix.normalize(path.posix.join(path.posix.dirname(input), reference));
      assert.ok(resolved.startsWith('tests/fixtures/media/'), `${input}: media reference must stay in the fixture tree`);
      const directory = path.posix.dirname(resolved), basename = path.posix.basename(resolved);
      assert.ok(!directory.includes('${'), `${input}: dynamic media directories need an explicit closure check`);
      const pattern = new RegExp(`^${basename.split(/\$\{[^}]+\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')}$`);
      const matches = fs.readdirSync(path.join(root, directory)).filter(name => pattern.test(name));
      assert.ok(matches.length, `${input}: unresolved media fixture ${reference}`);
      for (const name of matches) mediaInputs.add(`${directory}/${name}`);
    }
  }
  for (const filename of ['canvas-preview.mp4', 'canvas-end-frame.mp4', 'member-music.mp3', 'member-music.opus']) {
    assert.ok(mediaInputs.has(`tests/fixtures/media/${filename}`), `Actual media reader graph includes ${filename}`);
  }
  const checkClosure = candidatePlan => {
    const missing = [...imports, ...mediaInputs].filter(input => !coveredBy(input, candidatePlan));
    assert.deepEqual(missing, [], 'Every resolved repository import must exist in the Linux stage plan');
  };
  checkClosure(plan);
  for (const filename of mediaInputs) {
    assert.throws(() => checkClosure(plan.filter(item => !coveredBy(filename, [item]))), /Every resolved repository import/,
      `Removing ${filename} must fail before a hosted run`);
  }
  for (const filename of [
    ...expected.map(([, filename]) => filename), ...controls, 'tests/admin-model-status-runtime.mjs', 'tests/model-pricing-runtime.mjs', 'tests/appearance-runtime.mjs', 'tests/helpers/model-pricing-control.mjs', 'tests/asset-preview-details-runtime.mjs',
    'tests/helpers/q4-stream-fixture.mjs', 'tests/helpers/q4-memory-fixture.mjs',
    'tests/helpers/q4-subscription-payloads.cjs', 'tests/helpers/canvas-video-control.mjs', 'tests/helpers/canvas-music-control.mjs',
    'tests/helpers/elevenlabs-member-control.mjs', 'tests/helpers/canvas-contributors-control.mjs', 'tests/helpers/canvas-agent-control.mjs', 'tests/fixtures/canvas-agent-profiles.mjs', 'tests/helpers/canvas-assembly-control.mjs', 'workers/ai/src/routes/music.js',
    'tests/helpers/canvas-agent-model-operation-control.mjs', 'tests/helpers/canvas-agent-model-operation-cases.mjs', 'tests/helpers/canvas-agent-settlement-review-control.mjs',
    'tests/helpers/canvas-image-scheduling-control.mjs', 'tests/helpers/canvas-agent-h3-recovery-control.mjs','tests/helpers/canvas-agent-media-completion-control.mjs','tests/helpers/canvas-agent-media-policy-control.mjs','tests/helpers/canvas-agent-media-action-policy-control.mjs','tests/helpers/canvas-assistant-migration-control.mjs','tests/helpers/canvas-assistant-model-control.mjs', 'tests/helpers/canvas-conversation-decisions-control.mjs',
    'tests/helpers/canvas-agent-preflight-control.mjs', 'tests/helpers/canvas-agent-autonomy-control.mjs', 'tests/helpers/canvas-agent-conversation-control.mjs', 'tests/helpers/canvas-agent-conversation-recovery-control.mjs', 'tests/helpers/canvas-agent-natural-control.mjs', 'tests/helpers/canvas-agent-action-recovery-control.mjs',
    'tests/helpers/canvas-project-lifecycle-control.mjs','tests/helpers/canvas-notifications-control.mjs','tests/helpers/canvas-agent-explanation-control.mjs',
    'tests/helpers/canvas-incident-control.mjs','tests/helpers/canvas-agent-plan-interpretation-control.mjs','tests/helpers/canvas-agent-plan-correction-review-control.mjs',
    'tests/website-assistant-runtime.mjs', 'tests/helpers/website-assistant-policy.mjs',
    'js/shared/flux-2-max-identity.mjs', 'tests/helpers/canvas-smooth-control.mjs',
  ]) {
    assert.ok(imports.includes(filename), `Actual resolved graph includes ${filename}`);
    assert.throws(() => checkClosure(plan.filter(item => !coveredBy(filename, [item]))), /Every resolved repository import/,
      `Removing ${filename} must fail before a hosted run`);
  }
  const f = fixture(t);
  const staged = stageRuntimeInputs(root, f.staged, plan);
  assert.ok(staged.files >= imports.length);
  for (const filename of imports) assert.deepEqual(fs.readFileSync(path.join(f.staged, filename)), fs.readFileSync(path.join(root, filename)), filename);
  const checkMediaBytes = () => {
    for (const filename of mediaInputs) assert.deepEqual(fs.readFileSync(path.join(f.staged, filename)), fs.readFileSync(path.join(root, filename)), filename);
  };
  checkMediaBytes();
  const pricingFixture = path.join(f.staged, 'tests/fixtures/media/canvas-preview.mp4');
  const pricingBytes = fs.readFileSync(pricingFixture);
  fs.unlinkSync(pricingFixture);
  assert.throws(checkMediaBytes, /ENOENT.*canvas-preview\.mp4/, 'The actual omitted pricing fixture must fail in the isolated tree');
  fs.writeFileSync(pricingFixture, pricingBytes, { flag: 'wx' });
  checkMediaBytes();
  // Import the actual member suite from the copied tree, not the checkout.
  // A fresh process also proves removal fails rather than hitting Node's cache.
  const memberEntry = pathToFileURL(path.join(f.staged, 'tests/member-generation-runtime.mjs')).href;
  const importMember = () => spawnSync(process.execPath, ['--input-type=module', '-e',
    `const suite = await import(${JSON.stringify(memberEntry)}); if(typeof suite.runMemberGenerationTests !== 'function') process.exit(1);`],
    { cwd: f.base, env: { PATH: path.dirname(process.execPath) }, encoding: 'utf8', timeout: 15000 });
  const imported = importMember(); assert.equal(imported.status, 0, imported.stderr);
  for (const filename of ['tests/asset-preview-details-runtime.mjs', 'js/shared/flux-2-max-identity.mjs']) {
    const stagedPath = path.join(f.staged, filename), bytes = fs.readFileSync(stagedPath);
    fs.unlinkSync(stagedPath);
    const missing = importMember();
    assert.notEqual(missing.status, 0, `Removing ${filename} must break the actual staged import`);
    assert.match(missing.stderr, /ERR_MODULE_NOT_FOUND/);
    assert.ok(missing.stderr.includes(path.basename(filename)), `Missing module diagnostic identifies ${filename}`);
    fs.writeFileSync(stagedPath, bytes, { flag: 'wx' });
  }
  // Miniflare loads this fixture by URL, outside the static import graph.
  // It must remain available with identical bytes in the isolated Linux tree.
  const imageBinding = 'tests/helpers/q2-runtime/image25-ai-binding.mjs';
  assert.deepEqual(fs.readFileSync(path.join(f.staged, imageBinding)), fs.readFileSync(path.join(root, imageBinding)));
  const { plugins } = await import(pathToFileURL(path.join(f.staged, imageBinding)).href);
  assert.deepEqual(plugins['q2-image25-ai'].getBindings({ config: { env: { AI: { type: 'unsafe:q2-image25-ai' } } } }), [
    { name: 'AI', wrapped: { moduleName: 'cloudflare-internal:ai-api', innerBindings: [{ name: 'fetcher', service: { name: 'core:user:q2-image25-ai' } }] } },
  ]);
  const videoFixture = 'tests/fixtures/media/canvas-end-frame.mp4';
  assert.deepEqual(fs.readFileSync(path.join(f.staged, videoFixture)), fs.readFileSync(path.join(root, videoFixture)),
    'Canvas runtime reads the real video fixture from the isolated input tree');
  const buildControl = () => esbuild.buildSync({ absWorkingDir: f.staged,
    entryPoints: ['tests/helpers/q2-runtime/control.mjs'], bundle: true, write: false,
    format: 'esm', platform: 'browser', target: 'es2022', metafile: true, logLevel: 'silent', legalComments: 'none' });
  const control = buildControl();
  assert.equal(control.outputFiles.length, 1);
  assert.ok(Object.values(control.metafile.outputs).every(output => output.imports.length === 0));
  fs.unlinkSync(path.join(f.staged, 'tests/helpers/canvas-video-control.mjs'));
  assert.throws(buildControl, /Could not resolve.*canvas-video-control/, 'The old staged tree must fail the real Control build');
  t.diagnostic(`Resolved ${imports.length} source modules and ${mediaInputs.size} media fixtures and built the standard control from ${staged.files} actual staged files; ${expected.length} Q4 suites plus ${controls.length} native controls.`);
});


test('Canvas rejected reference verifier preserves populated receipts and catches new or changed usage, charges and dispatch', async () => {
  const {runCanvasTests}=await import('../tests/helpers/q2-runtime/canvas.mjs');
  const target='image25_native_owned_reference_boundary_and_unverified_tariff_blocks_dispatch';
  const completed=new Error('Reference rejection boundary finished');
  const exercise=async broken=>{
    const attempts=[{id:'historical-attempt',user_id:'historical-owner',status:'succeeded'}];
    const ledger=[{id:'historical-debit',user_id:'historical-owner',amount:-78}];
    let requests=0,verified=false;
    const f={
      migrations:['0108','0109','0110','0112'].map(path=>({path,statements:[]})),
      db:{prepare:discoveryConsentPrepare,batch:async()=>{}},sql:()=>({run:async()=>{}}),
      control:async()=>Response.json({cookie:'synthetic'}),bucket:{put:async()=>{}},canvasProvider:{requests:[]},
      rows:async sql=>{
        if(sql==='SELECT * FROM member_ai_usage_attempts_v2 ORDER BY id')return structuredClone(attempts);
        if(sql==='SELECT * FROM member_credit_ledger ORDER BY id')return structuredClone(ledger);
        if(sql.includes('sqlite_schema'))return [{sql:'synthetic pre-migration trigger'}]; // Pre-migration verifier rejects the obsolete trigger.
        throw Error('Unexpected fixture query: '+sql);
      },
      scalar:async(sql,...args)=>{
        if(sql==='SELECT revision AS value FROM model_pricing_state WHERE id=1')return 7;
        assert.equal(sql,'SELECT COUNT(*) AS value FROM member_ai_usage_attempts_v2 WHERE user_id IN (?,?)');
        return attempts.filter(row=>args.includes(row.user_id)).length;
      },
      test:async(name,operation)=>{if(name===target){await operation();verified=true;throw completed;}},
      mf:{dispatchFetch:async(url,init)=>{
        assert.equal(url,'https://bitbi.ai/api/ai/generate-image');
        requests++;const key=init.headers['Idempotency-Key'];
        if(key==='image25-invalid-mime'){
          if(broken==='new-attempt')attempts.push({id:'unexpected-attempt',user_id:'q2-workerd-member',status:'pending'});
          if(broken==='changed-attempt')attempts[0].status='unknown';
          if(broken==='changed-debit')ledger[0].amount=-79;
          if(broken==='dispatch')f.canvasProvider.requests.push({path:'/ai/run'});
          return Response.json({ok:false},{status:400});
        }
        if(key==='image25-too-many')return Response.json({ok:false},{status:400});
        if(key==='image25-foreign')return Response.json({ok:false},{status:404});
        assert.match(key,/^image25-openai\/gpt-image-2\.5-(?:sunburst|flare)$/);
        return Response.json({code:'gpt_image_25_reference_pricing_unavailable'},{status:503});
      }},
    };
    if(!broken){
      await assert.rejects(()=>runCanvasTests({...f,migrations:f.migrations.filter(migration=>migration.path!=='0112')}),/Populated assistant migration must be exercised/);
      assert.equal(requests,0,'Missing migration setup must fail before the selected rejection boundary');
    }
    try{await runCanvasTests(f);}catch(error){
      assert.equal(requests,7,'The actual rejection verifier reaches every request before its durable checks');
      if(broken){assert.equal(verified,false);assert.notEqual(error,completed);assert.match(error.message,
        broken==='changed-debit'?/cannot create or mutate credit entries/:broken==='dispatch'?/cannot dispatch a provider/:/cannot create or mutate usage attempts/);}
      else{assert.equal(error,completed);assert.equal(verified,true);}
      return;
    }
    assert.fail('The selected actual verifier must finish or reject the broken boundary');
  };
  await exercise(null);
  for(const broken of ['new-attempt','changed-attempt','changed-debit','dispatch'])await exercise(broken);
});

test('Canvas reference fixture reads the staged bytes from a non-repository cwd', t => {
  const f = fixture(t);
  const moduleName = 'tests/helpers/q2-runtime/canvas.mjs';
  const fixtureName = 'tests/fixtures/media/member-image.png';
  const source = read(moduleName);
  const bytes = fs.readFileSync(path.join(root, fixtureName));
  const digest = createHash('sha256').update(bytes).digest('hex');
  f.put(moduleName, source);
  f.put('scripts/lib/canvas-export-readiness.mjs',read('scripts/lib/canvas-export-readiness.mjs'));
  f.put(fixtureName, bytes);
  const consentModules=['workers/auth/src/lib/minimax-consent.js', 'workers/auth/src/lib/tokens.js', 'workers/auth/src/lib/activity.js', 'workers/auth/src/lib/activity-search.js', 'js/shared/minimax-consent.mjs', 'js/shared/worker-observability.mjs'];
  for(const file of consentModules)f.put(file,read(file));
  const retentionSql=read('workers/auth/migrations/0108_canvas_creative_export_retention.sql').slice(read('workers/auth/migrations/0108_canvas_creative_export_retention.sql').indexOf('CREATE TRIGGER'));
  const child = `
    import assert from 'node:assert/strict';
    import { createHash } from 'node:crypto';
    const { runCanvasTests } = await import(process.argv[1]);
    const reached = new Error('fixture read reached');
    let migrated=false,assistantSeed=0;
    const f = {
      migrations: [{path:'0108_canvas_creative_export_retention.sql',statements:[]},
        {path:'0109_canvas_agent_conversations.sql',statements:[]},{path:'0110_canvas_agent_conversation_actions.sql',statements:[]},{path:'0112_canvas_assistant_models_and_scheduling.sql',statements:[]}],
      db: {prepare:${discoveryConsentPrepare.toString()},batch:async()=>{migrated=true;}},
      rows: async sql => sql.startsWith('SELECT sql FROM sqlite_schema') ? [{sql:migrated?${JSON.stringify(retentionSql)}:${JSON.stringify(retentionSql.replace('IN (7,8)','=7'))}}] : sql.includes('sqlite_schema') ? Array.from({length:sql.includes('canvas_agent_proposal_immutable')?8:sql.includes('canvas_preview_base_fence')?3:sql.includes('canvas_audio_timeline_immutable')?1:sql.includes('canvas_seam_result_immutable')?2:7},()=>({name:'synthetic-guard'})) : [],
      scalar: async sql => {
        assert.equal(sql, 'SELECT revision AS value FROM model_pricing_state WHERE id=1');
        return 7;
      },
      sql: () => ({ run: async () => {} }),
      control: async route => {if(route==='/canvas-assistant-migration-seed')assistantSeed++;return Response.json({ cookie: 'synthetic' });},
      test: async (name, operation) => {
        if(name==='canvas_assistant_models_populated_migration')return; // This file-resolution spy does not replace the required native populated-migration callback.
        if(name==='canvas_assembly_retention_populated_migration')return; // This unit exercises fixture resolution; native D1 runs the migration proof.
        if(name==='canvas_conversation_populated_migration_preserves_historical_identity_without_transcript')return; // Native D1, not this filename-resolution fake, proves the new migration.
        if(name==='canvas_natural_chat_populated_migration_preserves_original_authority')return; // Actual native D1 owns the new authority-table proof.
        if(name==='canvas_export_release_schema_queries'){await operation();return;}
        assert.equal(name, 'image25_native_owned_reference_boundary_and_unverified_tariff_blocks_dispatch');
        assert.equal(assistantSeed,1,'Current setup reaches the assistant migration before reading the staged reference');
        await operation();
      },
      bucket: { put: async (key, bytes) => {
        assert.equal(key, 'users/q2-workerd-member/image25-0.png');
        assert.equal(createHash('sha256').update(bytes).digest('hex'), process.argv[2]);
        throw reached;
      } },
    };
    await assert.rejects(runCanvasTests(f), error => error === reached);
    console.log(JSON.stringify({ cwd: process.cwd(), sha256: process.argv[2] }));
  `;
  const run = cwd => spawnSync(process.execPath, ['--input-type=module', '-e', child,
    pathToFileURL(path.join(f.repo, moduleName)).href, digest], {
    cwd, env: { PATH: process.env.PATH }, encoding: 'utf8', timeout: 10000,
  });
  for (const cwd of [f.staged, path.parse(root).root]) {
    const result = run(cwd);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).sha256, digest);
  }
  for(const file of consentModules) {
    fs.unlinkSync(path.join(f.repo,file));
    const missing=run(f.staged);
    assert.notEqual(missing.status,0);assert.match(missing.stderr,/ERR_MODULE_NOT_FOUND/);
    f.put(file,read(file));
  }
  // Executable countercontrol: the original reader must fail, even though the
  // fixture remains in the staged module tree. This is not native D1 acceptance.
  const previous = source.replace(
    "fs.readFileSync(new URL('../../fixtures/media/member-image.png', import.meta.url))",
    "fs.readFileSync('tests/fixtures/media/member-image.png')",
  );
  assert.notEqual(previous, source);
  f.put(moduleName, previous);
  const rejected = run(f.staged);
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /ENOENT/);
});

test('model-area queue fixture reads staged bytes independently of the Linux child cwd', t => {
  const f = fixture(t), moduleName = 'tests/admin-model-status-runtime.mjs';
  const source = read(moduleName), fixtureName = 'tests/fixtures/media/member-image.png';
  const bytes = fs.readFileSync(path.join(root, fixtureName));
  const digest = createHash('sha256').update(bytes).digest('hex');
  f.put(moduleName, source); f.put(fixtureName, bytes);
  const child = `
    import assert from 'node:assert/strict';
    import { createHash } from 'node:crypto';
    const { runModelStatusTests } = await import(process.argv[1]);
    const reached = new Error('actual queue fixture read reached');
    const f = {
      migrations: [], sql: () => ({run: async () => {}}),
      scalar: async sql => {
        assert.equal(sql, 'SELECT COUNT(*) AS value FROM model_pricing_changes');
        return 3;
      },
      control: async (route, body) => {
        if(route === '/model-area-generation') {
          assert.equal(body.name, 'area-queued');
          assert.equal(createHash('sha256').update(Buffer.from(body.imageBase64, 'base64')).digest('hex'), process.argv[2]);
          throw reached;
        }
        return Response.json({cookie:'synthetic',code:'000000'});
      },
      mf: {dispatchFetch: async url => Response.json({setup:{secret:'synthetic'}}, {
        headers:{'Set-Cookie':url.endsWith('/login')?'__Host-bitbi_session=synthetic':'__Host-bitbi_admin_mfa=synthetic'}
      })},
      test: async (name, operation) => {
        if(name === 'model_area_native_area-queued_direct_admission_queue_storage_and_billing') await operation();
      },
    };
    await assert.rejects(runModelStatusTests(f), error => error === reached);
  `;
  const run = cwd => spawnSync(process.execPath, ['--input-type=module', '-e', child,
    pathToFileURL(path.join(f.repo, moduleName)).href, digest], {
    cwd, env: {PATH: process.env.PATH}, encoding: 'utf8', timeout: 10000,
  });
  for(const cwd of [f.staged, path.parse(root).root]) {
    const result = run(cwd); assert.equal(result.status, 0, result.stderr);
  }
  const previous = source.replace("new URL('./fixtures/media/member-image.png',import.meta.url)", "'tests/fixtures/media/member-image.png'");
  assert.notEqual(previous, source); f.put(moduleName, previous);
  const rejected = run(f.staged); assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /ENOENT/);
});

test('host network comparison canonicalizes order but retains interface, address, MTU and route changes', () => {
  const rows = [{ ifname: 'eth0', ifindex: 2, flags: ['UP','LOWER_UP'], mtu: 1500, operstate: 'UP',
    addr_info: [{ family:'inet', local:'192.0.2.1', prefixlen:24, scope:'global' }, {family:'inet6',local:'2001:db8::1',prefixlen:64,scope:'global'}] },
    {ifname:'lo',ifindex:1,flags:['LOOPBACK','UP'],mtu:65536,addr_info:[]}];
  const before = canonicalInterfaces(rows), reordered = structuredClone(rows).reverse();
  for (const row of reordered) { row.flags.reverse(); row.addr_info.reverse(); }
  assert.deepEqual(canonicalInterfaces(reordered),before);
  for (const mutate of [x=>x.push({ifname:'new0',ifindex:3,flags:[],mtu:1500,addr_info:[]}),
    x=>x[0].mtu++,x=>x[0].flags.pop(),x=>x[0].operstate='DOWN',x=>x[0].addr_info[0].local='192.0.2.2',
    x=>x[0].addr_info[0].prefixlen=16,x=>x[0].master='other']) {
    const changed = structuredClone(rows); mutate(changed); assert.notDeepEqual(canonicalInterfaces(changed),before);
    const diff = networkFieldDiff(before,canonicalInterfaces(changed),'synthetic-local-diff-key');
    assert.ok(diff.length); assert.ok(!JSON.stringify(diff).includes('192.0.2.'));
  }
  const routes=[{dst:'default',gateway:'192.0.2.254',dev:'eth0',metric:100,flags:['onlink','linkdown']},{dst:'2001:db8::/64',dev:'eth0',metric:256}];
  assert.deepEqual(canonicalRoutes(routes),canonicalRoutes(structuredClone(routes).reverse().map(x=>({...x,flags:x.flags?.reverse()})).map(x=>{if(!x.flags)delete x.flags;return x;})));
  for (const patch of [{gateway:'192.0.2.253'},{dev:'other'},{metric:101},{dst:'192.0.2.0/24'}])
    assert.notDeepEqual(canonicalRoutes(routes),canonicalRoutes([{...routes[0],...patch},routes[1]]));
  assert.deepEqual(canonicalRoutes(routes),canonicalRoutes(routes.map(x=>({...x,expires:2}))));
});

test('postcheck failures retain the earlier bootstrap or runtime failure', () => {
  const primary=new Error('native assertion failed'),post=new Error('network changed');
  assert.throws(()=>throwHostedFailures(primary,[post]),error=>error instanceof AggregateError
    && error.errors[0]===primary && error.errors[1]===post && /Execution: native assertion failed/.test(error.message));
  assert.throws(()=>throwHostedFailures(null,[post]),/Postcheck: network changed/);
  assert.throws(()=>throwHostedFailures(primary,[]),/Execution: native assertion failed/);
  assert.doesNotThrow(()=>throwHostedFailures(null,[]));
});


test('ambient host inventory is diagnostic; own namespace and child completion remain required', () => {
  const before = { namespace: 'host-net', sha256: 'old', names: ['eth0', 'lo'] };
  const after = { namespace: 'host-net', sha256: 'new', names: ['ambient0', 'eth0', 'lo'] };
  const initial = { passed: true, namespaces: { net: 'private-net', mnt: 'private-mnt', pid: 'private-pid', ipc: 'private-ipc' } };
  const final = structuredClone(initial);
  assert.doesNotThrow(() => assertHostedCompletion({ before, after, initial, final }));
  for (const patch of [{ after: { ...after, namespace: 'other-host' } }, { final: null }, { initial: { passed: false } },
    { final: { ...final, namespaces: { ...final.namespaces, net: 'host-net' } } }]) {
    assert.throws(() => assertHostedCompletion({ before, after, initial, final, ...patch }));
  }
  const row = (name, index) => ({ name, index, mtu: 1500, addresses: [] });
  const diff = networkFieldDiff([row('eth0',2), row('lo',1)], [row('ambient0',4), row('eth0',2), row('lo',1)], 'local-secret');
  assert.equal(diff.length, 1); assert.equal(diff[0].field, 'interface:4:ambient0');
});

test('child final boundary rejects privilege, routes, mounts, credentials and namespace loss', () => {
  const boundary = { parent_namespaces: {}, private_namespaces: {} };
  for (const name of ['net','mnt','pid','ipc']) { boundary.parent_namespaces[name] = 'host-' + name; boundary.private_namespaces[name] = 'private-' + name; }
  const good = { privileges: { Uid:'65534 65534 65534 65534', Gid:'65534 65534 65534 65534', Groups:'',
    CapInh:'0', CapPrm:'0', CapEff:'0', CapBnd:'0', CapAmb:'0', NoNewPrivs:'1' }, namespaces: { ...boundary.private_namespaces },
    interfaces:['lo'], ipv4Routes:[], ipv6Devices:['lo'], exposedPaths:[], unexpectedEnvironment:[],
    mounts:Object.fromEntries(['/runtime/node','/runtime/curl','/runtime/setpriv','/workspace'].map(n => [n,['ro','nosuid','nodev']])) };
  assert.doesNotThrow(() => assertIsolatedBoundary(good, boundary));
  const faults = [s => { s.privileges.Uid = '0 0 0 0'; }, s => { s.privileges.NoNewPrivs = '0'; },
    ...['CapInh','CapPrm','CapEff','CapBnd','CapAmb'].map(k => s => { s.privileges[k] = '1'; }),
    s => { s.privileges.Groups = '0'; }, s => { s.namespaces.net = 'host-net'; }, s => { delete s.namespaces.ipc; },
    s => { s.interfaces.push('eth0'); }, s => { s.ipv4Routes.push('outside'); }, s => { s.ipv6Devices.push('eth0'); },
    s => { s.mounts['/workspace'] = ['rw']; }, s => { s.exposedPaths.push('/var/run/docker.sock'); },
    s => { s.unexpectedEnvironment.push('CLOUDFLARE_API_TOKEN'); }];
  for (const fault of faults) { const state = structuredClone(good); fault(state); assert.throws(() => assertIsolatedBoundary(state, boundary)); }
});

// A scoped suite changes coverage, never the namespace/credential boundary.
test('focused native scopes dispatch through the actual child and preserve boundaries', async () => {
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  assert.deepEqual(parseRuntimeArgs(['--suite','member-generation'],{}),{preflight:false,artifacts:null,suite:'member-generation'});
  assert.throws(()=>parseRuntimeArgs(['--suite','unknown'],{}));
  assert.throws(()=>parseRuntimeArgs(['--suite','member-generation','--suite','member-generation'],{}));
  assert.deepEqual(selectedRuntimeSuites('member-generation').map(([name])=>name),['member-generation']);
  assert.deepEqual(selectedRuntimeSuites(),runtimeSuites);
  assert.deepEqual(selectedRuntimeSuites('model-pricing').map(([name])=>name),['model-pricing']);
  assert.equal(parseRuntimeArgs(['--suite','model-pricing'],{}).suite,'model-pricing');
  assert.deepEqual(selectedRuntimeSuites('model-status').map(([name])=>name),['model-status']);
  assert.equal(parseRuntimeArgs(['--suite','model-status'],{}).suite,'model-status');
  assert.deepEqual(selectedRuntimeSuites('canvas').map(([name])=>name),['canvas']);
  assert.equal(parseRuntimeArgs(['--suite','canvas'],{}).suite,'canvas');
  assert.equal(parseRuntimeArgs(['--suite','canvas-completion'],{}).suite,'canvas-completion');
  assert.deepEqual(selectedRuntimeSuites('canvas-completion').map(([name])=>name),['canvas-completion']);
  assert.equal(selectedRuntimeSuites('canvas-completion')[0][1],(await import('../tests/helpers/q2-runtime/canvas.mjs')).runCanvasCompletionTests);
  assert.equal(parseRuntimeArgs(['--suite','canvas-audio'],{}).suite,'canvas-audio');
  assert.equal(selectedRuntimeSuites('canvas-audio')[0][1],(await import('../tests/helpers/q2-runtime/canvas.mjs')).runCanvasAudioTests);
  assert.equal(parseRuntimeArgs(['--suite','canvas-audio-fit'],{}).suite,'canvas-audio-fit');
  assert.equal(selectedRuntimeSuites('canvas-audio-fit')[0][1],(await import('../tests/helpers/q2-runtime/canvas.mjs')).runCanvasAudioFitTests);
  assert.equal(parseRuntimeArgs(['--suite','canvas-transitions'],{}).suite,'canvas-transitions');
  assert.equal(selectedRuntimeSuites('canvas-transitions')[0][1],(await import('../tests/helpers/q2-runtime/canvas.mjs')).runCanvasTransitionTests);
  assert.equal(parseRuntimeArgs(['--suite','canvas-retention'],{}).suite,'canvas-retention');
  assert.equal(selectedRuntimeSuites('canvas-retention')[0][1],(await import('../tests/helpers/q2-runtime/canvas.mjs')).runCanvasRetentionTests);
  assert.deepEqual(selectedRuntimeSuites('q4-stream').map(([name])=>name),['q4-stream']);
  assert.equal(parseRuntimeArgs(['--suite','q4-stream'],{}).suite,'q4-stream');
  assert.deepEqual(selectedRuntimeSuites('q4-subscription').map(([name])=>name),['q4-subscription']);
  assert.equal(parseRuntimeArgs(['--suite','q4-subscription'],{}).suite,'q4-subscription');
  assert.equal(selectedRuntimeSuites('q4-subscription')[0],runtimeSuites.find(([name])=>name==='q4-subscription'));
  assert.throws(()=>parseRuntimeArgs(['--suite','q4-consumer-unknown'],{}));
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["q4-subscription"\]/);
  assert.deepEqual(selectedRuntimeSuites('website-assistant').map(([name])=>name),['website-assistant']);
  assert.equal(parseRuntimeArgs(['--suite','website-assistant'],{}).suite,'website-assistant');
  assert.equal(parseRuntimeArgs(['--suite','minimax-consent'],{}).suite,'minimax-consent');
  assert.equal(selectedRuntimeSuites('minimax-consent')[0][1],(await import('../tests/minimax-consent-runtime.mjs')).runMinimaxConsentTests);
  assert.throws(()=>selectedRuntimeSuites('unknown'));
  const bootstrap=read('tests/helpers/q2-runtime/linux-bootstrap.py');
  assert.match(bootstrap,/choices=\["minimax-consent", "member-generation", "model-status", "model-pricing", "appearance", "canvas", "canvas-completion", "canvas-audio", "canvas-audio-fit", "canvas-transitions", "canvas-retention", "q4-stream", "website-assistant"\]/);
  assert.match(bootstrap,/"website-assistant-result.json"/);
  // Execute the unchanged child module with synthetic process/import boundaries.
  // This checks dispatch ordering, not Linux kernel isolation (required in CI).
  const child = spawnSync(process.execPath, ['--experimental-vm-modules', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {SourceTextModule,SyntheticModule,createContext} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of [undefined,'minimax-consent','member-generation','model-status','model-pricing','appearance','canvas','canvas-completion','canvas-audio','canvas-audio-fit','canvas-transitions','canvas-retention','q4-stream','q4-subscription','website-assistant','unknown','',null,false]) {
      for(const fault of [null,'platform','uid','gid']) {
        const calls=[], context=createContext({process:{platform:fault==='platform'?'darwin':'linux',
          getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
        const modules={
          'node:assert/strict':{default:assert},
          'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},
          './runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}},
        };
        const load=async name=>{assert.ok(modules[name],name);calls.push(name);
          const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [k,v]of Object.entries(modules[name]))this.setExport(k,v);},{context});
          await m.link(()=>{});await m.evaluate();return m;};
        const m=new SourceTextModule(source,{context,importModuleDynamically:load});await m.link(load);
        if(!fault && [undefined,null,'minimax-consent','member-generation','model-status','model-pricing','appearance','canvas','canvas-completion','canvas-audio','canvas-audio-fit','canvas-transitions','canvas-retention','q4-stream','q4-subscription','website-assistant'].includes(suite)) {
          await m.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);
        } else {
          await assert.rejects(m.evaluate());assert.ok(!calls.includes('./runner.mjs'));
          if(fault)assert.ok(!calls.includes('boundary'));
        }
      }
    }
  `], {cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(child.status,0,child.stderr);

});

// Historical retention verifies its original callback body, not today's larger
// Canvas suite. The actual current caller is independently discovered below.
async function historicalCanvasContinuations(readGit=()=>{
  const result=spawnSync('git',['show','100645a3a501d98aff50e6235fbeaf4844016790:tests/helpers/q2-runtime/canvas.mjs'],{cwd:root});
  assert.equal(result.status,0,'Pinned historical Canvas caller is unavailable');return result.stdout;
}) {
  const bytes=readGit();
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'e957a81095b0d5ac5484f2de724833abd0f9b871ef56705aeff08974da06ad6b','Historical Canvas callback body changed');
  const original=bytes.toString(),relative="'../../../scripts/lib/canvas-export-readiness.mjs'";
  assert.equal(original.split(relative).length,2);
  const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
  const fullUrl=url(original.replace(relative,JSON.stringify(pathToFileURL(path.join(root,'scripts/lib/canvas-export-readiness.mjs')).href)));
  const tail=read('tests/helpers/q2-runtime/canvas-policy-tail.mjs'),binding="'./canvas.mjs'";
  assert.equal(tail.split(binding).length,2);
  return {full:await import(fullUrl),tail:await import(url(tail.replace(binding,JSON.stringify(fullUrl))))};
}
function assertCurrentCanvasDiscovery(names,historical) {
  assert.equal(new Set(names).size,names.length,'Current Canvas discovery contains duplicate callbacks');
  const retained=new Set(historical);
  assert.deepEqual(names.filter(name=>retained.has(name)),historical,'Current Canvas must preserve the historical callbacks and order');
  for(const name of [
    ...['exact','unrelated','concurrent','debit-crash','graph-crash','cancelled','expired','taken-over','edited','invalid-plan','usage-invalid','raw-usage-contract','over-reservation','identity'].map(name=>'canvas_planning_settlement_'+name.replaceAll('-','_')),
    'canvas_natural_chat_native_stale-metering-quote','canvas_assistant_models_populated_migration',
  ])assert.equal(names.filter(value=>value===name).length,1,`Current Canvas omitted required ${name}`);
}

test('Canvas policy tail fixes the complete actual inventory and never repeats retained callbacks', async () => {
  const {runCanvasTests,runCanvasAudioTests,runCanvasTransitionTests}=await import('../tests/helpers/q2-runtime/canvas.mjs');
  const {canvasPolicyPrefix,canvasPolicyTailInventory,runCanvasPolicyTailTests}=await import('../tests/helpers/q2-runtime/canvas-policy-tail.mjs');
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  assert.equal(parseRuntimeArgs(['--suite','canvas-policy-tail'],{}).suite,'canvas-policy-tail');
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-policy-tail','--suite','canvas'],{}));
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-policy-tail-other'],{}));
  assert.deepEqual(selectedRuntimeSuites('canvas-policy-tail').map(([name])=>name),['canvas']);
  assert.equal(selectedRuntimeSuites('canvas-policy-tail')[0][1],runCanvasPolicyTailTests);
  assert.equal(selectedRuntimeSuites('canvas')[0][1],runCanvasTests);
  assert.deepEqual(selectedRuntimeSuites(),runtimeSuites);
  assert(!runtimeSuites.some(([,run])=>run===runCanvasPolicyTailTests),'Ordinary full acceptance must not select the retained-prefix continuation');
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/"website-assistant"\] \+ \["canvas-policy-tail"\]/);
  const inventory=[...canvasPolicyPrefix,...canvasPolicyTailInventory];
  assert.equal(canvasPolicyPrefix.length,4);assert.equal(canvasPolicyTailInventory.length,183);
  assert.equal(new Set(inventory).size,187);
  assert.equal(canvasPolicyTailInventory[0],'image25_native_owned_reference_boundary_and_unverified_tariff_blocks_dispatch');
  assert.equal(canvasPolicyTailInventory.at(-1),'canvas_conversational_action_recovery_native_immediate-duration-current');
  // Callback-name discovery only. No product callback, Miniflare, native binding
  // or provider executes; ordinary setup uses explicit synthetic boundaries.
  const discover=async(run,{migrations=['0108','0109','0110']}={})=>{
    const names=[],setup=[];
    const headers=new Headers();headers.append('set-cookie','__Host-bitbi_session=synthetic; Secure');headers.append('set-cookie','__Host-bitbi_admin_mfa=synthetic; Secure');
    const f={migrations:migrations.map(path=>({path,statements:[]})),
      db:{prepare:discoveryConsentPrepare,batch:async()=>{setup.push('migration');}},sql:()=>({run:async()=>{setup.push('sql');}}),
      rows:async()=>[{sql:'synthetic pre-migration schema'}],scalar:async()=>1,
      control:async route=>{setup.push(route);return Response.json({cookie:'synthetic',code:'synthetic'});},
      mf:{dispatchFetch:async()=>Response.json({setup:{secret:'synthetic'}},{headers})},
      canvasProvider:{requests:[]},counters:{outboundDenied:0},metrics:[],
      test:async name=>{names.push(name);},
    };
    await run(f);return {names,setup};
  };
  const historical=await historicalCanvasContinuations();
  await assert.rejects(()=>historicalCanvasContinuations(()=>Buffer.from('Unreviewed historical caller')),/Historical Canvas callback body changed/);
  await assert.rejects(()=>discover(runCanvasTests),/Populated assistant migration must be exercised/);
  const current=await discover(runCanvasTests,{migrations:['0108','0109','0110','0112']});assertCurrentCanvasDiscovery(current.names,inventory);
  assert(current.setup.includes('/canvas-assistant-migration-seed'));
  // Standalone audio/transition setup applies all migrations but must not copy
  // the full Canvas suite's private migration snapshot into undeclared state.
  const standaloneMigrations=['0100','0102','0112'];
  const audio=await discover(runCanvasAudioTests,{migrations:standaloneMigrations});
  const transitions=await discover(runCanvasTransitionTests,{migrations:standaloneMigrations});
  assert(audio.setup.includes('/canvas-audio-migration-seed'));
  assert(audio.names.includes('canvas_audio_populated_schema_preserves_exports_heads_claims_quota'));
  assert(transitions.names.includes('canvas_workspace_populated_migration_preserves_legacy_positions'));
  for(const result of [audio,transitions]){
    assert.equal(result.setup.filter(step=>step==='migration').length,3);
    assert(!result.setup.includes('/canvas-assistant-migration-seed'),'Standalone setup must not seed the full-suite assistant snapshot');
  }
  for(const missing of [inventory[0],'canvas_planning_settlement_exact','canvas_natural_chat_native_stale-metering-quote','canvas_assistant_models_populated_migration'])
    assert.throws(()=>assertCurrentCanvasDiscovery(current.names.filter(name=>name!==missing),inventory));
  assert.throws(()=>assertCurrentCanvasDiscovery([...current.names,current.names[0]],inventory));
  const full=await discover(historical.full.runCanvasTests),tail=await discover(historical.tail.runCanvasPolicyTailTests);
  assert.deepEqual(full.names,inventory);assert.deepEqual(tail.names,canvasPolicyTailInventory);
  assert.deepEqual(tail.setup,full.setup,'The continuation must preserve all outside-callback migration and seed setup');
  assert(tail.setup.includes('/canvas-natural-migration-seed'));
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {SourceTextModule,SyntheticModule,createContext} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/canvas-policy-tail.mjs','utf8');
    const expected=${JSON.stringify(inventory)},tail=${JSON.stringify(canvasPolicyTailInventory)};
    for(const fault of [null,'prefix-missing','prefix-order','tail-missing','tail-duplicate','foreign','extra','operation-failed']){
      const names=[...expected],executed=[],markers=[],context=createContext({});
      if(fault==='prefix-missing')names.shift();
      if(fault==='prefix-order')[names[0],names[1]]=[names[1],names[0]];
      if(fault==='tail-missing')names.pop();
      if(fault==='tail-duplicate')names.splice(5,0,names[4]);
      if(fault==='foreign')names[4]='foreign-case';
      if(fault==='extra')names.push('extra-case');
      const modules={'node:assert/strict':{default:assert},'./canvas.mjs':{runCanvasTests:async f=>{
        markers.push('setup');for(const name of names)await f.test(name,async()=>{
          executed.push(name);if(fault==='operation-failed')throw Error('Synthetic required callback failure');
        });markers.push('finished');
      }}};
      const load=async name=>{assert(modules[name]);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(source,{context});await module.link(load);await module.evaluate();
      const run=()=>module.namespace.runCanvasPolicyTailTests({test:async(name,operation)=>{await operation();}});
      if(fault)await assert.rejects(run);else{await run();assert.deepEqual(executed,tail);assert.deepEqual(markers,['setup','finished']);}
      assert(!executed.some(name=>expected.slice(0,4).includes(name)),'Retained callbacks must never execute');
      if(fault==='operation-failed'){assert.deepEqual(executed,[tail[0]]);assert.deepEqual(markers,['setup']);}
    }
    const childSource=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of ['canvas-policy-tail','canvas-policy-tail-other'])for(const fault of [null,'platform','uid','gid']){
      const calls=[],context=createContext({process:{platform:fault==='platform'?'darwin':'linux',getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
      const modules={'node:assert/strict':{default:assert},'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},'./runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}}};
      const load=async name=>{assert(modules[name]);calls.push(name);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(childSource,{context,importModuleDynamically:load});await module.link(load);
      if(!fault&&suite==='canvas-policy-tail'){await module.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);}
      else{await assert.rejects(module.evaluate());assert(!calls.includes('./runner.mjs'));if(fault)assert(!calls.includes('boundary'));}
    }
  `],{cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(child.status,0,child.stderr);
});

test('Canvas action tail preserves all setup and executes only the final fifteen required callbacks', async () => {
  const {runCanvasTests}=await import('../tests/helpers/q2-runtime/canvas.mjs');
  const {canvasPolicyPrefix,canvasPolicyTailInventory,canvasActionsRetainedInventory,canvasActionsTailInventory,runCanvasActionsTailTests}=await import('../tests/helpers/q2-runtime/canvas-policy-tail.mjs');
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  assert.equal(parseRuntimeArgs(['--suite','canvas-actions-tail'],{}).suite,'canvas-actions-tail');
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-actions-tail','--suite','canvas'],{}));
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-actions-tail-other'],{}));
  assert.deepEqual(selectedRuntimeSuites('canvas-actions-tail').map(([name])=>name),['canvas']);
  assert.equal(selectedRuntimeSuites('canvas-actions-tail')[0][1],runCanvasActionsTailTests);
  assert.equal(selectedRuntimeSuites('canvas')[0][1],runCanvasTests);
  assert.deepEqual(selectedRuntimeSuites(),runtimeSuites);
  assert(!runtimeSuites.some(([,run])=>run===runCanvasActionsTailTests),'Full acceptance must not skip retained callbacks');
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\["canvas-policy-tail"\] \+ \["canvas-actions-tail"\]/);
  const inventory=[...canvasPolicyPrefix,...canvasPolicyTailInventory];
  assert.equal(canvasActionsRetainedInventory.length,172);assert.equal(canvasActionsTailInventory.length,15);
  assert.equal(new Set(inventory).size,187);
  assert.deepEqual([...canvasActionsRetainedInventory,...canvasActionsTailInventory],inventory);
  assert.equal(canvasActionsTailInventory[0],'canvas_conversational_actions_native_assembly');
  assert.equal(canvasActionsTailInventory.at(-1),'canvas_conversational_action_recovery_native_immediate-duration-current');
  // Discover the actual full function's names and outside-callback setup only;
  // no product callback, binding, provider or retained test executes here.
  const discover=async(run,{migrations=['0108','0109','0110']}={})=>{
    const names=[],setup=[];
    const headers=new Headers();headers.append('set-cookie','__Host-bitbi_session=synthetic; Secure');headers.append('set-cookie','__Host-bitbi_admin_mfa=synthetic; Secure');
    const f={migrations:migrations.map(path=>({path,statements:[]})),
      db:{prepare:discoveryConsentPrepare,batch:async()=>{setup.push('migration');}},sql:()=>({run:async()=>{setup.push('sql');}}),
      rows:async()=>[{sql:'synthetic pre-migration schema'}],scalar:async()=>1,
      control:async route=>{setup.push(route);return Response.json({cookie:'synthetic',code:'synthetic'});},
      mf:{dispatchFetch:async()=>Response.json({setup:{secret:'synthetic'}},{headers})},
      canvasProvider:{requests:[]},counters:{outboundDenied:0},metrics:[],
      test:async name=>{names.push(name);},
    };
    await run(f);return {names,setup};
  };
  const historical=await historicalCanvasContinuations();
  await assert.rejects(()=>discover(runCanvasTests),/Populated assistant migration must be exercised/);
  const current=await discover(runCanvasTests,{migrations:['0108','0109','0110','0112']});
  assertCurrentCanvasDiscovery(current.names,inventory);assert(current.setup.includes('/canvas-assistant-migration-seed'));
  const full=await discover(historical.full.runCanvasTests),tail=await discover(historical.tail.runCanvasActionsTailTests);
  assert.deepEqual(full.names,inventory);assert.deepEqual(tail.names,canvasActionsTailInventory);
  assert.deepEqual(tail.setup,full.setup,'The action continuation preserves all outside-callback initialization');
  assert(tail.setup.includes('/canvas-natural-migration-seed'));
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {SourceTextModule,SyntheticModule,createContext} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/canvas-policy-tail.mjs','utf8');
    const expected=${JSON.stringify(inventory)},tail=${JSON.stringify(canvasActionsTailInventory)};
    for(const fault of [null,'retained-missing','retained-order','tail-missing','tail-duplicate','foreign','extra','operation-failed']){
      const names=[...expected],executed=[],markers=[],context=createContext({});
      if(fault==='retained-missing')names.splice(50,1);
      if(fault==='retained-order')[names[50],names[51]]=[names[51],names[50]];
      if(fault==='tail-missing')names.pop();
      if(fault==='tail-duplicate')names.splice(173,0,names[172]);
      if(fault==='foreign')names[172]='foreign-case';
      if(fault==='extra')names.push('extra-case');
      const modules={'node:assert/strict':{default:assert},'./canvas.mjs':{runCanvasTests:async f=>{
        markers.push('setup');for(const name of names)await f.test(name,async()=>{
          executed.push(name);if(fault==='operation-failed')throw Error('Synthetic required callback failure');
        });markers.push('finished');
      }}};
      const load=async name=>{assert(modules[name]);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(source,{context});await module.link(load);await module.evaluate();
      const run=()=>module.namespace.runCanvasActionsTailTests({test:async(name,operation)=>{await operation();}});
      if(fault)await assert.rejects(run);else{await run();assert.deepEqual(executed,tail);assert.deepEqual(markers,['setup','finished']);}
      assert(!executed.some(name=>expected.slice(0,172).includes(name)),'Previously passed callbacks must never execute');
      if(fault==='operation-failed'){assert.deepEqual(executed,[tail[0]]);assert.deepEqual(markers,['setup']);}
    }
    const childSource=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of ['canvas-actions-tail','canvas-actions-tail-other'])for(const fault of [null,'platform','uid','gid']){
      const calls=[],context=createContext({process:{platform:fault==='platform'?'darwin':'linux',getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
      const modules={'node:assert/strict':{default:assert},'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},'./runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}}};
      const load=async name=>{assert(modules[name]);calls.push(name);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(childSource,{context,importModuleDynamically:load});await module.link(load);
      if(!fault&&suite==='canvas-actions-tail'){await module.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);}
      else{await assert.rejects(module.evaluate());assert(!calls.includes('./runner.mjs'));if(fault)assert(!calls.includes('boundary'));}
    }
  `],{cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(child.status,0,child.stderr);
});

test('Canvas readiness recovery pins retained discovery and admits only fresh native callbacks',async()=>{
  const {runCanvasTests}=await import('../tests/helpers/q2-runtime/canvas.mjs');
  const {canvasReadinessRecoveryInventory,runCanvasReadinessRecoveryTests}=await import('../tests/helpers/q2-runtime/canvas-readiness-recovery.mjs');
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  const fresh=[
    ...['operator','stale_control','cancelled','expired','edited'].map(name=>'canvas_h3_original_recovery_readiness_'+name),
    ...['accepted_pending','accepted_saved','retry_recover','retry_exhausted','disabled','model_disabled','revoked','expired','edited','unknown'].map(name=>'canvas_agent_readiness_'+name),
  ];
  assert.deepEqual(canvasReadinessRecoveryInventory,fresh);
  assert.equal(parseRuntimeArgs(['--suite','canvas-readiness-recovery'],{}).suite,'canvas-readiness-recovery');
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-readiness-recovery','--suite','canvas'],{}));
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-readiness-recovery-other'],{}));
  assert.deepEqual(selectedRuntimeSuites('canvas-readiness-recovery').map(([name])=>name),['canvas']);
  assert.equal(selectedRuntimeSuites('canvas-readiness-recovery')[0][1],runCanvasReadinessRecoveryTests);
  assert.equal(selectedRuntimeSuites('canvas')[0][1],runCanvasTests);
  assert(!runtimeSuites.some(([,run])=>run===runCanvasReadinessRecoveryTests),'Full acceptance must retain every ordinary Canvas callback');
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["canvas-readiness-recovery"\]/);
  const required='tests/helpers/canvas-agent-readiness-control.mjs',plan=stageInputPlan();
  const checkStage=inputs=>assert(inputs.includes(required),'Readiness native helper must be staged');
  checkStage(plan);assert.throws(()=>checkStage(plan.filter(item=>item!==required)),/must be staged/);
  const discover=async run=>{
    const names=[],setup=[],headers=new Headers();headers.append('set-cookie','__Host-bitbi_session=synthetic; Secure');headers.append('set-cookie','__Host-bitbi_admin_mfa=synthetic; Secure');
    const f={migrations:['0108','0109','0110','0112'].map(path=>({path,statements:[]})),
      db:{prepare:discoveryConsentPrepare,batch:async()=>{setup.push('migration');}},sql:()=>({run:async()=>{setup.push('sql');}}),
      rows:async()=>[{sql:'synthetic pre-migration schema'}],scalar:async()=>1,
      control:async route=>{setup.push(route);return Response.json({cookie:'synthetic',code:'synthetic'});},
      mf:{dispatchFetch:async()=>Response.json({setup:{secret:'synthetic'}},{headers})},
      canvasProvider:{requests:[]},counters:{outboundDenied:0},metrics:[],test:async name=>{names.push(name);}};
    await run(f);return {names,setup,metrics:f.metrics};
  };
  const full=await discover(runCanvasTests),selected=await discover(runCanvasReadinessRecoveryTests);
  assert.equal(full.names.length,267);assert.deepEqual(selected.names,fresh);assert.deepEqual(selected.setup,full.setup);
  const metric=selected.metrics.find(item=>item.readinessRecovery).readinessRecovery;
  assert.deepEqual(metric.discovery,full.names);assert.deepEqual(metric.fresh,fresh);assert.equal(metric.retained.length,251);assert.deepEqual(metric.unselected,['canvas_native_canvas_agent_native_duration']);
  assert.equal(createHash('sha256').update(JSON.stringify(metric.retained)).digest('hex'),'3bcde3da85495a7cfa8190ca3ad20f8f255c7b065941f88cfbf5d1c75cd3640f');
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
    import {readFileSync} from 'node:fs';import {SourceTextModule,SyntheticModule,createContext} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/canvas-readiness-recovery.mjs','utf8');
    const expected=${JSON.stringify(full.names)},fresh=${JSON.stringify(fresh)};
    for(const fault of [null,'retained-missing','retained-order','fresh-missing','fresh-duplicate','fresh-order','foreign','extra','operation-failed']){
      const names=[...expected],executed=[],metrics=[],context=createContext({});
      const at=names.indexOf(fresh[0]);
      if(fault==='retained-missing')names.splice(50,1);
      if(fault==='retained-order')[names[50],names[51]]=[names[51],names[50]];
      if(fault==='fresh-missing')names.splice(at,1);
      if(fault==='fresh-duplicate')names.splice(at,0,fresh[0]);
      if(fault==='fresh-order')[names[at],names[at+1]]=[names[at+1],names[at]];
      if(fault==='foreign')names[at]='foreign-case';
      if(fault==='extra')names.push('extra-case');
      const modules={'node:assert/strict':{default:assert},'node:crypto':{createHash},'./canvas.mjs':{runCanvasTests:async f=>{
        for(const name of names)await f.test(name,async()=>{executed.push(name);if(fault==='operation-failed')throw Error('Synthetic required readiness failure');});
      }}};
      const load=async name=>{assert(modules[name]);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(source,{context});await module.link(load);await module.evaluate();
      const run=()=>module.namespace.runCanvasReadinessRecoveryTests({test:async(name,operation)=>{await operation();},metrics});
      if(fault)await assert.rejects(run);else{await run();assert.deepEqual(executed,fresh);assert.equal(metrics.length,1);}
      assert(executed.every(name=>fresh.includes(name)),'Retained successful callbacks must never execute');
      if(fault==='operation-failed')assert.deepEqual(executed,[fresh[0]]);
    }
    const childSource=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of ['canvas-readiness-recovery','canvas-readiness-recovery-other'])for(const fault of [null,'platform','uid','gid']){
      const calls=[],context=createContext({process:{platform:fault==='platform'?'darwin':'linux',getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
      const modules={'node:assert/strict':{default:assert},'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},'./runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}}};
      const load=async name=>{assert(modules[name]);calls.push(name);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(childSource,{context,importModuleDynamically:load});await module.link(load);
      if(!fault&&suite==='canvas-readiness-recovery'){await module.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);}
      else{await assert.rejects(module.evaluate());assert(!calls.includes('./runner.mjs'));if(fault)assert(!calls.includes('boundary'));}
    }
  `],{cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(child.status,0,child.stderr);
});

test('actual selected Worker shell stops before downstream work on every failure', t => {
  const f=fixture(t),bin=path.join(f.base,'bin'),trace=path.join(f.base,'trace');fs.mkdirSync(bin);
  for(const name of ['node','npx','npm'])fs.writeFileSync(path.join(bin,name),'#!/bin/sh\ncommand="${0##*/} $*"\nprintf "%s\\n" "$command" >> "$TRACE"\n[ "$command" != "$FAIL_COMMAND" ] || exit 37\n',{mode:0o700});
  const block=read('.github/workflows/static.yml').split('      - name: Run worker route tests\n')[1].split('      - name:')[0];
  const script=block.split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n');
  for(const [status,selected,canvas='false',pricing='false',appearance='false',areas='false',completion='false',audio='false',fit='false',transitions='false',voice='false'] of [['false','true'],['false','false'],['true','false'],['false','false','true'],['false','false','false','true'],['false','false','false','false','true'],['true','false','false','false','false','true'],['false','false','true','false','false','false','true'],['false','false','true','false','false','false','false','true'],['false','false','true','false','false','false','false','false','true'],['false','false','true','false','false','false','false','false','false','true'],['false','false','false','false','false','false','false','false','false','false','true']]) {
    const command=script.replaceAll('${{ needs.release-compatibility.outputs.canvas_voice }}',voice).replaceAll('${{ needs.release-compatibility.outputs.canvas_transitions }}',transitions).replaceAll('${{ needs.release-compatibility.outputs.canvas_audio_fit }}',fit).replaceAll('${{ needs.release-compatibility.outputs.canvas_audio }}',audio).replaceAll('${{ needs.release-compatibility.outputs.canvas_completion }}',completion).replaceAll('${{ needs.release-compatibility.outputs.appearance }}',appearance).replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}',pricing).replaceAll('${{ needs.release-compatibility.outputs.canvas_text }}',canvas).replaceAll('${{ needs.release-compatibility.outputs.model_status }}',status).replaceAll('${{ needs.release-compatibility.outputs.model_areas }}',areas).replaceAll("${{ needs.release-compatibility.outputs.member_assets }}",selected);
    const run=fail=>{fs.writeFileSync(trace,'');const result=spawnSync('/bin/sh',['-c',command],{cwd:f.base,env:{PATH:bin,TRACE:trace,FAIL_COMMAND:fail||''},encoding:'utf8'});return {status:result.status,commands:fs.readFileSync(trace,'utf8').trim().split('\n')};};
    const passed=run();assert.equal(passed.status,0);
    if(canvas!=='true'&&voice!=='true')assert.equal(passed.commands.length,areas==='true'?5:appearance==='true'?3:pricing==='true'?4:status==='true'||selected==='true'?3:1);
    if(appearance==='true'){assert.match(passed.commands[0],/test-q2-runtime-launcher/);assert.match(passed.commands[1],/tests\/appearance.spec.js --retries=0$/);assert.match(passed.commands[2],/--suite appearance$/);}
    else if(pricing==='true'){assert.match(passed.commands[0],/test-q2-runtime-launcher/);assert.match(passed.commands[1],/tests\/model-pricing.spec.js/);assert.match(passed.commands[2],/tests\/workers.spec.js/);assert.match(passed.commands[3],/--suite model-pricing$/);}
    else if(transitions==='true'){assert.equal(passed.commands.length,2);assert.match(passed.commands[0],/canvas-workspace-transitions.test/);assert.match(passed.commands[1],/--suite canvas-transitions$/);}
    else if(fit==='true'){assert.equal(passed.commands.length,2);assert.match(passed.commands[1],/--suite canvas-audio-fit$/);}
    else if(audio==='true'){assert.equal(passed.commands.length,3);assert.match(passed.commands[0],/test-q2-runtime-launcher/);assert.match(passed.commands[1],/Canvas audio/);assert.match(passed.commands[2],/--suite canvas-audio$/);}
    else if(completion==='true'){assert.equal(passed.commands.length,2);assert.match(passed.commands[0],/test-q2-runtime-launcher/);assert.match(passed.commands[1],/--suite canvas-completion$/);}
    else if(voice==='true'){
      const required=[/^npm run check:ai-cost-policy$/, /^npm run test:ai-cost-policy$/, /^npm run test:ai-cost-operations$/,
        /test-q2-runtime-launcher.*canvas-voice-browser-bridge/,
        /q2-canvas-voice-actions\.spec\.js.*q2-canvas-voice-film\.spec\.js.*q2-canvas-conversation-decisions\.spec\.js/,
        /tests\/workers\.spec\.js --grep Canvas\|canvas --retries=0$/, /--suite canvas-voice$/, /--suite canvas$/, /--suite canvas-reliability$/];
      const verify=commands=>{assert.equal(commands.length,required.length);required.forEach((pattern,index)=>assert.match(commands[index],pattern));};
      verify(passed.commands);
      for(const index of [3,4,6,7,8]){
        assert.throws(()=>verify(passed.commands.filter((_,i)=>i!==index)));
        assert.throws(()=>verify(passed.commands.map((value,i)=>i===index?'node unrelated-check.mjs':value)));
      }
      assert.throws(()=>verify(passed.commands.map(value=>value.replace('tests/q2-canvas-voice-film.spec.js ',''))));
    }
    else if(canvas==='true'){
      const required=[
        /^npm run check:ai-cost-policy$/, /^npm run test:ai-cost-policy$/, /^npm run test:ai-cost-operations$/,
        /^node --test tests\/website-assistant-knowledge.test.mjs$/,
        /^node --test tests\/q2-recovery-staging.test.mjs scripts\/test-q2-runtime-launcher.mjs$/,
        /q2-member-music.spec.js tests\/q2-gemini-omni.spec.js tests\/q2-seedance-25.spec.js tests\/model-pricing.spec.js/,
        /ElevenLabs/, /tests\/workers.spec.js/, /grok-chat-workers/, /fable-chat-workers/, /q2-lifecycle/,
        /--suite canvas$/, /--suite model-pricing$/, /--suite member-generation$/, /--suite q4-stream$/,
        /--suite appearance$/, /--suite model-status$/,
      ];
      const verify=commands=>{assert.equal(commands.length,required.length);required.forEach((pattern,index)=>assert.match(commands[index],pattern));};
      verify(passed.commands);
      assert.throws(()=>verify(passed.commands.map(command=>command.replace('tests/q2-seedance-25.spec.js ',''))));
      // Removing either newly required boundary, or preserving the count while
      // substituting a different suite, must fail independently of stop-on-error.
      for(const index of [3,5,12,15,16]) {
        assert.throws(()=>verify(passed.commands.filter((_,i)=>i!==index)));
        assert.throws(()=>verify(passed.commands.map((command,i)=>i===index?'node unrelated-check.mjs':command)));
      }
    }
    else if(status==='true'){assert.match(passed.commands[areas==='true'?4:2],/--suite model-status$/);if(areas==='true'){assert.match(passed.commands[0],/website-assistant-route/);assert.match(passed.commands[1],/Canvas\|AI generate: member/);assert.equal(passed.commands.length,5);}}
    else if(selected==='true')assert.match(passed.commands[2],/--suite member-generation$/);
    else assert.deepEqual(passed.commands,['npm run test:workers']);
    for(const [i,failed] of passed.commands.entries()) {const result=run(failed);assert.equal(result.status,37);assert.deepEqual(result.commands,passed.commands.slice(0,i+1));}
  }
});

test('Canvas export delivery pins actual native callers and rejects incomplete discovery',async()=>{
  const {runCanvasTests}=await import('../tests/helpers/q2-runtime/canvas.mjs');
  const {canvasExportDeliveryInventory,runCanvasExportDeliveryTests}=await import('../tests/helpers/q2-runtime/canvas-export-delivery.mjs');
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  const fresh=[
    'private_media_admin_read_no_inference_and_not_ready_switch_denied',
    'canvas_native_private_full_video_and_posters',
    'private_media_native_release_smoke_same_endpoints_both_backends',
    'private_media_native_immediate_fenced_dispatch_and_backend_assignment',
    'canvas_assembly_completed_delivery_retention',
    'canvas_smooth_persistence_preview_cache_policy_and_private_completion',
    'canvas_audio_imported_identity_independent_settings_and_snapshot_admission',
    'canvas_audio_real_imported_video_and_image_inputs_type_replacement',
    'canvas_workspace_transition_persistence_validation_snapshot_and_processor_fencing',
    'canvas_native_canvas_agent_preflight','canvas_native_canvas_agent_native_duration',
  ];
  assert.deepEqual(canvasExportDeliveryInventory,fresh);
  assert.equal(parseRuntimeArgs(['--suite','canvas-export-delivery'],{}).suite,'canvas-export-delivery');
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-export-delivery','--suite','canvas'],{}));
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-export-delivery-other'],{}));
  assert.deepEqual(selectedRuntimeSuites('canvas-export-delivery').map(([name])=>name),['canvas']);
  assert.equal(selectedRuntimeSuites('canvas-export-delivery')[0][1],runCanvasExportDeliveryTests);
  assert.equal(selectedRuntimeSuites('canvas')[0][1],runCanvasTests);
  assert(!runtimeSuites.some(([,run])=>run===runCanvasExportDeliveryTests),'Full acceptance must retain every ordinary Canvas callback');
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["canvas-export-delivery"\]/);
  const required='tests/helpers/private-media-control.mjs',plan=stageInputPlan();
  const checkStage=inputs=>assert(inputs.includes(required),'Readiness native helper must be staged');
  checkStage(plan);assert.throws(()=>checkStage(plan.filter(item=>item!==required)),/must be staged/);
  const discover=async run=>{
    const names=[],setup=[],headers=new Headers();headers.append('set-cookie','__Host-bitbi_session=synthetic; Secure');headers.append('set-cookie','__Host-bitbi_admin_mfa=synthetic; Secure');
    const f={migrations:['0108','0109','0110','0112'].map(path=>({path,statements:[]})),
      db:{prepare:discoveryConsentPrepare,batch:async()=>{setup.push('migration');}},sql:()=>({run:async()=>{setup.push('sql');}}),
      rows:async()=>[{sql:'synthetic pre-migration schema'}],scalar:async()=>1,
      control:async route=>{setup.push(route);return Response.json({cookie:'synthetic',code:'synthetic'});},
      mf:{dispatchFetch:async()=>Response.json({setup:{secret:'synthetic'}},{headers})},
      canvasProvider:{requests:[]},counters:{outboundDenied:0},metrics:[],test:async name=>{names.push(name);}};
    await run(f);return {names,setup,metrics:f.metrics};
  };
  const full=await discover(runCanvasTests),selected=await discover(runCanvasExportDeliveryTests);
  assert.equal(full.names.length,267);assert.deepEqual(selected.names,fresh);assert.deepEqual(selected.setup,full.setup);
  const metric=selected.metrics.find(item=>item.exportDelivery).exportDelivery;
  assert.deepEqual(metric.discovery,full.names);assert.deepEqual(metric.fresh,fresh);assert.equal(metric.discovery.length,267);
  assert.equal(createHash('sha256').update(JSON.stringify(metric.discovery)).digest('hex'),'9f41365aff215f22be923d5564703618ac5b828607df719071f55345e479d83f');
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
    import {readFileSync} from 'node:fs';import {SourceTextModule,SyntheticModule,createContext} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/canvas-export-delivery.mjs','utf8');
    const expected=${JSON.stringify(full.names)},fresh=${JSON.stringify(fresh)};
    for(const fault of [null,'retained-missing','retained-order','fresh-missing','fresh-duplicate','fresh-order','foreign','extra','operation-failed']){
      const names=[...expected],executed=[],metrics=[],context=createContext({});
      const at=names.indexOf(fresh[0]);
      if(fault==='retained-missing')names.splice(50,1);
      if(fault==='retained-order')[names[50],names[51]]=[names[51],names[50]];
      if(fault==='fresh-missing')names.splice(at,1);
      if(fault==='fresh-duplicate')names.splice(at,0,fresh[0]);
      if(fault==='fresh-order'){const next=names.indexOf(fresh[1]);[names[at],names[next]]=[names[next],names[at]];}
      if(fault==='foreign')names[at]='foreign-case';
      if(fault==='extra')names.push('extra-case');
      const modules={'node:assert/strict':{default:assert},'node:crypto':{createHash},'./canvas.mjs':{runCanvasTests:async f=>{
        for(const name of names)await f.test(name,async()=>{executed.push(name);if(fault==='operation-failed')throw Error('Synthetic required readiness failure');});
      }}};
      const load=async name=>{assert(modules[name]);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(source,{context});await module.link(load);await module.evaluate();
      const run=()=>module.namespace.runCanvasExportDeliveryTests({test:async(name,operation)=>{await operation();},metrics});
      if(fault)await assert.rejects(run);else{await run();assert.deepEqual(executed,fresh);assert.equal(metrics.length,1);}
      assert(executed.every(name=>fresh.includes(name)),'Retained successful callbacks must never execute');
      if(fault==='operation-failed')assert.deepEqual(executed,[fresh[0]]);
    }
    const childSource=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of ['canvas-export-delivery','canvas-export-delivery-other'])for(const fault of [null,'platform','uid','gid']){
      const calls=[],context=createContext({process:{platform:fault==='platform'?'darwin':'linux',getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
      const modules={'node:assert/strict':{default:assert},'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},'./runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}}};
      const load=async name=>{assert(modules[name]);calls.push(name);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(childSource,{context,importModuleDynamically:load});await module.link(load);
      if(!fault&&suite==='canvas-export-delivery'){await module.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);}
      else{await assert.rejects(module.evaluate());assert(!calls.includes('./runner.mjs'));if(fault)assert(!calls.includes('boundary'));}
    }
  `],{cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(child.status,0,child.stderr);
});

test('Canvas reliability runs additive native callers with the complete staged helper graph',async()=>{
  const {runCanvasReliabilityTests,canvasReliabilityInventory}=await import('../tests/helpers/q2-runtime/canvas-reliability.mjs');
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  assert.deepEqual(canvasReliabilityInventory,[
    'canvas_reliability_populated_notifications_migration','canvas_reliability_committed_project_lifecycle',
    'canvas_reliability_owned_notification_history','canvas_reliability_explanation_evidence',
    'canvas_reliability_explanation_quoted','canvas_reliability_explanation_budget-scope',
    'canvas_reliability_incident_fallback','canvas_reliability_incident_manual','canvas_reliability_incident_model','canvas_reliability_incident_fable',
    'canvas_reliability_incident_unknown','canvas_reliability_incident_resolved','canvas_reliability_incident_revoked','canvas_reliability_incident_isolation','canvas_reliability_incident_deleted',
    'canvas_reliability_plan_interpretation_recover','canvas_reliability_plan_interpretation_guards','canvas_reliability_plan_interpretation_crash','canvas_reliability_plan_interpretation_active','canvas_reliability_plan_interpretation_preflight',
    ...['resume','automatic','lost-ack','missing-storage','edited','adopt-current','unknown','cancelled','expired','foreign','completion-window','proof-recheck'].map(name=>`canvas_reliability_media_completion_${name}`),
    'canvas_reliability_local_planning_fresh','canvas_reliability_local_planning_resume','canvas_reliability_local_planning_transient','canvas_reliability_local_planning_bounded','canvas_reliability_local_planning_unknown','canvas_reliability_local_planning_guards','canvas_reliability_local_planning_diagnostics','canvas_reliability_local_planning_stored',
    'canvas_reliability_plan_correction_review_recover','canvas_reliability_plan_correction_review_guards','canvas_reliability_plan_correction_review_race','canvas_reliability_plan_correction_review_format',
    ...['api','parallel','dispatch','cumulative','context','resume','accepted-resume'].map(name=>`canvas_reliability_media_policy_${name}`),
    ...['parallel','historical','unknown','text','resume-outer','resume-model'].map(name=>`canvas_reliability_media_action_policy_${name}`),
  ]);
  assert.equal(parseRuntimeArgs(['--suite','canvas-reliability'],{}).suite,'canvas-reliability');
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-reliability','--suite','canvas'],{}));
  assert.throws(()=>parseRuntimeArgs(['--suite','canvas-reliability-other'],{}));
  assert.equal(selectedRuntimeSuites('canvas-reliability')[0][1],runCanvasReliabilityTests);
  assert.equal(runtimeSuites.find(([name])=>name==='canvas-reliability')[1],runCanvasReliabilityTests,'Full also discovers the new native callers');
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["canvas-reliability"\]/);
  const required=['tests/helpers/canvas-project-lifecycle-control.mjs','tests/helpers/canvas-notifications-control.mjs','tests/helpers/canvas-agent-explanation-control.mjs',
    'tests/helpers/canvas-incident-control.mjs','tests/helpers/canvas-agent-plan-interpretation-control.mjs','tests/helpers/canvas-agent-plan-correction-review-control.mjs','tests/helpers/canvas-agent-media-policy-control.mjs','tests/helpers/canvas-agent-media-action-policy-control.mjs'];
  const validate=plan=>{for(const file of required)assert(plan.includes(file),'Missing reliability helper in staged runtime');};
  validate(stageInputPlan());for(const missing of required)assert.throws(()=>validate(stageInputPlan().filter(file=>file!==missing)),/Missing reliability helper/);
  // Calibrate the real entrypoint: all required callbacks and the populated forward
  // migration are discovered without executing providers or nested assertions.
  const names=[],calls=[],snapshot={rows:[{input_json:'{}'}]};
  await runCanvasReliabilityTests({
    migrations:[{path:'0112_synthetic.sql',statements:['before']},{path:'0113_synthetic.sql',statements:['after']}],
    db:{prepare:sql=>sql,batch:async statements=>calls.push(statements[0])},
    control:async path=>{assert.equal(path,'/canvas-notifications-migration-seed');calls.push(path);return Response.json(snapshot);},
    test:async name=>names.push(name),rows:async()=>[],
  });
  assert.deepEqual(names,canvasReliabilityInventory);
  assert.deepEqual(calls,['before','/canvas-notifications-migration-seed','after']);
  await assert.rejects(()=>runCanvasReliabilityTests({migrations:[],rows:async()=>[]}),/populated lifecycle migration/);
});

test('Canvas notification migration continuation retains only independent completed suites',async()=>{
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  const alias='canvas-notification-migration',selected=selectedRuntimeSuites(alias);
  assert.equal(runtimeSuites.length,17);assert.deepEqual(selectedRuntimeSuites(),runtimeSuites);
  assert.deepEqual(selected,runtimeSuites.filter(([name])=>!['references','q4-memory'].includes(name)));
  assert.equal(selected.length,15);assert(selected.every(row=>runtimeSuites.includes(row)),'Original callbacks/options/setup must be retained');
  assert.equal(parseRuntimeArgs(['--suite',alias],{}).suite,alias);
  assert.throws(()=>parseRuntimeArgs(['--suite',alias,'--suite','canvas'],{}));
  for(const invalid of [alias+'-other','references,q4-memory']){
    assert.throws(()=>parseRuntimeArgs(['--suite',invalid],{}));assert.throws(()=>selectedRuntimeSuites(invalid));
  }
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["canvas-notification-migration"\]/);
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createContext,SourceTextModule,SyntheticModule} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of ['canvas-notification-migration','canvas-notification-migration-other'])for(const fault of [null,'platform','uid','gid']){
      const calls=[],context=createContext({process:{platform:fault==='platform'?'darwin':'linux',getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
      const modules={'node:assert/strict':{default:assert},'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},'./runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}}};
      const load=async name=>{assert(modules[name]);calls.push(name);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(source,{context,importModuleDynamically:load});await module.link(load);
      if(!fault&&suite==='canvas-notification-migration'){await module.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);}
      else{await assert.rejects(module.evaluate());assert(!calls.includes('./runner.mjs'));if(fault)assert(!calls.includes('boundary'));}
    }
  `],{cwd:root,encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);
});

test('Canvas notification controls continuation pins original discovery and refreshes only actual consumers',async()=>{
  const {runCanvasTests}=await import('../tests/helpers/q2-runtime/canvas.mjs');
  const {canvasNotificationControlInventory,canvasNotificationControlDiscoveryCount,canvasNotificationControlDiscoveryHash,runCanvasNotificationControlTests}=await import('../tests/helpers/q2-runtime/canvas-policy-tail.mjs');
  const {canvasReliabilityInventory,runCanvasReliabilityTests}=await import('../tests/helpers/q2-runtime/canvas-reliability.mjs');
  const {selectedRuntimeSuites,runtimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
  const alias='canvas-notification-controls',fresh=[
    ...['bootstrap','duration','explicit','button','isolation','allowance'].map(name=>'canvas_conversation_decision_'+name),
    ...['immediate','delegation','stale-project','stale-brief','stale-price','consent-isolation','concurrent-approval'].map(name=>'canvas_natural_chat_native_'+name),
  ];
  // This closed continuation accepted thirteen refreshed Canvas callers plus
  // the original six reliability callers. Later additive native cases belong
  // to current acceptance; they must not rewrite the historical boundary.
  const historicalSource=spawnSync('git',['show','65a10a52d059b9f0a62c38569268c2f0f98bf94b:tests/helpers/q2-runtime/canvas-reliability.mjs'],{cwd:root});
  assert.equal(historicalSource.status,0,'Pinned notification reliability caller is unavailable');
  const loadHistorical=async bytes=>{
    assert.equal(createHash('sha256').update(bytes).digest('hex'),'f14d1ac7ffb7b450c5e92a9c0e7670f06eddc3bf469eb25c671b9130175d06e2','Historical reliability callback body changed');
    return import('data:text/javascript;base64,'+bytes.toString('base64'));
  };
  const historical=await loadHistorical(historicalSource.stdout);
  await assert.rejects(()=>loadHistorical(Buffer.from('Unreviewed reliability caller')),/Historical reliability callback body changed/);
  const discoverReliability=async run=>{
    const names=[];
    await run({migrations:[{path:'0113_synthetic.sql',statements:[]}],db:{batch:async()=>{}},
      control:async route=>{assert.equal(route,'/canvas-notifications-migration-seed');return Response.json({rows:[]});},
      test:async name=>names.push(name),rows:async()=>[]});
    return names;
  };
  const historicalNames=await discoverReliability(historical.runCanvasReliabilityTests);
  const validateHistorical=names=>assert.deepEqual(names,[
    'canvas_reliability_populated_notifications_migration','canvas_reliability_committed_project_lifecycle',
    'canvas_reliability_owned_notification_history','canvas_reliability_explanation_evidence',
    'canvas_reliability_explanation_quoted','canvas_reliability_explanation_budget-scope',
  ],'Historical reliability callback membership or order changed');
  validateHistorical(historicalNames);assert.deepEqual(historical.canvasReliabilityInventory,historicalNames);
  for(const missing of historicalNames)assert.throws(()=>validateHistorical(historicalNames.filter(name=>name!==missing)),/Historical reliability callback membership/);
  assert.throws(()=>validateHistorical([...historicalNames,historicalNames[0]]),/Historical reliability callback membership/);
  assert.deepEqual(canvasNotificationControlInventory,fresh);assert.equal(fresh.length+historicalNames.length,19);
  const currentNames=await discoverReliability(runCanvasReliabilityTests);
  assert.deepEqual(currentNames,canvasReliabilityInventory,'Current native acceptance must discover every additive reliability case');
  assert.deepEqual(currentNames.filter(name=>historicalNames.includes(name)),historicalNames);
  assert.equal(parseRuntimeArgs(['--suite',alias],{}).suite,alias);
  assert.throws(()=>parseRuntimeArgs(['--suite',alias,'--suite','canvas'],{}));
  for(const value of [alias+'-other','canvas,canvas-reliability']){
    assert.throws(()=>parseRuntimeArgs(['--suite',value],{}));assert.throws(()=>selectedRuntimeSuites(value));
  }
  const selected=selectedRuntimeSuites(alias);
  assert.deepEqual(selected.map(([name])=>name),['canvas','canvas-reliability']);
  assert.equal(selected[0][1],runCanvasNotificationControlTests);
  assert.equal(selected[1],runtimeSuites.find(([name])=>name==='canvas-reliability'));
  assert.equal(selected[1][1],runCanvasReliabilityTests);assert.equal(selectedRuntimeSuites('canvas')[0][1],runCanvasTests);
  assert.equal(runtimeSuites.length,17);assert.deepEqual(selectedRuntimeSuites(),runtimeSuites);
  assert(!runtimeSuites.some(([,run])=>run===runCanvasNotificationControlTests),'Full retains every original Canvas callback');
  assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["canvas-notification-controls"\]/);
  const required=['tests/helpers/q2-runtime','tests/helpers/canvas-notifications-control.mjs','tests/helpers/canvas-conversation-decisions-control.mjs','tests/helpers/canvas-agent-natural-control.mjs'],plan=stageInputPlan();
  const checkStage=inputs=>assert(required.every(file=>inputs.includes(file)),'Notification native callers must all be staged');
  checkStage(plan);for(const file of required)assert.throws(()=>checkStage(plan.filter(input=>input!==file)),/must all be staged/);
  const discover=async run=>{
    const names=[],setup=[],headers=new Headers();headers.append('set-cookie','__Host-bitbi_session=synthetic; Secure');headers.append('set-cookie','__Host-bitbi_admin_mfa=synthetic; Secure');
    const f={migrations:['0108','0109','0110','0112'].map(path=>({path,statements:[]})),
      db:{prepare:discoveryConsentPrepare,batch:async()=>{setup.push('migration');}},sql:()=>({run:async()=>{setup.push('sql');}}),
      rows:async()=>[{sql:'synthetic pre-migration schema'}],scalar:async()=>1,
      control:async route=>{setup.push(route);return Response.json({cookie:'synthetic',code:'synthetic'});},
      mf:{dispatchFetch:async()=>Response.json({setup:{secret:'synthetic'}},{headers})},
      canvasProvider:{requests:[]},counters:{outboundDenied:0},metrics:[],test:async name=>{names.push(name);}};
    await run(f);return {names,setup,metrics:f.metrics};
  };
  const full=await discover(runCanvasTests),scoped=await discover(runCanvasNotificationControlTests);
  assert.equal(full.names.length,canvasNotificationControlDiscoveryCount);assert.equal(full.names.length,267);
  assert.equal(createHash('sha256').update(JSON.stringify(full.names)).digest('hex'),canvasNotificationControlDiscoveryHash);
  assert.deepEqual(scoped.names,fresh);assert.deepEqual(scoped.setup,full.setup,'Scoped discovery keeps all original outside-callback setup');
  const metric=scoped.metrics.find(value=>value.notificationControls)?.notificationControls;
  assert.deepEqual(metric.discovery,full.names);assert.deepEqual(metric.fresh,fresh);assert.equal(metric.retained.length,254);
  assert.deepEqual(metric.retained,full.names.filter(name=>!fresh.includes(name)));
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
    import {readFileSync} from 'node:fs';import {SourceTextModule,SyntheticModule,createContext} from 'node:vm';
    const source=readFileSync('tests/helpers/q2-runtime/canvas-policy-tail.mjs','utf8');
    const expected=${JSON.stringify(full.names)},fresh=${JSON.stringify(fresh)};
    for(const fault of [null,'retained-missing','retained-order','fresh-missing','fresh-duplicate','fresh-order','foreign','extra','operation-failed']){
      const names=[...expected],executed=[],metrics=[],context=createContext({});
      const at=names.indexOf(fresh[0]);
      if(fault==='retained-missing')names.splice(0,1);
      if(fault==='retained-order')[names[0],names[1]]=[names[1],names[0]];
      if(fault==='fresh-missing')names.splice(at,1);
      if(fault==='fresh-duplicate')names.splice(at,0,fresh[0]);
      if(fault==='fresh-order')[names[at],names[at+1]]=[names[at+1],names[at]];
      if(fault==='foreign')names[at]='foreign-case';
      if(fault==='extra')names.push('extra-case');
      const modules={'node:assert/strict':{default:assert},'node:crypto':{createHash},'./canvas.mjs':{runCanvasTests:async f=>{
        for(const name of names)await f.test(name,async()=>{executed.push(name);if(fault==='operation-failed')throw Error('Synthetic required notification failure');});
      }}};
      const load=async name=>{assert(modules[name]);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(source,{context,importModuleDynamically:load});await module.link(load);await module.evaluate();
      const run=()=>module.namespace.runCanvasNotificationControlTests({test:async(name,operation)=>{await operation();},metrics});
      if(fault)await assert.rejects(run);else{await run();assert.deepEqual(executed,fresh);assert.equal(metrics.length,1);}
      assert(executed.every(name=>fresh.includes(name)),'Retained callbacks must never execute or be reported as fresh');
      if(fault==='operation-failed')assert.deepEqual(executed,[fresh[0]]);
    }
    const childSource=readFileSync('tests/helpers/q2-runtime/linux-runtime-child.mjs','utf8');
    for(const suite of ['canvas-notification-controls','canvas-notification-controls-other'])for(const fault of [null,'platform','uid','gid']){
      const calls=[],context=createContext({process:{platform:fault==='platform'?'darwin':'linux',getuid:()=>fault==='uid'?0:65534,getgid:()=>fault==='gid'?0:65534}});
      const modules={'node:assert/strict':{default:assert},'node:fs':{readFileSync:file=>{assert.equal(file,'/runtime/boundary.json');calls.push('boundary');return JSON.stringify({suite});}},'./runner.mjs':{runQ2Runtime:async(args,selected)=>{assert.deepEqual(Array.from(args),['--artifacts','/artifacts']);assert.equal(selected,suite);calls.push('run');}}};
      const load=async name=>{assert(modules[name]);calls.push(name);const m=new SyntheticModule(Object.keys(modules[name]),function(){for(const [key,value]of Object.entries(modules[name]))this.setExport(key,value);},{context});await m.link(()=>{});await m.evaluate();return m;};
      const module=new SourceTextModule(childSource,{context,importModuleDynamically:load});await module.link(load);
      if(!fault&&suite==='canvas-notification-controls'){await module.evaluate();assert.deepEqual(calls,['node:assert/strict','node:fs','boundary','./runner.mjs','run']);}
      else{await assert.rejects(module.evaluate());assert(!calls.includes('./runner.mjs'));if(fault)assert(!calls.includes('boundary'));}
    }
  `],{cwd:root,encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);
});

test('Canvas Voice native entry stages real canonical/settings cases and rejects unknown suites',async()=>{
 const {runtimeSuites,selectedRuntimeSuites}=await import('../tests/helpers/q2-runtime/runner.mjs');
 const {runCanvasVoiceTests,canvasVoiceInventory}=await import('../tests/helpers/q2-runtime/canvas-voice.mjs');
 assert.deepEqual(parseRuntimeArgs(['--suite','canvas-voice'],{}),{preflight:false,artifacts:null,suite:'canvas-voice'});
 assert.equal(selectedRuntimeSuites('canvas-voice')[0][1],runCanvasVoiceTests);
 assert.equal(runtimeSuites.filter(([name])=>name==='canvas-voice').length,1);
 assert.equal(canvasVoiceInventory.length,88);assert.equal(new Set(canvasVoiceInventory).size,88);
 for(const name of ['start','interrupted','stale','ambiguous','replay','action','foreign','malformed','text-handoff','lost-ack','intervening','decline','action-lost-ack','terminal-save','terminal-cancel','terminal-clear','revoked'])
  assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_action_'+name).length,1);
 assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_accounting_continuity').length,1);
 assert.equal(canvasVoiceInventory.filter(name=>name==='canvas_voice_owner_handshake_rejected').length,1);
 for(const name of ['startup_order','startup_audio','startup_tool','startup_error_envelope','startup_ping','startup_partial_ack','startup_wrapped_tools','startup_wrapped_extra'])assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_owner_'+name).length,1);
 for(const name of ['transcript_commit_after','transcript_commit_before','transcript_abandoned','transcript_final_conflict'])assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_owner_'+name).length,1);
 for(const name of ['latency_pcm','latency_opus','latency_legacy','latency_stop'])assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_owner_'+name).length,1);
 for(const name of ['revision_direct','revision_stale','revision_forged','revision_external'])assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_owner_'+name).length,1);
 for(const name of ['source_commit_after','source_commit_before','source_superseded','source_missing','source_idle'])assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_owner_'+name).length,1);
 for(const name of ['context_projection','context_format_preserve','context_negative'])assert.equal(canvasVoiceInventory.filter(value=>value==='canvas_voice_owner_'+name).length,1);
 const plan=stageInputPlan();
 for(const file of ['tests/helpers/canvas-voice-conversation-control.mjs','tests/helpers/canvas-voice-settings-control.mjs',
  'tests/helpers/canvas-voice-accounting-control.mjs','tests/helpers/canvas-voice-allowance-control.mjs','tests/helpers/canvas-voice-owner-control.mjs','tests/helpers/canvas-voice-actions-control.mjs','tests/helpers/canvas-voice-continuity-control.mjs',
  'tests/helpers/q2-runtime'])assert(plan.includes(file),file+' is staged');
 assert.match(read('tests/helpers/q2-runtime/linux-bootstrap.py'),/\+ \["canvas-voice"\]/);
 assert.match(read('tests/helpers/q2-runtime/linux-runtime-child.mjs'),/'canvas-voice'/);
 assert.match(read('tests/helpers/q2-runtime/control.mjs'),/canvasVoiceConversationCase\(env,body.name\)/);
 assert.match(read('tests/helpers/q2-runtime/control.mjs'),/canvasVoiceSettingsCase\(env,body.name\)/);
 assert.throws(()=>parseRuntimeArgs(['--suite','canvas-voice-untrusted'],{}));
 assert.throws(()=>selectedRuntimeSuites('canvas-voice-untrusted'));
 // Exercise the actual scheduler registration, not only its exported inventory.
 // Callbacks are deliberately not executed here; real workerd acceptance is a
 // separate required caller and must never be inferred from this discovery.
 const registered=[];
 await runCanvasVoiceTests({migrations:[],canvasProvider:{requests:[]},test:async name=>registered.push(name)});
 assert.deepEqual([...registered].sort(),[...canvasVoiceInventory].sort());
 await assert.rejects(()=>runCanvasVoiceTests({migrations:[],canvasProvider:{requests:[]},test:async name=>{
  if(name==='canvas_voice_action_revoked')throw new Error('Required native revoked-authority callback failed');
 }}),/Required native revoked-authority callback failed/);
});
