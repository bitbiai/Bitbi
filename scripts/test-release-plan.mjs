import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from "node:assert/strict";
import path from "node:path";
import os from 'node:os';
import { fileURLToPath } from "node:url";
import { loadReleaseCompatibilityContext } from "./lib/release-compat.mjs";
import {
  createReleasePlan,
  createReleasePlanFromRepo,
  runReleaseApply,
  runReleasePreflight,
} from "./lib/release-plan.mjs";
import { isUndiciToolingPatch, isSharpToolingPatch, toolingOnlyWorkerPackages, workerToolingPatchEvidence } from './lib/worker-tooling-impact.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

{
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bitbi-cursor-planner-'));
  const file = '.cursor/environment.json';
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  const commit = message => {git(['add', '.']); git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', message]); return git(['rev-parse', 'HEAD']);};
  const reviewed = JSON.stringify({name: 'bitbi', install: 'if [ -f .nvmrc ]; then . "$HOME/.nvm/nvm.sh" && nvm install; fi && npm ci'});
  const write = value => {fs.mkdirSync(path.join(root, '.cursor'), {recursive: true}); fs.writeFileSync(path.join(root, file), value);};
  try {
    git(['init', '-q']); fs.writeFileSync(path.join(root, '.nvmrc'), '24\n'); const base = commit('base');
    write(reviewed); const head = commit('reviewed setup');
    const context = {...createContext(), repoRoot: root};
    const source = {mode: 'git-diff', base, head};
    const plan = createReleasePlan(context, {changedFiles: [file], source});
    assert.deepEqual(plan.deploySteps, [], 'Dependency setup creates no deploy or migration');
    assert.deepEqual(plan.impacts.validationOnlyFiles, [file]);
    assert.deepEqual(plan.impacts.uncategorizedFiles, []);
    assert(!plan.recommendedChecks.includes('npm run test:workers'), 'Planner uses the same proved source as protected test selection');
    const mixed = createReleasePlan(context, {changedFiles: [file, 'workers/auth/src/lib/consumer-contracts.js', 'legal/terms.html'], source});
    assert.deepEqual(mixed.workerDeploys.map(step => step.worker), ['auth']);
    assert.equal(mixed.deploySteps.at(-1).type, 'static'); assert.deepEqual(mixed.schemaApplies, []);
    assert(mixed.recommendedChecks.includes('npm run test:workers'));
    assert.deepEqual(createReleasePlan(context, {changedFiles: [file, '.cursor/unknown.json'], source}).impacts.uncategorizedFiles, ['.cursor/unknown.json']);
    write(reviewed.replace('npm ci', 'npm ci && npm run deploy')); const bad = commit('unreviewed command');
    const rejected = createReleasePlan(context, {changedFiles: [file], source: {...source, head: bad}});
    assert.deepEqual(rejected.impacts.uncategorizedFiles, [file]);
    assert(rejected.recommendedChecks.includes('npm run test:workers'), 'Unknown configuration retains broad test admission');
    assert.deepEqual(createReleasePlan(createContext(), {changedFiles: [file], source}).impacts.uncategorizedFiles, [file], 'Absent source evidence cannot classify the deployment');
  } finally {fs.rmSync(root, {recursive: true, force: true});}
}

{
 const migration='0117_consumer_contracts.sql';
 const {assertSupportedBackendMigrations}=await import('./lib/backend-publication.mjs');
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 assertSupportedBackendMigrations([migration]);
 const plan=createReleasePlanFromRepo(repoRoot,{files:[`workers/auth/migrations/${migration}`,'js/shared/consumer-contract.mjs','workers/auth/src/lib/stripe-billing.js','legal/withdrawal.html','de/legal/widerruf.html']});
 assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['auth']);
 assert.equal(plan.schemaApplies[0].latestMigration,JSON.parse(fs.readFileSync(path.join(repoRoot,'config/release-compat.json'),'utf8')).release.schemaCheckpoints.auth.latest);
 assert.equal(plan.deploySteps[0].type,'schema-checkpoint');assert.equal(plan.deploySteps.at(-1).type,'static');
 assert(backendContinuationSupported(plan));assert.deepEqual(Object.keys(plan.impacts.services),[]);
 assert.throws(()=>assertSupportedBackendMigrations(['0117_unreviewed.sql']));
}

function createContext() {
  const context = loadReleaseCompatibilityContext(repoRoot);
  context.repoRoot = repoRoot;
  return context;
}

{
 const migration='0115_canvas_notification_inbox_removal.sql';
 const {assertSupportedBackendMigrations}=await import('./lib/backend-publication.mjs');
 assertSupportedBackendMigrations([migration]);
 const plan=createReleasePlanFromRepo(repoRoot,{files:[`workers/auth/migrations/${migration}`,'workers/shared/canvas-agent/skills/project-explanations.mjs','js/shared/canvas-notification-contract.mjs','canvas/index.html','de/canvas/index.html']});
 assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['ai','auth']);
 assert.equal(plan.schemaApplies[0].latestMigration,JSON.parse(fs.readFileSync('config/release-compat.json')).release.schemaCheckpoints.auth.latest);
 assert.equal(plan.deploySteps[0].type,'schema-checkpoint');assert.equal(plan.deploySteps.at(-1).type,'static');
 assert.throws(()=>assertSupportedBackendMigrations(['9999_unknown.sql']),/Unexpected pending migrations/);
}

{
 const migration='0116_canvas_agent_media_policy.sql';
 const {assertSupportedBackendMigrations}=await import('./lib/backend-publication.mjs');
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 assertSupportedBackendMigrations([migration]);
 const plan=createReleasePlanFromRepo(repoRoot,{files:[`workers/auth/migrations/${migration}`,'js/shared/canvas-agent-media-policy.mjs','canvas/index.html','de/canvas/index.html']});
 assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['auth']);
 assert.equal(plan.schemaApplies[0].latestMigration,JSON.parse(fs.readFileSync('config/release-compat.json')).release.schemaCheckpoints.auth.latest);
 assert.equal(plan.deploySteps[0].type,'schema-checkpoint');assert.equal(plan.deploySteps.at(-1).type,'static');
 assert(backendContinuationSupported(plan));
 assert.deepEqual(Object.keys(plan.impacts.services),[],'Model policy does not deploy a media processor');
}

{
  const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
  const {assertSupportedBackendMigrations}=await import('./lib/backend-publication.mjs');
  const migration='0099_seedance_25_custom_tariffs.sql';
  const files=['js/shared/seedance-25-contract.mjs','js/shared/seedance-25-pricing.mjs',
    'workers/auth/src/lib/seedance-25-output.js','workers/ai/src/lib/invoke-ai-video.js',
    `workers/auth/migrations/${migration}`,'config/release-compat.json','js/pages/admin/video-input-controls.js'];
  const plan=createReleasePlanFromRepo(repoRoot,{files});
  assert(backendContinuationSupported(plan));assertSupportedBackendMigrations([migration]);
  assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['ai','auth']);
  assert.equal(plan.schemaApplies[0].latestMigration,JSON.parse(fs.readFileSync('config/release-compat.json')).release.schemaCheckpoints.auth.latest);
  assert.equal(plan.deploySteps[0].type,'schema-checkpoint');assert.equal(plan.deploySteps.at(-1).type,'static');
  for(const file of ['workers/contact/src/unreviewed.js','workers/ai/src/routes/unreviewed.js'])assert(!backendContinuationSupported(createReleasePlanFromRepo(repoRoot,{files:[...files,file]})));
  console.log('Seedance: reviewed custom tariff migration, AI then Auth then frontend; unchanged media/contact excluded.');
}

for (const file of ['config/website-assistant.json', 'workers/shared/website-assistant-content.mjs',
  'workers/shared/website-assistant-knowledge.mjs', 'workers/shared/website-assistant-version.mjs',
  'workers/shared/website-assistant-contract-version.mjs', 'js/shared/website-assistant-context.mjs']) {
  const plan = createReleasePlan(createContext(), { changedFiles: [file] });
  assert.deepEqual(plan.workerDeploys.map(step => step.worker), ['auth'], `${file}: existing Auth continuation owns assistant knowledge and admission`);
  assert.deepEqual(plan.schemaApplies, []);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
}
for (const file of ['js/shared/website-assistant.js', 'css/components/website-assistant.css']) {
  assert.deepEqual(createReleasePlan(createContext(), { changedFiles: [file] }).workerDeploys, [], 'Assistant UI-only edits retain proportionate frontend deployment');
}

// The existing local preflight executes the cheap discovery dependency first,
// including helper-only edits, and stops on its failure. No budget-hook change.
for (const file of ['tests/canvas.spec.js', 'tests/helpers/canvas-music-preview.cjs',
  'playwright.config.js', 'package.json', 'package-lock.json', '.github/workflows/static.yml',
  'scripts/lib/homepage-test-selection.mjs', 'scripts/test-homepage-selection.mjs',
  'scripts/check-homepage-selection.mjs', 'scripts/lib/ci-test-selection.mjs',
  'scripts/test-ci-test-selection.mjs', 'scripts/lib/release-plan.mjs', 'scripts/test-release-plan.mjs']) {
  const executed = [];
  const result = runReleasePreflight(repoRoot, {files: [file]}, {runCommand(command) {
    executed.push(command);
    return {ok: false, status: 1};
  }});
  assert.deepEqual(executed, [['npm', 'run', 'test:homepage-selection']], file);
  assert.equal(result.ok, false);
  assert.match(result.issues[0], /Preflight command failed: npm run test:homepage-selection/);
}
for (const file of ['docs/example.md', 'css/pages/canvas.css', 'workers/contact/src/index.js']) {
  const plan = createReleasePlanFromRepo(repoRoot, {files: [file]});
  assert(!plan.recommendedChecks.includes('npm run test:homepage-selection'), file);
}

// Local preflight and CI use the same impact selection, including test/setup-only
// changes. A missing prerequisite stops this actual preflight caller immediately.
for (const file of ['scripts/setup-media-tools.sh', 'scripts/check-media-tools.mjs',
  'scripts/test-q2-runtime.mjs', 'tests/workers.spec.js', 'workers/auth/package-lock.json']) {
  const executed = [];
  const result = runReleasePreflight(repoRoot, {files: [file]}, {runCommand(command) {
    executed.push(command.join(' '));
    return {ok: command.join(' ') !== 'node scripts/check-media-tools.mjs', status: 1};
  }});
  assert.equal(result.ok, false, file);
  assert.equal(executed.at(-1), 'node scripts/check-media-tools.mjs', file);
  assert(result.plan.recommendedChecks.includes('npm run test:workers'), file);
  assert(!executed.includes('npm run test:workers'), file);
}
for (const file of ['docs/example.md', 'css/pages/generate-lab.css']) {
  const plan = createReleasePlanFromRepo(repoRoot, {files: [file]});
  assert(!plan.recommendedChecks.includes('node scripts/check-media-tools.mjs'), file);
  assert(!plan.recommendedChecks.includes('npm run test:workers'), file);
}

// A shared native fixture or migration must execute the entire small launcher
// guard before costly suites; a failed guard cannot be skipped by preflight.
for (const file of ['tests/helpers/q2-runtime/canvas.mjs', 'tests/helpers/q2-runtime/environment.mjs',
  'scripts/test-q2-runtime-launcher.mjs', 'tests/q2-recovery-staging.test.mjs',
  'workers/auth/migrations/0099_seedance_25_custom_tariffs.sql']) {
  const guard = 'node --test tests/q2-recovery-staging.test.mjs scripts/test-q2-runtime-launcher.mjs';
  const executed = [];
  const result = runReleasePreflight(repoRoot, {files: [file]}, {runCommand(command) {
    const text = command.join(' '); executed.push(text);
    return {ok: text !== guard, status: text === guard ? 1 : 0};
  }});
  assert.equal(result.ok, false, file);
  assert.equal(executed.at(-1), guard, file);
  assert(!executed.includes('npm run test:workers'), file);
}
for (const file of ['docs/example.md', 'css/pages/generate-lab.css', 'workers/contact/src/index.js']) {
  assert(!createReleasePlanFromRepo(repoRoot, {files: [file]}).recommendedChecks.some(check => check.includes('test-q2-runtime-launcher.mjs')), file);
}

for(const file of ['js/shared/member-model-exposure.mjs','workers/shared/website-assistant-version.mjs']) {
  const executed=[];
  const result=runReleasePreflight(repoRoot,{files:[file]},{runCommand(command){const text=command.join(' ');executed.push(text);return {ok:text!=='node scripts/check-website-assistant-knowledge.mjs',status:1};}});
  assert.equal(result.ok,false);assert.equal(executed.at(-1),'node scripts/check-website-assistant-knowledge.mjs');
  assert(!executed.includes('npm run test:workers'),'Stale corpus stops before product suites');
}
{
  // Real Git blobs across the full release range, not latest-push filenames or
  // dirty files, establish the one reviewed tool-only dependency exception.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bitbi-worker-tooling-'));
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  const write = (file, value) => {fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true}); fs.writeFileSync(path.join(root, file), typeof value === 'string' ? value : JSON.stringify(value));};
  const version = number => ({manifest: {devDependencies: {wrangler: '4.129.0'}, overrides: {undici: number}},
    lock: {lockfileVersion: 3, packages: {'': {devDependencies: {wrangler: '4.129.0'}},
      'node_modules/undici': {version: number, dev: true, resolved: `https://registry.npmjs.org/undici/-/undici-${number}.tgz`, integrity: 'sha512-YWJjZA=='},
      'node_modules/miniflare': {version: '5.20260903.0-alpha.0', dev: true, dependencies: {undici: '7.29.0'}},
      'node_modules/wrangler': {version: '4.129.0', dev: true, dependencies: {miniflare: '5.20260903.0-alpha.0'}}}}});
  const before = version('7.29.1'), after = version('7.30.1');
  const files = ['workers/auth/package.json', 'workers/auth/package-lock.json'];
  const allFiles = ['auth', 'ai', 'contact'].flatMap(worker => [`workers/${worker}/package.json`, `workers/${worker}/package-lock.json`]);
  const writePair = (value, worker = 'auth') => {write(`workers/${worker}/package.json`, value.manifest); write(`workers/${worker}/package-lock.json`, value.lock);};
  const commit = message => {git(['add', '.']);git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', message]);return git(['rev-parse', 'HEAD']);};
  try {
    git(['init', '-q']);
    write('package-lock.json', {packages: {'': {}, 'node_modules/runtime': {version: '1.0.0'}}});
    write('workers/shared/tooling-fixture.mjs', "export {runtime} from '../../js/shared/tooling-runtime.mjs';\n");
    write('js/shared/tooling-runtime.mjs', 'export const runtime = 1;\n');
    for (const worker of ['auth', 'ai', 'contact']) {
      write(`workers/${worker}/src/index.js`, "export {runtime} from '../../shared/tooling-fixture.mjs';\n");
      write(`workers/${worker}/wrangler.jsonc`, '// Existing direct source build\n{"main":"src/index.js"}\n');
      writePair(before, worker);
    }
    const base = commit('base');
    for (const worker of ['auth', 'ai', 'contact']) writePair(after, worker);
    const toolingHead=commit('reviewed security leaf');
    write('docs/fixture.md', 'Later validation-only input\n');
    write('js/pages/canvas/music-preview.js', 'export const fixture = true;\n');
    write('js/shared/frontend-only-fixture.mjs', 'export const presentation = true;\n');
    write('services/homepage-ffmpeg-processor/canvas-full-video.mjs', 'export const diagnostic = true;\n');
    const head = commit('later product and validation inputs');
    const source = {mode: 'git-diff', base, head};
    assert.deepEqual(toolingOnlyWorkerPackages(root, source, files), files);
    const context = {...createContext(), repoRoot: root};
    const plan = createReleasePlan(context, {changedFiles: files, source});
    assert.deepEqual(plan.workerDeploys, []);
    assert.deepEqual(plan.impacts.validationOnlyFiles, [...files].sort());
    assert(plan.recommendedChecks.includes('npm run test:workers'));
    const {backendContinuationSupported} = await import('./lib/backend-continuation.mjs');
    const {evaluateStaticDeploySafety} = await import('./lib/release-plan.mjs');
    // This is the combined billing release boundary: only Auth's runtime
    // changes; the reviewed 7.29.1 -> 7.30.1 development leaf is shared by all
    // three Worker tools but must not acquire AI/Contact deployments.
    git(['checkout','-q',toolingHead]);
    write('workers/auth/src/lib/consumer-contracts.js','export const confirmation = true;\n');
    write('workers/auth/src/index.js',"export {confirmation} from './lib/consumer-contracts.js';\n");
    write('legal/terms.html','<main>Reviewed billing fixture</main>\n');
    const billingHead=commit('billing runtime with security leaf');
    const billingFiles=git(['diff','--name-only',`${base}...${billingHead}`]).split('\n');
    const billingPlan=createReleasePlan(context,{changedFiles:billingFiles,source:{...source,head:billingHead}});
    assert.deepEqual(billingPlan.workerDeploys.map(step=>step.worker),['auth']);
    assert.deepEqual(billingPlan.reviewedToolingPatchFiles.sort(),allFiles.sort());
    assert.deepEqual(billingPlan.toolingOnlyWorkerPackageFiles.sort(),allFiles.filter(file=>!file.startsWith('workers/auth/')).sort());
    assert(backendContinuationSupported(billingPlan));
    assert.equal(evaluateStaticDeploySafety(billingPlan,{eventName:'push'}).allowed,false);
    assert.equal(evaluateStaticDeploySafety(billingPlan,{eventName:'push',dependenciesVerified:true}).mode,'verified_backend_dependencies');
    writePair(version('7.31.0'),'contact');
    const neighborHead=commit('unreviewed neighboring minor');
    const neighborPlan=createReleasePlan(context,{changedFiles:billingFiles,source:{...source,head:neighborHead}});
    assert(neighborPlan.workerDeploys.some(step=>step.worker==='contact'));
    assert(!neighborPlan.reviewedToolingPatchFiles.some(file=>file.startsWith('workers/contact/')));
    assert(!backendContinuationSupported(neighborPlan));
    assert.equal(evaluateStaticDeploySafety(neighborPlan,{eventName:'push',dependenciesVerified:true}).allowed,false);
    git(['checkout','-q',head]);
    const mixedFiles = git(['diff', '--name-only', `${base}...${head}`]).split('\n');
    const mixed = createReleasePlan(context, {changedFiles: mixedFiles, source});
    assert.deepEqual(mixed.toolingOnlyWorkerPackageFiles.sort(), allFiles.sort());
    assert.deepEqual(mixed.reviewedToolingPatchFiles.sort(), allFiles.sort());
    assert.deepEqual(mixed.workerDeploys.map(step => step.worker), ['media', 'auth']);
    assert.equal(mixed.impacts.static.required, true);
    assert(backendContinuationSupported(mixed));
    assert.equal(evaluateStaticDeploySafety(mixed, {eventName: 'push'}).allowed, false);
    assert.equal(evaluateStaticDeploySafety(mixed, {eventName: 'push', dependenciesVerified: true}).mode, 'verified_backend_dependencies');
    assert.deepEqual(toolingOnlyWorkerPackages(root, {mode: 'explicit'}, files), []);
    assert.deepEqual(toolingOnlyWorkerPackages(root, {...source, base: 'missing-ref'}, files), []);
    for (const unavailable of [{mode: 'explicit'}, {...source, base: 'missing-ref'}])
      assert.deepEqual(workerToolingPatchEvidence(root, unavailable, files).reviewedToolingPatchFiles, []);
    assert.equal(createReleasePlan(context, {changedFiles: files}).workerDeploys[0].worker, 'auth');
    // Unreferenced shared frontend input above is accepted, while exact source
    // evidence for every reached module and the Worker's own runtime stays strict.
    for (const [file, value] of [
      ['js/shared/tooling-runtime.mjs', 'export const runtime = 2;\n'],
      ['js/shared/tooling-runtime.mjs', 'export const runtime = 1;\n\n'],
      ['workers/shared/tooling-fixture.mjs', "export {runtime} from '../../js/shared/frontend-only-fixture.mjs';\n"],
      ['workers/auth/src/index.js', 'export default {};\n'],
      ['workers/auth/src/unused-runtime.js', 'export const changed = true;\n'],
      ['workers/auth/wrangler.jsonc', '{"main":"src/index.js","compatibility_date":"2026-09-30"}\n'],
    ]) {
      git(['checkout', '-q', head]);write(file, value);
      const changedHead = commit(`changed runtime input ${file}`);
      assert.deepEqual(toolingOnlyWorkerPackages(root, {...source, head: changedHead}, files), [], file);
      if (file.endsWith('wrangler.jsonc'))
        assert.deepEqual(workerToolingPatchEvidence(root, {...source, head: changedHead}, files).reviewedToolingPatchFiles, []);
    }
    git(['checkout', '-q', head]);
    // An affected Auth graph must still deploy. Its independently reviewed
    // Undici leaf can coexist with that deployment through the existing path;
    // unchanged AI/Contact graphs do not acquire deployments from a sibling edit.
    write('js/shared/flux-2-max-identity.mjs', 'export const model = "fixture";\n');
    write('workers/auth/src/index.js', "export {model} from '../../../js/shared/flux-2-max-identity.mjs';\n");
    const authRuntimeHead = commit('Auth runtime and reviewed dependency patch');
    const authRuntimeFiles = git(['diff', '--name-only', `${base}...${authRuntimeHead}`]).split('\n');
    const authRuntime = createReleasePlan(context, {changedFiles: authRuntimeFiles, source: {...source, head: authRuntimeHead}});
    assert.deepEqual(authRuntime.workerDeploys.map(step => step.worker), ['media', 'auth']);
    assert.deepEqual(authRuntime.toolingOnlyWorkerPackageFiles.sort(), allFiles.filter(file => !file.startsWith('workers/auth/')).sort());
    assert.deepEqual(authRuntime.reviewedToolingPatchFiles.sort(), allFiles.sort());
    assert(backendContinuationSupported(authRuntime));
    assert(!backendContinuationSupported({...authRuntime, reviewedToolingPatchFiles: []}), 'Runtime impact does not prove the package patch');
    assert.equal(evaluateStaticDeploySafety(authRuntime, {eventName: 'push'}).allowed, false);
    assert.equal(evaluateStaticDeploySafety(authRuntime, {eventName: 'push', dependenciesVerified: true}).mode, 'verified_backend_dependencies');
    git(['checkout', '-q', head]);
    // Dirty manifest cannot replace immutable source evidence.
    writePair(version('8.0.0'));
    assert.deepEqual(toolingOnlyWorkerPackages(root, source, files), files);
    writePair(after);
    write('workers/auth/src/index.js', "import {fetch} from 'undici'; export default {fetch};\n");
    const runtimeHead = commit('runtime change');
    assert.deepEqual(toolingOnlyWorkerPackages(root, {...source, head: runtimeHead}, files), []);
    assert.deepEqual(workerToolingPatchEvidence(root, {...source, head: runtimeHead}, files).reviewedToolingPatchFiles, []);
    // Even unchanged direct runtime use denies the exception for a later patch.
    writePair(version('7.30.2'));const directUse = commit('later patch with runtime use');
    assert.deepEqual(toolingOnlyWorkerPackages(root, {mode: 'git-diff', base: runtimeHead, head: directUse}, files), []);
    git(['checkout', '-q', head]);
    write('package-lock.json', {packages: {'': {}, 'node_modules/runtime': {version: '1.0.1'}}});
    const dependencyHead = commit('root production dependency');
    assert.deepEqual(toolingOnlyWorkerPackages(root, {...source, head: dependencyHead}, files), []);
    assert.deepEqual(workerToolingPatchEvidence(root, {...source, head: dependencyHead}, files).reviewedToolingPatchFiles, []);
    // Existing transitive imports and build hooks are unsafe even when they did
    // not change during the dependency-only range under consideration.
    for (const [label, configure] of [
      ['Miniflare import', () => write('workers/auth/src/index.js', "import {Miniflare} from 'miniflare'; export default {Miniflare};\n")],
      ['Miniflare subpath', () => write('workers/auth/src/index.js', "export {fetch} from 'miniflare/shared';\n")],
      ['explicit node_modules path', () => write('workers/auth/src/index.js', "import client from '../node_modules/miniflare/index.js'; export default client;\n")],
      ['transitive wrapper', value => {
        value.lock.packages['node_modules/runtime-wrapper'] = {version: '1.0.0', dev: true, dependencies: {miniflare: '5.20260903.0-alpha.0'}};
        write('workers/auth/src/index.js', "import client from 'runtime-wrapper'; export default client;\n");
      }],
      ['other dev import', value => {
        value.manifest.devDependencies['custom-tool'] = '1.0.0';
        value.lock.packages['node_modules/custom-tool'] = {version: '1.0.0', dev: true};
        write('workers/auth/src/index.js', "import client from 'custom-tool'; export default client;\n");
      }],
      ['alternate entry', () => {
        write('workers/auth/wrangler.jsonc', {main: 'generated.js'});
        write('workers/auth/generated.js', "import {fetch} from 'undici'; export default {fetch};\n");
      }],
      ['sibling module outside source roots', () => {
        write('workers/auth/src/index.js', "export {default} from '../generated.js';\n");
        write('workers/auth/generated.js', "import {Miniflare} from 'miniflare'; export default {Miniflare};\n");
      }],
      ['shared module escape', () => {
        write('workers/auth/src/index.js', "export {default} from '../../shared/bridge.mjs';\n");
        write('workers/shared/bridge.mjs', "export {default} from '../auth/generated.js';\n");
        write('workers/auth/generated.js', "import {Miniflare} from 'miniflare'; export default {Miniflare};\n");
      }],
      ['computed import', () => write('workers/auth/src/index.js', "const moduleName = '../generated.js'; export default await import(moduleName);\n")],
      ['concatenated import argument', () => write('workers/auth/src/index.js', "const client = await import('mini' + 'flare'); export default client;\n")],
      ['concatenated require argument', () => write('workers/auth/src/index.js', "const client = require('mini' + 'flare'); export default client;\n")],
      ['interpolated import argument', () => write('workers/auth/src/index.js', 'const suffix="flare"; const client = await import(`mini${suffix}`); export default client;\n')],
      ['interpolated require argument', () => write('workers/auth/src/index.js', 'const suffix="flare"; const client = require(`mini${suffix}`); export default client;\n')],
      ['escaped import argument', () => write('workers/auth/src/index.js', String.raw`const client = await import('minif\u006care'); export default client;`)],
      ['commented expression suffix', () => write('workers/auth/src/index.js', "const client = await import('mini' /* computed */ + 'flare'); export default client;\n")],
      ...['build', 'alias', 'tsconfig', 'rules'].map(key => [`custom ${key}`, () => write('workers/auth/wrangler.jsonc',
        {main: 'src/index.js', [key]: key === 'build' ? {command: 'node generate.js'} : key === 'tsconfig' ? 'custom.json' : {}})]),
      ['implicit tsconfig', () => write('tsconfig.json', {compilerOptions: {paths: {client: ['node_modules/miniflare']}}})],
      ['npm build hook', value => {value.manifest.scripts = {prepare: 'node generate.js'};}],
    ]) {
      git(['checkout', '-q', head]);
      const previous = structuredClone(before);configure(previous);writePair(previous);
      const unsafeBase = commit(`preexisting ${label}`);
      const next = structuredClone(after);
      next.manifest = {...previous.manifest, overrides: {...previous.manifest.overrides, undici: '7.30.1'}};
      next.lock = {...previous.lock, packages: {...previous.lock.packages, 'node_modules/undici': next.lock.packages['node_modules/undici']}};
      writePair(next);const unsafeHead = commit(`patch with ${label}`);
      assert.deepEqual(toolingOnlyWorkerPackages(root, {mode: 'git-diff', base: unsafeBase, head: unsafeHead}, files), [], label);
      assert.deepEqual(workerToolingPatchEvidence(root, {mode: 'git-diff', base: unsafeBase, head: unsafeHead}, files).reviewedToolingPatchFiles, [], label);
    }
    git(['checkout', '-q', head]);
    const unknownPackage = structuredClone(after);unknownPackage.manifest.devDependencies.wrangler = '4.130.0';
    writePair(unknownPackage, 'contact');const unknownHead = commit('unreviewed package update');
    const fallback = createReleasePlan(context, {changedFiles: mixedFiles, source: {...source, head: unknownHead}});
    assert(fallback.workerDeploys.some(step => step.worker === 'contact'));
    assert(!fallback.toolingOnlyWorkerPackageFiles.some(file => file.startsWith('workers/contact/')));
    assert(!backendContinuationSupported(fallback));
    assert.equal(evaluateStaticDeploySafety(fallback, {eventName: 'push', dependenciesVerified: true}).allowed, false);
    for (const mutate of [
      value => {value.lock.packages['node_modules/undici'].dev = false;},
      value => {value.manifest.dependencies = {undici: '7.29.1'};},
      value => {value.lock.packages['node_modules/wrangler'].version = '4.130.0';},
      value => {value.manifest.scripts = {build: 'different-build'};},
      value => {value.lock.packages['node_modules/undici'].resolved = 'https://untrusted.invalid/package.tgz';},
      value => {delete value.lock.packages['node_modules/undici'].integrity;},
    ]) {
      const changed = structuredClone(after);mutate(changed);assert.equal(isUndiciToolingPatch(before, changed), false);
    }
    assert.equal(isUndiciToolingPatch(before, version('7.30.0')), false);
    assert.equal(isUndiciToolingPatch(before, version('7.30.2')), false);
    assert.equal(isUndiciToolingPatch(before, version('7.31.0')), false);
    assert.equal(isUndiciToolingPatch(version('7.29.0'), after), false);
    assert.equal(isUndiciToolingPatch(before, version('7.28.9')), false);
    assert.equal(isUndiciToolingPatch(version('7.29.0'), before), true,'Existing forward-patch rule remains supported');
    assert.equal(isUndiciToolingPatch(after, version('7.30.2')), true,'The exception does not replace the general forward-patch rule');
    console.log('Immutable Worker tooling proof: unreferenced shared input, exact reachable blobs, affected Auth continuation and unsafe import/build/config/compiler counterchecks passed.');
  } finally {fs.rmSync(root, {recursive: true, force: true});}
}

{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-sharp-tooling-'));
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const write=(file,value)=>{fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.writeFileSync(path.join(root,file),typeof value==='string'?value:JSON.stringify(value));};
  const after={manifest:JSON.parse(fs.readFileSync(path.join(repoRoot,'workers/contact/package.json'))),lock:JSON.parse(fs.readFileSync(path.join(repoRoot,'workers/contact/package-lock.json')))};
  const before=structuredClone(after);before.manifest.overrides.sharp='0.35.4';
  for(const [key,entry] of Object.entries(before.lock.packages))if(key==='node_modules/sharp'||key.startsWith('node_modules/@img/sharp-')) {
    const old=key.includes('/sharp-libvips-')?'1.3.3':'0.35.4';entry.resolved=entry.resolved.replace(`-${entry.version}.tgz`,`-${old}.tgz`);entry.version=old;
    for(const group of ['dependencies','optionalDependencies'])for(const name of Object.keys(entry[group]||{}))if(name.startsWith('@img/sharp-'))entry[group][name]=name.startsWith('@img/sharp-libvips-')?'1.3.3':'0.35.4';
  }
  assert(isSharpToolingPatch(before,after),'Actual locked native package family has a reviewed exact patch');
  for(const mutate of [
    value=>{value.manifest.overrides.sharp='0.35.6';},
    value=>{value.lock.packages['node_modules/@img/sharp-linux-x64'].dev=false;},
    value=>{delete value.lock.packages['node_modules/@img/sharp-linux-x64'];},
    value=>{value.lock.packages['node_modules/@img/sharp-libvips-linux-x64'].version='1.3.3';},
    value=>{value.lock.packages['node_modules/@img/sharp-linux-x64'].cpu=['arm64'];},
    value=>{value.lock.packages['node_modules/@img/sharp-linux-x64'].dependencies={unreviewed:'1.0.0'};},
    value=>{value.lock.packages['node_modules/@img/sharp-linux-x64'].resolved='https://untrusted.invalid/native.tgz';},
    value=>{value.lock.packages['node_modules/sharp'].integrity='unverified';},
    value=>{value.lock.packages['node_modules/wrangler'].version='4.130.0';},
    value=>{value.manifest.dependencies={sharp:'0.35.5'};},
    value=>{value.manifest.scripts.prepare='node custom-build.js';},
  ]){const broken=structuredClone(after);mutate(broken);assert.equal(isSharpToolingPatch(before,broken),false);}
  const workers=['auth','ai','contact'],files=workers.flatMap(worker=>[`workers/${worker}/package.json`,`workers/${worker}/package-lock.json`]);
  const writePair=(worker,value)=>{write(`workers/${worker}/package.json`,value.manifest);write(`workers/${worker}/package-lock.json`,value.lock);};
  const commit=message=>{git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm',message]);return git(['rev-parse','HEAD']);};
  const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
  try {
    git(['init','-q']);write('package-lock.json',{packages:{'':{}}});
    for(const worker of workers){writePair(worker,before);write(`workers/${worker}/src/index.js`,'export default {};\n');write(`workers/${worker}/wrangler.jsonc`,{main:'src/index.js',vars:{}});}
    const base=commit('before reviewed native security patch');
    for(const worker of workers)writePair(worker,after);
    write('workers/auth/src/index.js','export default {fetch(){return new Response("auth");}};\n');
    write('workers/ai/src/index.js','export default {fetch(){return new Response("ai");}};\n');
    write('workers/auth/wrangler.jsonc',{main:'src/index.js',vars:{CANVAS_AGENT_ENABLED:'true',ENABLE_GROK_4_7:'true'}});
    write('workers/ai/wrangler.jsonc',{main:'src/index.js',vars:{ENABLE_GROK_4_7:'true'}});
    const head=commit('paired agent runtime and exact sharp security patch'),source={mode:'git-diff',base,head};
    const changedFiles=git(['diff','--name-only',base,head]).split('\n'),context={...createContext(),repoRoot:root};
    const evidence=workerToolingPatchEvidence(root,source,changedFiles);
    assert.deepEqual(evidence.reviewedToolingPatchFiles.sort(),files.sort());
    assert.deepEqual(evidence.toolingOnlyWorkerPackageFiles.sort(),files.filter(file=>file.startsWith('workers/contact/')).sort());
    const plan=createReleasePlan(context,{changedFiles,source});
    assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['ai','auth']);
    assert(backendContinuationSupported(plan),'Reviewed package proof accompanies existing paired deployments');
    assert(!backendContinuationSupported({...plan,reviewedToolingPatchFiles:[]}), 'Source deployment alone does not prove a native package patch');
    assert.deepEqual(workerToolingPatchEvidence(root,{mode:'explicit'},changedFiles).reviewedToolingPatchFiles,[]);
    assert.deepEqual(workerToolingPatchEvidence(root,{...source,base:'missing-ref'},changedFiles).reviewedToolingPatchFiles,[]);
    for(const moduleName of ['sharp','@img/sharp-linux-x64','miniflare']) {
      git(['checkout','-q',base]);write('workers/contact/src/index.js',`import tooling from '${moduleName}';export default tooling;\n`);
      const unsafeBase=commit('existing runtime import '+moduleName);
      for(const worker of workers)writePair(worker,after);
      const unsafeHead=commit('native patch with runtime import '+moduleName);
      const result=workerToolingPatchEvidence(root,{mode:'git-diff',base:unsafeBase,head:unsafeHead},files);
      assert(!result.reviewedToolingPatchFiles.some(file=>file.startsWith('workers/contact/')),moduleName);
      assert(!result.toolingOnlyWorkerPackageFiles.some(file=>file.startsWith('workers/contact/')),moduleName);
    }
    for(const change of [{main:'src/index.js',build:{command:'node custom.js'},vars:{ENABLE_GROK_4_7:'true'}},{main:'src/index.js',vars:{ENABLE_GROK_4_7:'false'}},{main:'src/index.js',compatibility_date:'2030-01-01',vars:{ENABLE_GROK_4_7:'true'}}]) {
      git(['checkout','-q',head]);write('workers/ai/wrangler.jsonc',change);const unsafeHead=commit('unreviewed compiler or config');
      const result=workerToolingPatchEvidence(root,{...source,head:unsafeHead},changedFiles);
      assert(!result.reviewedToolingPatchFiles.some(file=>file.startsWith('workers/ai/')));
    }
    git(['checkout','-q',head]);write('workers/contact/src/index.js','export const changed = true;\n');const contactHead=commit('changed contact runtime');
    const contactFiles=git(['diff','--name-only',base,contactHead]).split('\n');
    const contactPlan=createReleasePlan(context,{changedFiles:contactFiles,source:{...source,head:contactHead}});
    assert(contactPlan.workerDeploys.some(step=>step.worker==='contact'));assert(!backendContinuationSupported(contactPlan), 'Unreviewed Contact package changes remain blocked');
    console.log('Sharp security patch: actual native family, paired Auth/AI deployment, unchanged Contact and unsafe native/import/config evidence counterchecks passed.');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}

{
  const file = 'js/shared/flux-2-max-identity.mjs';
  assert(fs.readFileSync(path.join(repoRoot, 'js/shared/ai-image-models.mjs'), 'utf8').includes("from './flux-2-max-identity.mjs'"));
  assert(fs.readFileSync(path.join(repoRoot, 'workers/auth/src/routes/ai/images-write.js'), 'utf8').includes('js/shared/ai-image-models.mjs'));
  const plan = createReleasePlanFromRepo(repoRoot, {files: [file]});
  assert.deepEqual(plan.workerDeploys.map(step => step.worker), ['auth']);
  assert(plan.impacts.static.required);
  assert.equal(plan.schemaApplies.length, 0);
}

for (const file of ["workers/auth/recovery/c-entry.mjs", "workers/auth/recovery/restriction-adapter.mjs"]) {
  const plan = createReleasePlanFromRepo(repoRoot, { files: [file] });
  assert.deepEqual(Object.keys(plan.impacts.workers), ["auth"]);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.schemaApplies, []);
  assert.deepEqual(plan.workerDeploys.map(step => step.worker), ["auth"]);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/contact/src/index.js"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers), ["contact"]);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.schemaApplies, []);
  assert.deepEqual(
    plan.workerDeploys.map((step) => step.worker),
    ["contact"]
  );
  assert(plan.recommendedChecks.includes("npm run test:workers"));
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["admin/index.html"],
  });
  assert.equal(plan.impacts.static.required, true);
  assert.deepEqual(Object.keys(plan.impacts.workers), []);
  assert.deepEqual(plan.deploySteps.map((step) => step.type), ["static"]);
  assert(plan.recommendedChecks.includes("npm run test:static"));
  assert(plan.recommendedChecks.includes("npm run test:asset-version"));
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/auth/src/index.js", "js/pages/admin/main.js"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers), ["auth"]);
  assert.equal(plan.impacts.static.required, true);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["auth-worker", "static-site"]
  );
}

{
  const processorFiles = [
    "services/homepage-ffmpeg-processor/Dockerfile",
    "services/homepage-ffmpeg-processor/README.md",
    "services/homepage-ffmpeg-processor/package.json",
    "services/homepage-ffmpeg-processor/processor.mjs",
  ];
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: processorFiles,
  });
  assert.deepEqual(Object.keys(plan.impacts.services), ["homepage-ffmpeg-processor"]);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(plan.impacts.services["homepage-ffmpeg-processor"].changedFiles, processorFiles);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["media-worker", "auth-worker", "homepage-ffmpeg-processor"]
  );
  assert.equal(plan.deploySteps.at(-1).type, "service");
  assert(plan.remainingManualSteps.some((step) => step.includes("Deploy service: homepage-ffmpeg-processor")));
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: [
      "workers/auth/migrations/0062_homepage_hero_external_ffmpeg_and_memvid_stream_previews.sql",
      "workers/auth/src/routes/homepage-hero-videos.js",
      "services/homepage-ffmpeg-processor/processor.mjs",
      "js/pages/admin/homepage-hero-videos.js",
    ],
  });
  assert.deepEqual(Object.keys(plan.impacts.schemaCheckpoints), ["auth"]);
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["auth", "media"]);
  assert.deepEqual(Object.keys(plan.impacts.services), ["homepage-ffmpeg-processor"]);
  assert.equal(plan.impacts.static.required, true);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["auth-migrations", "media-worker", "auth-worker", "homepage-ffmpeg-processor", "static-site"]
  );
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/auth/migrations/0030_harden_ai_video_jobs_phase1b.sql"],
  });
  assert.deepEqual(Object.keys(plan.impacts.schemaCheckpoints), ["auth"]);
  assert.deepEqual(Object.keys(plan.impacts.workers), ["auth"]);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["auth-migrations", "auth-worker"]
  );
  assert.deepEqual(
    plan.schemaApplies.map((step) => step.databaseName),
    ["bitbi-auth-db"]
  );
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/contact/src/index.js"],
  });
  assert.deepEqual(plan.schemaApplies, []);
  assert.deepEqual(plan.workerDeploys.map((step) => step.id), ["contact-worker"]);
  assert.deepEqual(plan.workerDeploys[0].includesWranglerMigrations, ["v1-public-rate-limiter"]);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/auth/src/index.js"],
  });
  assert(
    plan.manualPrerequisites.required.some((entry) => entry.id === "auth-session-secret")
  );
  assert(
    plan.manualPrerequisites.required.some((entry) => entry.id === "auth-audit-archive-bucket-created")
  );
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["config/release-compat.json"],
  });
  assert.equal(plan.deploySteps.length, 0);
  assert.deepEqual(plan.impacts.validationOnlyFiles, ["config/release-compat.json"]);
  assert(
    plan.compatibilityNotes.some((note) => note.includes("Auth/AI caller-policy compatibility"))
  );
  assert.equal(plan.isNoop, true);
}

{
  // Agent-policy-only change set from commit 57fb66592664c726ae4479ad27497e9426d28c30.
  const policyFiles = ["AGENTS.md", "workers/auth/AGENTS.md", "workers/auth/CLAUDE.md"];
  const plan = createReleasePlanFromRepo(repoRoot, { files: policyFiles });
  assert.deepEqual(plan.impacts.validationOnlyFiles, policyFiles);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(plan.workerDeploys, []);
  assert.deepEqual(plan.schemaApplies, []);
  assert.deepEqual(plan.deploySteps, []);
  assert.equal(plan.impacts.static.required, false);
  assert.equal(plan.isNoop, true);
}

{
  const instructionFiles = [
    "AGENTS.md",
    "CLAUDE.md",
    "workers/ai/AGENTS.md",
    "workers/ai/CLAUDE.md",
    "workers/auth/AGENTS.md",
    "workers/auth/CLAUDE.md",
    "workers/contact/AGENTS.md",
    "workers/contact/CLAUDE.md",
  ];
  const plan = createReleasePlanFromRepo(repoRoot, { files: instructionFiles });
  assert.deepEqual(plan.impacts.validationOnlyFiles, instructionFiles);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(plan.deploySteps, []);
  assert.equal(plan.isNoop, true);
}

{
  const file = ".agents/skills/deploy-checklist/SKILL.md";
  const plan = createReleasePlanFromRepo(repoRoot, { files: [file] });
  assert.deepEqual(plan.impacts.validationOnlyFiles, [file]);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(plan.deploySteps, []);
  assert.equal(plan.isNoop, true);
}

{
  const unknownFiles = [
    ".agents/skills/deploy-checklist/SKILL.md.backup",
    ".agents/skills/deploy-checklist/deploy.mjs",
    ".agents/skills/unknown/SKILL.md",
    "UNCLASSIFIED.md",
    "workers/auth/AGENTS.md.backup",
    "workers/auth/CLAUDE.md.backup",
    "workers/auth/UNCLASSIFIED.md",
    "workers/unknown/AGENTS.md",
  ];
  const plan = createReleasePlanFromRepo(repoRoot, { files: unknownFiles });
  assert.deepEqual(plan.impacts.validationOnlyFiles, []);
  assert.deepEqual(plan.impacts.uncategorizedFiles, unknownFiles);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: [".gitignore"],
  });
  assert.equal(plan.deploySteps.length, 0);
  assert.deepEqual(plan.impacts.validationOnlyFiles, [".gitignore"]);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.equal(plan.isNoop, true);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: [
      "playwright.config.js",
      "playwright.carousel.config.js",
      "playwright.homepage.config.js",
      "playwright.homepage-performance.config.js",
      "playwright.workers.config.js",
    ],
  });
  assert.equal(plan.deploySteps.length, 0);
  assert.deepEqual(plan.impacts.validationOnlyFiles, [
    "playwright.carousel.config.js",
    "playwright.config.js",
    "playwright.homepage-performance.config.js",
    "playwright.homepage.config.js",
    "playwright.workers.config.js",
  ]);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.equal(plan.isNoop, true);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: [
      "github-actions-stuck-evidence/actions-permissions-before.json",
      "github-actions-stuck-evidence/queued-runs.json",
    ],
  });
  assert.equal(plan.deploySteps.length, 0);
  assert.deepEqual(plan.impacts.validationOnlyFiles, [
    "github-actions-stuck-evidence/actions-permissions-before.json",
    "github-actions-stuck-evidence/queued-runs.json",
  ]);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.equal(plan.isNoop, true);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: [
      "tests/workers.spec.js",
      "AGENTS.md",
      "docs/audits/archive/retired-audit-root-docs/ALPHA_AUDIT_2026_05_15.md",
      "docs/audits/archive/retired-audit-root-docs/AUDIT_NEXT_LEVEL.md",
      "docs/audits/archive/root-phase-reports/PHASE0_REMEDIATION_REPORT.md",
      "docs/audits/archive/root-phase-reports/PHASE0B_REMEDIATION_REPORT.md",
      "docs/audits/archive/root-phase-reports/PHASE1A_REMEDIATION_REPORT.md",
      "docs/audits/archive/root-phase-reports/PHASE1B_REMEDIATION_REPORT.md",
      "docs/audits/archive/root-phase-reports/PHASE1_OBSERVABILITY_BASELINE.md",
      "docs/audits/archive/root-phase-reports/PHASE_MEMBER_SUBSCRIPTIONS_PRO_REPORT.md",
      "docs/audits/archive/root-phase-reports/AI_VIDEO_ASYNC_JOB_DESIGN.md",
      "DATA_INVENTORY.md",
      "CURRENT_IMPLEMENTATION_HANDOFF.md",
      "SAAS_PROGRESS_AND_CURRENT_STATE_REPORT.md",
      "docs/audits/README.md",
    ],
  });
  assert.equal(plan.deploySteps.length, 0);
  assert.deepEqual(plan.impacts.validationOnlyFiles, [
    "AGENTS.md",
    "CURRENT_IMPLEMENTATION_HANDOFF.md",
    "DATA_INVENTORY.md",
    "SAAS_PROGRESS_AND_CURRENT_STATE_REPORT.md",
    "docs/audits/README.md",
    "docs/audits/archive/retired-audit-root-docs/ALPHA_AUDIT_2026_05_15.md",
    "docs/audits/archive/retired-audit-root-docs/AUDIT_NEXT_LEVEL.md",
    "docs/audits/archive/root-phase-reports/AI_VIDEO_ASYNC_JOB_DESIGN.md",
    "docs/audits/archive/root-phase-reports/PHASE0B_REMEDIATION_REPORT.md",
    "docs/audits/archive/root-phase-reports/PHASE0_REMEDIATION_REPORT.md",
    "docs/audits/archive/root-phase-reports/PHASE1A_REMEDIATION_REPORT.md",
    "docs/audits/archive/root-phase-reports/PHASE1B_REMEDIATION_REPORT.md",
    "docs/audits/archive/root-phase-reports/PHASE1_OBSERVABILITY_BASELINE.md",
    "docs/audits/archive/root-phase-reports/PHASE_MEMBER_SUBSCRIPTIONS_PRO_REPORT.md",
    "tests/workers.spec.js",
  ]);
  assert.equal(plan.isNoop, true);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/ai/package-lock.json"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers), ["ai"]);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["ai-worker"]
  );
  assert(plan.recommendedChecks.includes("npm run test:workers"));
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["js/shared/admin-ai-contract.mjs"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["ai", "auth"]);
  assert.equal(plan.impacts.static.required, true);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/shared/ai-caller-policy.mjs"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["ai", "auth"]);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["ai-worker", "auth-worker"]
  );
  assert(
    plan.compatibilityNotes.some((note) => note.includes("Auth/AI caller-policy compatibility"))
  );
  assert(plan.remainingManualSteps.some((step) => step.includes("deploy AI Worker before Auth Worker")));
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/shared/fable-chat-contract.mjs"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["ai", "auth"]);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["ai-worker", "auth-worker"]
  );
}

{
  const file='workers/shared/canvas-agent-plan.mjs';
  for(const caller of ['workers/auth/src/lib/canvas-agent-planning.js','workers/ai/src/lib/canvas-agent-plan.js']) {
    assert(fs.readFileSync(path.join(repoRoot,caller),'utf8').includes("from '../../../shared/canvas-agent-plan.mjs'"));
  }
  const plan=createReleasePlanFromRepo(repoRoot,{files:[file]});
  assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['ai','auth']);
  assert.deepEqual(plan.impacts.uncategorizedFiles,[]);
  assert.equal(plan.impacts.static.required,false);
  assert((await import('./lib/backend-continuation.mjs')).backendContinuationSupported(plan));
  for(const shared of ['canvas-agent-contract','canvas-assembly','canvas-generation-settings','canvas-voice-settings','canvas-voice-audio']) {
    const current=createReleasePlanFromRepo(repoRoot,{files:[`js/shared/${shared}.mjs`]});
    assert.deepEqual(current.workerDeploys.map(step=>step.worker),['auth']);
    assert.equal(current.impacts.static.required,true);
  }
  const unknown=createReleasePlanFromRepo(repoRoot,{files:['workers/shared/unreviewed-canvas-agent.mjs']});
  assert.deepEqual(unknown.impacts.uncategorizedFiles,['workers/shared/unreviewed-canvas-agent.mjs']);
  const voice=createReleasePlanFromRepo(repoRoot,{files:['workers/shared/canvas-agent/voice.mjs']});
  assert.deepEqual(voice.workerDeploys.map(step=>step.worker),['auth']);
  assert.deepEqual(voice.impacts.uncategorizedFiles,[]);
  assert.equal(voice.impacts.static.required,false);
  assert(fs.readFileSync(path.join(repoRoot,'workers/auth/src/lib/canvas-voice-conversation.js'),'utf8').includes('shared/canvas-agent/voice.mjs'), 'Voice policy has an actual Auth consumer');
  assert.deepEqual(createReleasePlanFromRepo(repoRoot,{files:['workers/shared/canvas-agent/voice-unreviewed.mjs']}).impacts.uncategorizedFiles,['workers/shared/canvas-agent/voice-unreviewed.mjs']);
}

{
  for(const file of ['workers/shared/canvas-agent-metering.mjs','js/shared/canvas-grok-admission.mjs']) {
    const plan=createReleasePlanFromRepo(repoRoot,{files:[file]});
    assert.deepEqual(plan.workerDeploys.map(step=>step.worker),['ai','auth'],`${file}: normalization and settlement deploy together`);
    assert.deepEqual(plan.impacts.uncategorizedFiles,[]);
    assert.equal(plan.impacts.static.required,file.startsWith('js/'));
    assert((await import('./lib/backend-continuation.mjs')).backendContinuationSupported(plan));
  }
  const unknown=createReleasePlanFromRepo(repoRoot,{files:['workers/shared/canvas-agent-metering-unreviewed.mjs']});
  assert.deepEqual(unknown.impacts.uncategorizedFiles,['workers/shared/canvas-agent-metering-unreviewed.mjs']);
  const {assertSupportedBackendMigrations}=await import('./lib/backend-publication.mjs');
  assertSupportedBackendMigrations(['0111_canvas_agent_settlement_reviews.sql','0112_canvas_assistant_models_and_scheduling.sql']);
  assert.throws(()=>assertSupportedBackendMigrations(['0112_unreviewed_settlement.sql']));
  const recovery=createReleasePlanFromRepo(repoRoot,{files:['workers/shared/canvas-agent-metering.mjs',
    'workers/auth/migrations/0111_canvas_agent_settlement_reviews.sql','config/release-compat.json']});
  assert.deepEqual(recovery.deploySteps.map(step=>step.id),['auth-migrations','ai-worker','auth-worker']);
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: [
      "workers/shared/chat-model-contract.mjs",
      "workers/shared/grok-chat-contract.mjs",
    ],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["ai", "auth"]);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["ai-worker", "auth-worker"]
  );
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["workers/shared/fable-chat-memory-contract.mjs"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["ai", "auth"]);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.deepEqual(
    plan.deploySteps.map((step) => step.id),
    ["ai-worker", "auth-worker"]
  );
}

{
  const plan = createReleasePlanFromRepo(repoRoot, {
    files: ["js/shared/request-body.mjs"],
  });
  assert.deepEqual(Object.keys(plan.impacts.workers).sort(), ["ai", "auth", "contact"]);
  assert.equal(plan.impacts.static.required, true);
  assert(plan.recommendedChecks.includes("npm run test:workers"));
}

{
  const calls = [];
  const result = runReleaseApply(
    repoRoot,
    {
      files: ["workers/auth/src/index.js"],
    },
    {
      runCommand(command, options) {
        calls.push({ command, ...options });
        return {
          ok: true,
          dryRun: !options.execute,
          pretty: options.cwd ? `(cd ${options.cwd} && ${command.join(" ")})` : command.join(" "),
          command,
          cwd: options.cwd,
          code: 0,
        };
      },
    }
  );
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.deepEqual(
    calls.map((entry) => entry.command.join(" ")),
    ["npx wrangler deploy"]
  );
  assert(calls.every((entry) => entry.execute === false));
}

{
  const calls = [];
  const result = runReleaseApply(
    repoRoot,
    {
      execute: true,
      files: [
        "workers/auth/migrations/0029_add_ai_video_jobs.sql",
        "workers/auth/migrations/0030_harden_ai_video_jobs_phase1b.sql",
        "workers/ai/src/index.js",
        "workers/auth/src/index.js",
      ],
    },
    {
      runCommand(command, options) {
        calls.push({ command, ...options });
        return {
          ok: true,
          dryRun: !options.execute,
          pretty: options.cwd ? `(cd ${options.cwd} && ${command.join(" ")})` : command.join(" "),
          command,
          cwd: options.cwd,
          code: 0,
        };
      },
    }
  );
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, false);
  assert.deepEqual(
    calls.map((entry) => ({
      command: entry.command.join(" "),
      cwd: entry.cwd || null,
      execute: entry.execute,
    })),
    [
      { command: "node --test tests/q2-recovery-staging.test.mjs scripts/test-q2-runtime-launcher.mjs", cwd: null, execute: true },
      { command: "node scripts/check-media-tools.mjs", cwd: null, execute: true },
      { command: "npm run check:toolchain", cwd: null, execute: true },
      { command: "npm run test:quality-gates", cwd: null, execute: true },
      { command: "npm run check:secrets", cwd: null, execute: true },
      { command: "npm run check:dom-sinks", cwd: null, execute: true },
      { command: "npm run check:route-policies", cwd: null, execute: true },
      { command: "npm run test:operational-readiness", cwd: null, execute: true },
      { command: "npm run check:operational-readiness", cwd: null, execute: true },
      { command: "npm run check:live-health", cwd: null, execute: true },
      { command: "npm run check:live-security-headers", cwd: null, execute: true },
      { command: "npm run test:live-canary", cwd: null, execute: true },
      { command: "npm run check:js", cwd: null, execute: true },
      { command: "npm run test:release-compat", cwd: null, execute: true },
      { command: "npm run validate:release", cwd: null, execute: true },
      { command: "npm run validate:cloudflare-prereqs", cwd: null, execute: true },
      { command: "npm run test:cloudflare-resource-model", cwd: null, execute: true },
      { command: "npm run test:readiness-dossier", cwd: null, execute: true },
      { command: "npm run test:rollback-drill", cwd: null, execute: true },
      { command: "npm run test:release-rc", cwd: null, execute: true },
      { command: "npm run test:rc-check", cwd: null, execute: true },
      { command: "npm run rc:check", cwd: null, execute: true },
      { command: "npm run release:rc", cwd: null, execute: true },
      { command: "npm run check:worker-body-parsers", cwd: null, execute: true },
      { command: "npm run check:admin-activity-query-shape", cwd: null, execute: true },
      { command: "npm run check:data-lifecycle", cwd: null, execute: true },
      { command: "npm run test:doc-currentness", cwd: null, execute: true },
      { command: "npm run check:doc-currentness", cwd: null, execute: true },
      { command: "npm run test:readiness-evidence", cwd: null, execute: true },
      { command: "npm run test:main-release-readiness", cwd: null, execute: true },
      { command: "npm run test:ai-cost-gateway", cwd: null, execute: true },
      { command: "npm run test:ai-cost-operations", cwd: null, execute: true },
      { command: "npm run test:admin-platform-budget-policy", cwd: null, execute: true },
      { command: "npm run test:admin-platform-budget-evidence", cwd: null, execute: true },
      { command: "npm run check:ai-cost-policy", cwd: null, execute: true },
      { command: "npm run test:workers", cwd: null, execute: true },
      {
        command: "npx wrangler d1 migrations apply bitbi-auth-db --remote",
        cwd: "workers/auth",
        execute: true,
      },
      {
        command: "npx wrangler deploy",
        cwd: "workers/ai",
        execute: true,
      },
      {
        command: "npx wrangler deploy",
        cwd: "workers/auth",
        execute: true,
      },
    ]
  );
}

{
  const context = createContext();
  const plan = createReleasePlan(context, {
    changedFiles: ["workers/auth/migrations/9999_missing.sql"],
    source: { mode: "explicit" },
  });
  assert(
    plan.consistencyIssues.some((issue) =>
      issue.includes('Changed migration file "workers/auth/migrations/9999_missing.sql" no longer exists on disk.')
    )
  );
}

{
  const plan = createReleasePlanFromRepo(repoRoot, { files: ['playwright.admin-release.config.js'] });
  assert.deepEqual(plan.impacts.uncategorizedFiles, []);
  assert.equal(plan.impacts.static.required, false);
  assert.deepEqual(plan.workerDeploys, []);
  assert.deepEqual(plan.schemaApplies, []);
  // Root Playwright configurations remain validation-only even after retirement.
  // CI independently sends any unknown configuration through full acceptance.
  const validation = createReleasePlanFromRepo(repoRoot, { files: ['playwright.retired.config.js'] });
  assert.deepEqual(validation.impacts.validationOnlyFiles, ['playwright.retired.config.js']);
  assert.deepEqual(validation.impacts.uncategorizedFiles, []);
  assert.deepEqual(validation.deploySteps, []);
  for (const file of ['playwright.runtime.js', 'runtime/playwright.retired.config.js']) {
    assert.deepEqual(createReleasePlanFromRepo(repoRoot, {files: [file]}).impacts.uncategorizedFiles, [file]);
  }
}

console.log("Release planner tests passed.");

for (const file of ["js/shared/canvas-model-contract.mjs", "js/shared/canvas-video-input.mjs"]) {
 const plan = createReleasePlanFromRepo(repoRoot, { files: [file] });
 assert.deepEqual(plan.workerDeploys.map(step => step.worker), ["auth"]);
 assert.equal(plan.impacts.static.required, true);
 assert.deepEqual(plan.schemaApplies, []);
 assert.deepEqual(plan.impacts.uncategorizedFiles, []);
}

{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const {evaluateStaticDeploySafety}=await import('./lib/release-plan.mjs');
 const {verifyBackendActivation}=await import('./lib/backend-publication.mjs');
 const plan=createReleasePlanFromRepo(repoRoot,{files:['workers/auth/src/routes/canvas.js','workers/auth/migrations/0088_add_canvas_video_processing.sql','services/homepage-ffmpeg-processor/canvas-full-video.mjs','js/pages/canvas/main.js']});
 assert(backendContinuationSupported(plan));
 assert.equal(evaluateStaticDeploySafety(plan,{eventName:'push'}).allowed,false);
 assert.equal(evaluateStaticDeploySafety(plan,{eventName:'push',dependenciesVerified:true}).mode,'verified_backend_dependencies');
 for(const extra of ['workers/ai/src/routes/unreviewed.js','workers/ai/wrangler.jsonc','unknown-backend-entry.js']) {
   const invalid=createReleasePlanFromRepo(repoRoot,{files:[...plan.changedFiles,extra]});assert(!backendContinuationSupported(invalid));assert(!evaluateStaticDeploySafety(invalid,{eventName:'push',dependenciesVerified:true}).allowed);
 }
 const receipt={sha:'a'.repeat(40),base:'b'.repeat(40),run:'123',attempt:'1',worker:'bitbi-auth',migration:'0088_add_canvas_video_processing.sql',version:'version-1',deployment:'deployment-1'};
 const state={sha:receipt.sha,base:receipt.base,runId:'123',attempt:'1',migration:receipt.migration,processorSha:receipt.sha,version:{id:receipt.version,annotations:{'workers/message':`bitbi-auth:${receipt.sha}`}},deployment:{id:receipt.deployment,versions:[{version_id:receipt.version,percentage:100}]}};
 verifyBackendActivation(receipt,state);
 for(const key of ['sha','base','runId','attempt','migration','processorSha'])assert.throws(()=>verifyBackendActivation(receipt,{...state,[key]:'wrong'}));
 assert.throws(()=>verifyBackendActivation(receipt,{...state,deployment:{...state.deployment,versions:[{version_id:'old',percentage:100}]}}));
 assert.throws(()=>verifyBackendActivation(receipt,{...state,version:{id:receipt.version}}));
 console.log('Protected backend continuation: scope, exact source/attempt/schema/processor, and sole active Auth version controls passed.');
}

{
 const {advanceBackend}=await import('./lib/backend-publication.mjs');
 const actions=[],sha='a'.repeat(40);
 const steps={sha,pending:['0088'],activeVersion:{},assertCurrent:async()=>actions.push('current'),applyMigration:async()=>actions.push('schema'),assertSchema:async()=>actions.push('schema-read'),deploy:async()=>actions.push('auth'),readActive:async()=>{actions.push('active-read');return {version:'new'};}};
 assert.deepEqual(await advanceBackend(steps),{version:'new'});assert.deepEqual(actions,['current','schema','schema-read','current','auth','active-read']);
 for(const failure of ['assertCurrent','applyMigration','assertSchema','deploy']) {
   actions.length=0;await assert.rejects(advanceBackend({...steps,[failure]:async()=>{throw Error(failure);}}));
   assert(!actions.includes('active-read'));if(failure!=='deploy')assert(!actions.includes('auth'));
 }
 actions.length=0;await advanceBackend({...steps,pending:[],activeVersion:{annotations:{'workers/message':`bitbi-auth:${sha}`}}});
 assert.deepEqual(actions,['current','schema-read','current','active-read'],'Repeated same candidate verifies without another migration/Auth deploy');
}

{
 const {assertSupportedBackendMigrations,assertModelAreaSchemaResume,modelAreaBackendReceiptContext,imageAcceptanceRepair}=await import('./lib/backend-publication.mjs');
 const {MODEL_AREA_SCHEMA_REPAIR,isModelAreaSchemaRepair,repairKind,repairSelection,assertUnchangedReleaseInputs,discoverRepairSource}=await import('./lib/media-repair-source.mjs');
 const contract=JSON.parse(fs.readFileSync(path.join(repoRoot,'config/release-compat.json')));
 const latest=contract.release.schemaCheckpoints.auth.latest;
 assertSupportedBackendMigrations([latest]); // Moving contract cannot outrun the actual deploy caller again.
 assertSupportedBackendMigrations([]);
 assert.throws(()=>assertSupportedBackendMigrations([latest,'9999_unreviewed.sql']),/9999_unreviewed.sql/);
 const files=['scripts/lib/backend-publication.mjs','scripts/lib/media-repair-source.mjs','scripts/test-release-plan.mjs'];
 assert(isModelAreaSchemaRepair(files));assert.equal(repairKind(files),'tooling');
 for(const added of ['workers/auth/src/routes/canvas.js','workers/auth/migrations/0098_model_area_availability.sql','tests/admin-model-status-runtime.mjs','config/release-compat.json'])assert.throws(()=>repairKind([...files,added]));
 for(const missing of files)assert(!isModelAreaSchemaRepair(files.filter(f=>f!==missing)));
 assert(!isModelAreaSchemaRepair([...files,'scripts/lib/frontend-receipts.mjs']));
 assert(isModelAreaSchemaRepair([...files,'scripts/lib/frontend-receipts.mjs','scripts/test-frontend-review.mjs']));
 const activeContext={sha:MODEL_AREA_SCHEMA_REPAIR.activation.sha,base:'b'.repeat(40)};
 assert.deepEqual(modelAreaBackendReceiptContext(activeContext),activeContext);
 const resumed=modelAreaBackendReceiptContext({...activeContext,sha:'f'.repeat(40)});
 assert.equal(resumed.sha,MODEL_AREA_SCHEMA_REPAIR.activation.sha);assert.equal(resumed.runId,MODEL_AREA_SCHEMA_REPAIR.activation.run);assert.equal(resumed.attempt,'1');assert.equal(resumed.publicationSha,'f'.repeat(40));
 const selection=repairSelection({reasons:{}},files);assert.equal(selection.workers,false);assert.equal(selection.auth,false);assert.equal(selection.policy,'release-tooling-repair-v1');
 const env={REPAIR_SOURCE_SHA:MODEL_AREA_SCHEMA_REPAIR.sha,REPAIR_SOURCE_RUN:MODEL_AREA_SCHEMA_REPAIR.run,REPAIR_SOURCE_ATTEMPT:MODEL_AREA_SCHEMA_REPAIR.attempt},sha='f'.repeat(40);
 assertModelAreaSchemaResume({id:MODEL_AREA_SCHEMA_REPAIR.authVersion},sha,env);
 assertModelAreaSchemaResume({id:'new-version',annotations:{'workers/message':`bitbi-auth:${sha}`}},sha,env);
 for(const key of Object.keys(env))assert.throws(()=>assertModelAreaSchemaResume({id:MODEL_AREA_SCHEMA_REPAIR.authVersion},sha,{...env,[key]:'wrong'}));
 assert.throws(()=>assertModelAreaSchemaResume({id:'unknown'},sha,env));
 assert.throws(()=>assertModelAreaSchemaResume({id:'partial',annotations:{'workers/message':`bitbi-auth:${MODEL_AREA_SCHEMA_REPAIR.sha}`}},sha,env));
 // Historical reuse evidence is immutable. HEAD becomes unrelated product
 // work after this repair and must never be substituted for its accepted tree.
 const discoveryEnv={GITHUB_REF:'refs/heads/main',GITHUB_SHA:'cea24f598abede35c056209f6b40b32fe50d0247',CANDIDATE_BASE:MODEL_AREA_SCHEMA_REPAIR.sha};
 const actualReceiptContext=modelAreaBackendReceiptContext({sha:discoveryEnv.GITHUB_SHA,base:MODEL_AREA_SCHEMA_REPAIR.sha});
 assert.equal(actualReceiptContext.acceptedSourceSha,MODEL_AREA_SCHEMA_REPAIR.sha);
 assert.equal(imageAcceptanceRepair(actualReceiptContext),false,'Actual backend publication/verification classifier must use accepted product source, not the separately activated backend source');
 const oldContext={...actualReceiptContext};delete oldContext.acceptedSourceSha;
 assert.throws(()=>imageAcceptanceRepair(oldContext),/Unreviewed schema-admission source/);
 let verified=0;const noListing=async()=>{throw Error('Known source must not use recent-run discovery');};
 const discovered=await discoverRepairSource(discoveryEnv,{read:noListing,verify:async e=>{verified++;for(const key of Object.keys(env))assert.equal(e[key],env[key]);return{expected:{sha:e.REPAIR_SOURCE_SHA}};}});
 assert.equal(verified,1);assert.equal(discovered.expected.sha,MODEL_AREA_SCHEMA_REPAIR.sha);
 await assert.rejects(discoverRepairSource(discoveryEnv,{read:noListing,verify:async()=>{throw Error('source evidence unavailable');}}),/source evidence unavailable/);
 assert.equal(await discoverRepairSource({...discoveryEnv,GITHUB_SHA:MODEL_AREA_SCHEMA_REPAIR.sha},{read:async()=>({workflow_runs:[]}),verify:noListing}),null);
 const productHead='977548e974c54d18f1538114c0541996d8c72848';
 assert.throws(()=>imageAcceptanceRepair({...actualReceiptContext,publicationSha:productHead}),/Not a closed release repair/);
 assert.equal(await discoverRepairSource({...discoveryEnv,GITHUB_SHA:productHead,CANDIDATE_BASE:discoveryEnv.GITHUB_SHA},{read:async()=>({workflow_runs:[]}),verify:noListing}),null,'Later product bytes require fresh acceptance, never historical repair reuse');
 // Real Git trees: a changed admission tool is reusable, product/schema edits are not.
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-schema-admission-'));
 try {
  const git=args=>execFileSync('git',args,{cwd:temp,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git(['init','-q']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);
  fs.mkdirSync(path.join(temp,'scripts/lib'),{recursive:true});fs.mkdirSync(path.join(temp,'workers/auth/migrations'),{recursive:true});
  fs.writeFileSync(path.join(temp,'scripts/lib/backend-publication.mjs'),'old admission');fs.writeFileSync(path.join(temp,'workers/auth/migrations/0098_model_area_availability.sql'),'reviewed schema');
  git(['add','.']);git(['commit','-qm','source']);const source=git(['rev-parse','HEAD']);
  fs.writeFileSync(path.join(temp,'scripts/lib/backend-publication.mjs'),'corrected admission');git(['add','.']);git(['commit','-qm','repair']);const repaired=git(['rev-parse','HEAD']);
  const cwd=process.cwd();try{process.chdir(temp);assertUnchangedReleaseInputs(source,repaired);}finally{process.chdir(cwd);}
  fs.appendFileSync(path.join(temp,'workers/auth/migrations/0098_model_area_availability.sql'),'changed');git(['add','.']);git(['commit','-qm','invalid schema delta']);const invalid=git(['rev-parse','HEAD']);
  try{process.chdir(temp);assert.throws(()=>assertUnchangedReleaseInputs(source,invalid),/Tested website\/backend\/build inputs changed/);}finally{process.chdir(cwd);}
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
 console.log('Schema admission: current contract, unknown migration, exact evidence, partial activation, resume and real Git product-change countercontrols passed.');
}

await import('./test-media-auth-config.mjs');
await import('./test-canvas-agent-release.mjs');

{
 const {verifyMediaEvidence}=await import('./lib/media-publication.mjs');
 const sha='a'.repeat(40),digest='b'.repeat(64),scope={sha,run:'123',attempt:'1'};
 const receipt={media:{sha,sourceRun:'123',sourceAttempt:'1',imageDigest:`registry.cloudflare.com/${'c'.repeat(32)}/bitbi-private-media@sha256:${digest}`,artifact:{id:123,digest:`sha256:${digest}`}},smoke:['github','cloudflare'].map(backend=>({backend,sha,completedMs:100,outputs:Array.from({length:3},()=>({videoDigest:digest,posterDigest:digest}))}))};
 verifyMediaEvidence(receipt,scope);
 assert.throws(()=>verifyMediaEvidence(receipt,{...scope,exportMusic:true}),/export music/);
 const music=structuredClone(receipt);music.smoke[1].exportMusic={decoded:true,gain:0.5,videoDigest:digest};
 verifyMediaEvidence(music,{...scope,exportMusic:true});
 assert.throws(()=>verifyMediaEvidence(music,{...scope,previewBase:true}),/clean preview base/);
 const withBase=structuredClone(music);withBase.smoke[1].exportMusic.previewBaseDigest=digest;
 verifyMediaEvidence(withBase,{...scope,previewBase:true});
 for(const patch of [{decoded:false},{gain:1},{videoDigest:'wrong'}]) {
   const bad=structuredClone(music);Object.assign(bad.smoke[1].exportMusic,patch);assert.throws(()=>verifyMediaEvidence(bad,{...scope,exportMusic:true}));
 }
 assert.throws(()=>verifyMediaEvidence(receipt,{...scope,videoReferences:true}),/reference acceptance/);
 const references={...receipt,smoke:receipt.smoke.map(s=>({...s,videoReference:{videoDigest:digest,originalDigest:'2c67d78cda7252be0cb6ef14396d92abb3b7193940ecc977a5c9fcc823bd1609',metadata:{frames:360,duration:15,audioDuration:15}}}))};
 verifyMediaEvidence(references,{...scope,videoReferences:true});
 for(const patch of [{originalDigest:digest},{metadata:{frames:362,duration:15.083333,audioDuration:15}},{metadata:{frames:360,duration:15,audioDuration:0}}]) {
  const bad=structuredClone(references);Object.assign(bad.smoke[0].videoReference,patch);
  assert.throws(()=>verifyMediaEvidence(bad,{...scope,videoReferences:true}));
 }
 assert.throws(()=>verifyMediaEvidence(receipt,{...scope,publicPreviews:true}),/public preview/);
 const previews={...receipt,smoke:receipt.smoke.map(s=>({...s,publicPreviews:Array.from({length:2},()=>({videoDigest:digest,posterDigest:digest}))}))};
 verifyMediaEvidence(previews,{...scope,publicPreviews:true});
 const wrongPreview=structuredClone(previews);wrongPreview.smoke[0].publicPreviews[1].posterDigest='wrong';
 assert.throws(()=>verifyMediaEvidence(wrongPreview,{...scope,publicPreviews:true}),/public preview/);
 for(const key of ['sha','run','attempt'])assert.throws(()=>verifyMediaEvidence(receipt,{...scope,[key]:'wrong'}));
 for(const bad of [{},{...receipt,media:null},{...receipt,smoke:receipt.smoke.slice(0,1)},{...receipt,smoke:receipt.smoke.map(s=>({...s,outputs:[]}))}])assert.throws(()=>verifyMediaEvidence(bad,scope));
 const {advanceBackend}=await import('./lib/backend-publication.mjs');
 const seen=[],steps={sha,pending:['0089'],activeVersion:{},assertCurrent:async()=>{},applyMigration:async()=>seen.push('schema'),assertSchema:async()=>{},prepareMedia:async()=>seen.push('media'),deploy:async()=>seen.push('auth'),readActive:async()=>seen.push('read'),verifyMedia:async()=>seen.push('smoke')};
 await advanceBackend(steps);assert.deepEqual(seen,['schema','media','auth','read','smoke']);
 for(const fail of ['prepareMedia','deploy','verifyMedia']){seen.length=0;await assert.rejects(advanceBackend({...steps,[fail]:async()=>{throw Error('synthetic failure');}}));if(fail==='prepareMedia')assert(!seen.includes('auth'));}
 console.log('Media release: schema/image/Auth/smoke order, failed upload, missing smoke and wrong artifact source remain blocking.');
}

{
 const {backendCommand,verifyAuthTriggers,activateAuthVersion,advanceBackend,verifyAuthBundle}=await import('./lib/backend-publication.mjs');
 const {hash}=await import('./lib/frontend-hosting.mjs');
 const response=(body,name='index.js')=>{const data=new FormData();data.set(name,new Blob([body]),name);return new Response(data);};
 await verifyAuthBundle(hash('candidate bytes'),async()=>response('candidate bytes'));
 for(const bad of [()=>response('changed'),()=>response('candidate bytes','wrong.js'),()=>new Response('',{status:403})])await assert.rejects(verifyAuthBundle(hash('candidate bytes'),async()=>bad()));
 const reports=[];const failure=Object.assign(Error('private error'),{status:1,stdout:'binding SECRET: PRIVATE_VALUE',stderr:'Trigger configuration was only partially updated:\n  Routes:\n Authentication error [code: 10000]\nhttps://example.test/?token=PRIVATE_VALUE'});
 assert.throws(()=>backendCommand(['deploy','--secrets-file','/private/SECRET'],()=>{throw failure;},r=>reports.push(r)),/redacted backend diagnostics/);
 assert.deepEqual(reports[0].apiCodes,[10000]);assert.deepEqual(reports[0].categories,['Routes']);assert(reports[0].partialTriggers&&reports[0].authenticationFailure);
 assert(!JSON.stringify(reports).includes('PRIVATE_VALUE'));assert(!JSON.stringify(reports).includes('SECRET'));
 const config=JSON.parse(fs.readFileSync(path.join(repoRoot,'workers/auth/wrangler.jsonc'))),prefix='workers/scripts/bitbi-auth';
 const fixture={ [`${prefix}/routes`]:config.routes.map(r=>({...r,script:'bitbi-auth'})),[`${prefix}/schedules`]:{schedules:config.triggers.crons.map(cron=>({cron}))},[`${prefix}/subdomain`]:{enabled:false,previews_enabled:false}};
 for(const q of config.queues.consumers)fixture[`queues?name=${q.queue}`]=[{queue_name:q.queue,settings:{delivery_paused:false},consumers:[{type:'worker',script:'bitbi-auth',settings:{batch_size:q.max_batch_size,max_retries:q.max_retries,max_wait_time_ms:q.max_batch_timeout*1000,retry_delay:0}}]}];
 const reader=data=>async key=>{assert(Object.hasOwn(data,key),`unexpected API ${key}`);return structuredClone(data[key]);};
 await verifyAuthTriggers(config,reader(fixture));
 const firstQueue=`queues?name=${config.queues.consumers[0].queue}`;
 for(const mutate of [f=>f[`${prefix}/routes`].pop(),f=>f[`${prefix}/routes`][0].script='other',f=>f[`${prefix}/schedules`].schedules.pop(),f=>f[`${prefix}/subdomain`].previews_enabled=true,f=>f[firstQueue][0].settings.delivery_paused=true,f=>f[firstQueue][0].consumers[0].settings.max_retries=0,f=>f[firstQueue][0].consumers.push({})]) {
   const bad=structuredClone(fixture);mutate(bad);await assert.rejects(verifyAuthTriggers(config,reader(bad)));
 }
 await assert.rejects(verifyAuthTriggers(config,async()=>{throw Error('read denied');}));
 const calls=[],sha='a'.repeat(40),id='12345678-1234-1234-1234-123456789abc';
 await activateAuthVersion({sha,secretFile:'/private/secrets.json',assertCurrent:async()=>calls.push('current'),command:args=>{calls.push(args);return `Worker Version ID: ${id}`;}});
 assert.deepEqual(calls,[['versions','upload','--keep-vars','--secrets-file','/private/secrets.json','--var',`PRIVATE_MEDIA_SOURCE_SHA:${sha}`,'--message',`bitbi-auth:${sha}`],'current',['versions','deploy',`${id}@100%`,'--yes','--message',`bitbi-auth:${sha}`]]);
 for(const kind of ['upload','identity','superseded','activation']) {
   const seen=[];await assert.rejects(activateAuthVersion({sha,secretFile:'private',assertCurrent:async()=>{if(kind==='superseded')throw Error(kind);},command:args=>{seen.push(args[1]);if(args[1]===(kind==='activation'?'deploy':'upload')&&kind!=='superseded'&&kind!=='identity')throw Error(kind);return kind==='identity'?'missing':`Worker Version ID: ${id}`;}}));
   assert.deepEqual(seen,kind==='activation'?['upload','deploy']:['upload']);
 }
 const actions=[],steps={sha,pending:[],activeVersion:{annotations:{'workers/message':`bitbi-auth:${sha}`}},assertCurrent:async()=>{},assertSchema:async()=>{},prepareMedia:async()=>actions.push('media'),deploy:async()=>actions.push('auth'),readActive:async()=>actions.push('read'),verifyMedia:async()=>actions.push('smoke')};
 await assert.rejects(advanceBackend({...steps,verifyConfiguration:async()=>{throw Error('unfinished trigger');}}));assert.deepEqual(actions,[]);
 let checked=0;await assert.rejects(advanceBackend({...steps,verifyConfiguration:async()=>{if(++checked===2)throw Error('changed trigger');}}));assert.deepEqual(actions,['media','read']);
 console.log('Auth publication: safe failure diagnostics, exact unchanged trigger readback, version-only activation and partial/superseded failure controls passed.');
}

{
 const {verifyMediaImage,mediaImageInputs,mediaTestMounts,mediaFullTestProof,mediaTestGroups,executeMediaTestGroups,verifyMediaTestGroups,MEDIA_TEST_TIMEOUT_MS}=await import('./private-media-image.mjs');
 const mounts=mediaTestMounts(),assemblyMount=`type=bind,source=${path.join(repoRoot,'services/homepage-ffmpeg-processor/canvas-assembly.test.mjs')},target=/app/canvas-assembly.test.mjs,readonly`;
 assert(mounts.includes(assemblyMount),'Actual Linux image runner mounts the imported assembly fixture');
 const testFiles=mounts.filter(value=>value!=='--mount').map(value=>/target=\/app\/([^,]+)/.exec(value)[1]);
 assert.throws(()=>mediaTestMounts(testFiles.filter(file=>file!=='canvas-assembly.test.mjs')),/canvas-full-video.test.mjs -> canvas-assembly.test.mjs/);
 assert.throws(()=>mediaTestMounts(['../unowned.test.mjs']),/Invalid processor test mount/);
 assert(!mediaFullTestProof({}).includes('assembly-duration-decoded'),'Historical source receipts retain their original proof contract');
 const {hash}=await import('./lib/frontend-hosting.mjs');const os=await import('node:os');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'media-identity-')),archive=path.join(dir,'image.tar');
 try {
   const sha='a'.repeat(40),expected={sha,run:'123',attempt:'1',archive};
   const image=`sha256:${'b'.repeat(64)}`,sourceFiles=mediaImageInputs(),calls=[],removed=[];
   const entries=[['canvas-full-video.test.mjs','testCanvasConcatenationCore','core'],['canvas-transitions.test.mjs','testCanvasTransitions','transitions'],
     ['private-media-runner.test.mjs','testPrivateMediaRunner','private'],['private-media-runner.test.mjs','testContainerLifecycle','restart'],['video-reference.test.mjs','testVideoReferences','references']];
   for(const [file,fn,label] of entries)fs.appendFileSync(path.join(dir,file),`export async function ${fn}(){(await import('node:fs')).appendFileSync('calls.log',${JSON.stringify(label+'\n')});console.log(${JSON.stringify(label)});}\n`);
   const runtime=['run','--rm','--network','none','--env','MEMBER_GENERATION_POSTERS_ONLY=1','--platform','linux/amd64','--read-only','--cpus','1','--memory','6g','--tmpfs','/tmp:rw,size=2g'];
   assert.equal(MEDIA_TEST_TIMEOUT_MS,600000,'Each actual Docker command retains its existing deadline');
   assert.deepEqual(mediaTestGroups().map(group=>group.id),['canvas-core','canvas-transitions','private-runtime-references']);
   assert.throws(()=>mediaTestGroups('skip-transitions'),/Unknown media test policy/);
   const execute={policy:'full',image,sourceFiles,mounts:[],directory:dir,cleanup:name=>removed.push(name),run:args=>{
     calls.push(args);assert.deepEqual(args.slice(0,runtime.length),runtime);assert.equal(args[runtime.length],'--name');
     assert.match(args[runtime.length+1],/^bitbi-media-test-\d+-[a-f0-9-]+-(canvas-core|canvas-transitions|private-runtime-references)$/);
     assert.equal(args[runtime.length+2],image,'Every group uses the exact inspected image, never a mutable tag');
     assert.deepEqual(args.slice(runtime.length+3,runtime.length+6),['node','--input-type=module','-e']);
     // Execute the actual generated Node entry scripts. Only their media fixture
     // bodies are synthetic here; actual image/FFmpeg acceptance remains separate.
     return execFileSync(process.execPath,args.slice(runtime.length+4),{cwd:dir,encoding:'utf8'});
   }};
   const execution=executeMediaTestGroups(execute);
   assert.equal(calls.length,3);assert.equal(new Set(calls.map(args=>args[runtime.length+1])).size,3);assert.deepEqual(removed,[]);
   assert.deepEqual(fs.readFileSync(path.join(dir,'calls.log'),'utf8').trim().split('\n'),['core','transitions','private','restart','references']);
   fs.writeFileSync(archive,'synthetic archive bytes');
   const record={sha,run:'123',attempt:'1',dirty:false,sourceFiles,platform:'linux/amd64',ffmpeg:'synthetic-version',ffprobe:'synthetic-version',image,archiveDigest:hash(fs.readFileSync(archive)),...execution,tests:['two-five-clips','copy-normalize-audio','background-music-decoded','per-clip-audio-decoded','smooth-joins-decoded','audio-fit-decoded','transitions-decoded','assembly-duration-decoded','owned-frame-inspection','private-drain-poster','container-process-restart','h3-video-reference']};
   verifyMediaImage(record,expected);
   for(const patch of [{sha:'wrong'},{run:'124'},{attempt:'2'},{dirty:true},{sourceFiles:{}},{archiveDigest:'wrong'},{platform:'linux/arm64'},{tests:[]}])assert.throws(()=>verifyMediaImage({...record,...patch},expected));
   for(const missing of ['assembly-duration-decoded','owned-frame-inspection'])assert.throws(()=>verifyMediaImage({...record,tests:record.tests.filter(test=>test!==missing)},expected));
   const log=fs.readFileSync(path.join(dir,'test.log'));
   for(const groups of [undefined,[],record.testGroups.slice(0,2),[record.testGroups[0],record.testGroups[0],record.testGroups[2]],record.testGroups.toReversed()])
     assert.throws(()=>verifyMediaImage({...record,testGroups:groups},expected),/media groups/);
   for(const patch of [{status:'failed'},{image:'sha256:'+'c'.repeat(64)},{sourceDigest:'changed'},{commandDigest:'changed'},{elapsedMs:-1},{outputDigest:'d'.repeat(64)}]) {
     const bad=structuredClone(record);Object.assign(bad.testGroups[1],patch);assert.throws(()=>verifyMediaImage(bad,expected));
   }
   assert.throws(()=>verifyMediaImage({...record,testExecution:undefined},expected),/Missing fixed media group execution/);
   assert.throws(()=>verifyMediaImage({...record,testPolicy:'unknown'},expected),/Unknown media test policy/);
   for(const corrupted of [Buffer.from(''),Buffer.from(log.toString().replace('"event":"passed"','"event":"failed"')),Buffer.concat([log,Buffer.from('extra')])])
     assert.throws(()=>verifyMediaTestGroups({...record,testLogDigest:hash(corrupted)},corrupted),'A recomputed total hash cannot hide missing/failed/extra observations');
   for(const policy of ['canvas-workspace-transitions-v1','canvas-audio-fit-v1']) {
     const group=mediaTestGroups(policy);assert.equal(group.length,1);
     assert(group[0].script.includes(policy==='canvas-workspace-transitions-v1'?'testCanvasTransitions()':'testAudioFit()'));
     assert(group[0].script.includes('testPrivateMediaRunner()'));assert(group[0].script.includes('testContainerLifecycle()'));assert(!group[0].script.includes('testVideoReferences()'));
   }
   assert.throws(()=>verifyMediaImage({...record,testPolicy:'canvas-audio-fit-v1',tests:['audio-fit-decoded','private-drain-poster','container-process-restart']},expected),/verified release base/);
   fs.appendFileSync(archive,'changed');assert.throws(()=>verifyMediaImage(record,expected));
   for(const failedAt of [0,1,2]) {
     fs.writeFileSync(path.join(dir,'image.json'),JSON.stringify(record));fs.writeFileSync(archive,'previous success');
     const attempts=[],cleanup=[],failure=Object.assign(Error('synthetic invocation failure'),{code:failedAt===1?'ETIMEDOUT':'EIO',signal:failedAt===1?'SIGTERM':null,stdout:'partial group output',stderr:'failure detail'});
     assert.throws(()=>executeMediaTestGroups({...execute,cleanup:name=>cleanup.push(name),run:args=>{attempts.push(args);if(attempts.length===failedAt+1)throw failure;return execute.run(args);}}),error=>error===failure);
     assert.equal(attempts.length,failedAt+1,'Failure stops all later groups');assert.deepEqual(cleanup,[attempts.at(-1)[runtime.length+1]],'Only the failed invocation’s unique container is removed');
     assert(!fs.existsSync(path.join(dir,'image.json')),'Failed rerun cannot leave a stale success receipt');assert(!fs.existsSync(archive),'Failed rerun cannot leave an old publishable image archive');
     const partial=fs.readFileSync(path.join(dir,'test.log'));assert(partial.toString().includes('partial group output'));assert(partial.toString().includes('"event":"failed"'));
     assert.throws(()=>verifyMediaTestGroups({...record,testLogDigest:hash(partial)},partial),'A partial invocation log cannot become complete acceptance');
   }
   console.log('Private media image: fixed complete groups, actual entry scripts, unchanged resource/deadline limits, exact receipts, partial/failure cleanup and stale-success rejection passed.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}

{
 const {waitMediaState,verifyMediaEvidence}=await import('./lib/media-publication.mjs');
 const observations=[],states=['running','stopping','stopped','provisioning','running','stopped'];let now=1000;
 const read=async endpoint=>{observations.push(endpoint);return {instances:[{id:'synthetic-instance',status:{state:states.shift(),updated_at:new Date(now).toISOString()}}]};};
 const options={read,now:()=>now,pause:async ms=>{now+=ms;}};
 const stoppedBefore=await waitMediaState('synthetic-app','stopped',options);
 const running=await waitMediaState('synthetic-app','running',options);
 const completed={observedAt:new Date(now).toISOString()};
 const stoppedAfter=await waitMediaState('synthetic-app','stopped',options);
 assert.equal(observations.length,6);assert(observations.every(p=>p==='containers/applications/synthetic-app/instances'));
 for(const state of ['failed','unhealthy','unknown'])await assert.rejects(waitMediaState('app','stopped',{...options,read:async()=>({instances:[{status:{state}}]})}));
 for(const instances of [[],[{},{}]])await assert.rejects(waitMediaState('app','stopped',{...options,read:async()=>({instances})}));
 await assert.rejects(waitMediaState('app','stopped',{...options,timeout:10000,read:async()=>({instances:[{status:{state:'running'}}]})}),/bounded production/);
 const sha='a'.repeat(40),digest='b'.repeat(64),scope={sha,run:'123',attempt:'1',lifecycle:true};
 const receipt={media:{sha,sourceRun:'123',sourceAttempt:'1',imageDigest:`registry.cloudflare.com/${'c'.repeat(32)}/bitbi-private-media@sha256:${digest}`,artifact:{id:123,digest:`sha256:${digest}`}},smoke:['github','cloudflare'].map(backend=>({backend,sha,completedMs:100,outputs:Array.from({length:3},()=>({videoDigest:digest,posterDigest:digest})),...(backend==='cloudflare'?{lifecycle:{stoppedBefore,running,completed,stoppedAfter}}:{})}))};
 verifyMediaEvidence(receipt,scope);
 for(const patch of [{lifecycle:null},{lifecycle:{stoppedBefore,running,completed,stoppedAfter:{...stoppedAfter,state:'running'}}},{lifecycle:{stoppedBefore,running,completed,stoppedAfter:{...stoppedAfter,instance:'another'}}}]) {
  const bad=structuredClone(receipt);Object.assign(bad.smoke[1],patch);assert.throws(()=>verifyMediaEvidence(bad,scope));
 }
 console.log('Media stop/wake/stop: independent platform states, missing/stuck/failed instance and wrong cycle rejected.');
}

{
 const {mediaActive,activateMedia,currentMediaVersion}=await import('./lib/media-publication.mjs');
 const expected={sha:'a'.repeat(40),imageDigest:'registry/synthetic@sha256:'+'b'.repeat(64)};
 const env={CLOUDFLARE_ACCOUNT_ID:'synthetic-account'};
 const version={id:'version',annotations:{'workers/message':`bitbi-media:${expected.sha}:${expected.imageDigest}`},resources:{bindings:[{name:'MEDIA_CONTAINER',namespace_id:'namespace'},{name:'CLOUDFLARE_STREAM_API_TOKEN',type:'secret_text'},{name:'CLOUDFLARE_ACCOUNT_ID',text:env.CLOUDFLARE_ACCOUNT_ID}]}};
 const app={id:'application',account_id:env.CLOUDFLARE_ACCOUNT_ID,max_instances:1,instances:1,configuration:{image:'old-image'},durable_objects:{namespace_id:'namespace'},active_rollout_id:'current-rollout'};
 const detail={...app,configuration:{image:expected.imageDigest},version:4};delete detail.active_rollout_id;
 const rollout={id:'current-rollout',status:'completed',target_version:4,target_configuration:{image:expected.imageDigest},
  steps:[{status:'completed',step_size:{percentage:100}}],progress:{total_instances:1,updated_instances:1,version_distribution:{target_version_instances:1,current_version_instances:0,target_version_percentage:100}}};
 const instances={instances:[{id:'singleton',name:'private-media-singleton',application_id:app.id,image:expected.imageDigest,status:{state:'inactive'}}]};
 const deployment={id:'deployment',versions:[{version_id:'version',percentage:100}]};
 const fixture={
  'workers/scripts/bitbi-private-media/deployments':{deployments:[deployment]},'workers/scripts/bitbi-private-media/versions/version':version,
  'containers/applications':[app],'containers/applications/application':detail,
  'containers/applications/application/rollouts/current-rollout':rollout,'containers/applications/application/instances':instances,
 };
 const endpoints=[],read=async endpoint=>{endpoints.push(endpoint);assert(Object.hasOwn(fixture,endpoint),`Unexpected media read: ${endpoint}`);return structuredClone(fixture[endpoint]);};
 let now=0,pauses=0;
 const options={read,now:()=>now,pause:async ms=>{now+=ms;pauses++;},timeout:10000};
 // Run 35509493844: stale list configuration, completed CURRENT target, same
 // singleton assigned new bytes but inactive. This is assignment, not playback.
 const active=await mediaActive(expected,env,options);assert.equal(active.application,'application');assert.equal(active.rollout,rollout.id);assert.equal(active.assignedInstance,'singleton');assert.equal(pauses,0);
 assert(endpoints.includes('containers/applications/application/rollouts/current-rollout'));assert.equal(endpoints.filter(p=>p==='containers/applications').length,2);
 for(const fault of ['wrong-version','wrong-version-response','ambiguous-traffic','wrong-namespace','changed-limit','wrong-account','missing-preview-secret','wrong-preview-account','wrong-rollout','failed-rollout','wrong-instance','ambiguous-instance']) {
  const unsafe=async endpoint=>{const r=await read(endpoint);
   if(fault==='wrong-version'&&endpoint.includes('/versions/'))r.annotations['workers/message']='wrong';
   if(fault==='wrong-version-response'&&endpoint.includes('/versions/'))r.id='another';
   if(fault==='ambiguous-traffic'&&endpoint.endsWith('/deployments'))r.deployments[0].versions[0].percentage=50;
   if(fault==='wrong-namespace'&&Array.isArray(r))r[0].durable_objects.namespace_id='other';
   if(fault==='changed-limit'&&Array.isArray(r))r[0].max_instances=2;
   if(fault==='wrong-account'&&Array.isArray(r))r[0].account_id='other';
   if(fault==='missing-preview-secret'&&endpoint.includes('/versions/'))r.resources.bindings=r.resources.bindings.filter(b=>b.name!=='CLOUDFLARE_STREAM_API_TOKEN');
   if(fault==='wrong-preview-account'&&endpoint.includes('/versions/'))r.resources.bindings.find(b=>b.name==='CLOUDFLARE_ACCOUNT_ID').text='other-account';
   if(fault==='wrong-rollout'&&endpoint.includes('/rollouts/'))r.id='historical';
   if(fault==='failed-rollout'&&endpoint.includes('/rollouts/'))r.status='failed';
   if(fault==='wrong-instance'&&endpoint.endsWith('/instances'))r.instances[0].application_id='other';
   if(fault==='ambiguous-instance'&&endpoint.endsWith('/instances'))r.instances.push({...r.instances[0],id:'other'});
   return r;
  };
  let waited=false;
  await assert.rejects(mediaActive(expected,env,{...options,read:unsafe,pause:async()=>{waited=true;throw Error('Unexpected wait');}}));
  assert.equal(waited,false,`${fault} must fail without waiting`);
 }
 for(const fault of ['incomplete','wrong-target','partial-distribution','wrong-version','incomplete-step','missing-distribution','wrong-image','missing-instance','stale-detail']) {
  const unsafe=async endpoint=>{const r=await read(endpoint);
   if(endpoint.includes('/rollouts/')) {
    if(fault==='incomplete')r.status='progressing';
    if(fault==='wrong-target')r.target_configuration.image='other';
    if(fault==='partial-distribution')r.progress.version_distribution.target_version_percentage=50;
    if(fault==='wrong-version')r.target_version=3;
    if(fault==='incomplete-step')r.steps[0].status='running';
    if(fault==='missing-distribution')delete r.progress.version_distribution;
   }
   if(endpoint.endsWith('/instances')) {
    if(fault==='wrong-image')r.instances[0].image='old-image';
    if(fault==='missing-instance')r.instances=[];
   }
   if(fault==='stale-detail'&&endpoint==='containers/applications/application')r.configuration.image='old-image';
   return r;
  };
  const began=now;await assert.rejects(mediaActive(expected,env,{...options,read:unsafe}),/did not converge/);assert.equal(now-began,10000);
 }
 for(const fault of ['rollout','worker']) {
  let snapshots=0;
  await assert.rejects(mediaActive(expected,env,{...options,read:async endpoint=>{const r=await read(endpoint);
   if(endpoint===(fault==='rollout'?'containers/applications':'workers/scripts/bitbi-private-media/deployments')&&++snapshots===2){if(fault==='rollout')r[0].active_rollout_id='replacement';else r.deployments[0].id='replacement';}return r;
  }}),/superseded/);
 }
 // A completed historical rollout must never be searched/accepted in place of
 // a current incomplete one, even when list/detail/instance already match.
 let pending=true;
 await mediaActive(expected,env,{...options,read:async endpoint=>{const r=await read(endpoint);if(endpoint.includes('/rollouts/')&&pending)r.status='progressing';return r;},pause:async ms=>{now+=ms;pending=false;}});
 for(const count of [0,1]) {
  await mediaActive(expected,env,{...options,read:async endpoint=>{const r=await read(endpoint);
   if(endpoint==='containers/applications'){delete r[0].active_rollout_id;r[0].configuration.image=expected.imageDigest;r[0].instances=count;}
   if(endpoint==='containers/applications/application')r.instances=count;
   if(endpoint.endsWith('/instances')&&!count)r.instances=[];
   assert(!endpoint.includes('/rollouts/'),'First creation must not search past rollouts');return r;
  }});
 }
 await assert.rejects(mediaActive(expected,env,{...options,read:async endpoint=>{const r=await read(endpoint);
  if(endpoint==='containers/applications')delete r[0].active_rollout_id;
  assert(!endpoint.includes('/rollouts/'),'Missing current pointer cannot use historical success');return r;
 }}),/did not converge/);
 assert.deepEqual(await currentMediaVersion(async()=>{throw Error('Cloudflare read failed (404)');}),{});
 assert.deepEqual(await currentMediaVersion(async()=>({deployments:[]})),{});
 for(const code of [401,403,429,500])await assert.rejects(currentMediaVersion(async()=>{throw Error(`Cloudflare read failed (${code})`);}));
 assert.equal((await currentMediaVersion(read)).id,'version');
 await assert.rejects(currentMediaVersion(async endpoint=>{if(endpoint.endsWith('/deployments'))return {deployments:[{versions:[{version_id:'missing',percentage:100}]}]};throw Error('Cloudflare read failed (404)');}));
 const actions=[];await activateMedia(expected,{currentVersion:version,deploy:async()=>actions.push('deploy'),verify:async()=>actions.push('verify')});assert.deepEqual(actions,['verify']);
 actions.length=0;await activateMedia(expected,{currentVersion:{},deploy:async()=>actions.push('deploy'),verify:async()=>actions.push('verify')});assert.deepEqual(actions,['deploy','verify']);
 await assert.rejects(activateMedia(expected,{currentVersion:version,deploy:async()=>{},verify:async()=>{throw Error('not converged');}}),/not converged/);
 console.log('Container rollout: observed stale-list success, current target/distribution/assignment, bounded convergence, first creation, supersession and partial-deploy resume controls passed.');
}

{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const {advanceBackend,verifyAiActivation,activateAuthVersion}=await import('./lib/backend-publication.mjs');
 const plan=createReleasePlanFromRepo(repoRoot,{files:['js/shared/grok-text-contract.mjs','workers/ai/src/routes/text.js','workers/ai/src/lib/grok-chat.js','workers/auth/src/routes/canvas.js','js/pages/canvas/main.js']});
 assert(backendContinuationSupported(plan));assert(plan.workerDeploys.some(w=>w.worker==='ai'));assert(plan.workerDeploys.some(w=>w.worker==='auth'));
 const sha='a'.repeat(40),previousMedia='b'.repeat(40),id='12345678-1234-1234-1234-123456789abc';
 const receipt={sha,version:id,deployment:'deployment-ai'};
 const version={annotations:{'workers/message':`bitbi-ai:${sha}`},resources:{bindings:[{name:'AI',type:'ai'},{name:'SERVICE_AUTH_REPLAY',type:'durable_object_namespace'},{name:'AI_SERVICE_AUTH_SECRET',type:'secret_text'},{name:'ENABLE_GROK_4_6',text:'true'}]}};
 const deployment={id:receipt.deployment,versions:[{version_id:id,percentage:100}]};
 const read=async endpoint=>endpoint.endsWith('/deployments')?{deployments:[deployment]}:version;
 await verifyAiActivation(receipt,sha,read);
 for(const invalid of [{...receipt,sha:previousMedia},{...receipt,version:'wrong'},{...receipt,deployment:'stale'}])await assert.rejects(verifyAiActivation(invalid,sha,read));
 for(const failure of [null,'ai']) {
   const order=[];
   const operation=advanceBackend({sha,pending:[],activeVersion:{},assertCurrent:async()=>{},assertSchema:async()=>order.push('schema'),prepareAi:async()=>{order.push('ai');if(failure)throw Error('AI activation failed');},deploy:async()=>order.push('auth'),readActive:async()=>order.push('verify-auth')});
   if(failure){await assert.rejects(operation);assert.deepEqual(order,['schema','ai']);}else{await operation;assert.deepEqual(order,['schema','ai','auth','verify-auth']);}
 }
 const commands=[];await activateAuthVersion({sha,mediaSourceSha:previousMedia,secretFile:'/private/fixture.json',assertCurrent:async()=>{},command:args=>{commands.push(args);return `Worker Version ID: ${id}`;}});
 assert(commands[0].includes(`PRIVATE_MEDIA_SOURCE_SHA:${previousMedia}`));assert(!commands[0].includes(`PRIVATE_MEDIA_SOURCE_SHA:${sha}`));
}

// The additive Canvas lifecycle uses the existing ordered backend continuation.
{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const files=['workers/ai/src/index.js','workers/ai/src/lib/validate.js','workers/ai/src/lib/responses.js','workers/ai/src/routes/image.js','workers/ai/src/lib/invoke-ai.js','workers/shared/gpt-image-25.mjs','js/shared/gpt-image-25-contract.mjs','js/shared/gpt-image-25-pricing.mjs','js/shared/ai-model-pricing.mjs','workers/auth/src/lib/gpt-image-25-sources.js','workers/auth/src/routes/ai/images-write.js','js/pages/generate-lab/main.js'];
 const plan=createReleasePlanFromRepo(repoRoot,{files});
 assert(backendContinuationSupported(plan));
 assert.deepEqual(plan.workerDeploys.map(w=>w.worker),['ai','auth']);
 assert.deepEqual(plan.deploySteps.map(s=>s.id),['ai-worker','auth-worker','static-site']);
 assert.deepEqual(plan.schemaApplies,[]);assert.deepEqual(plan.impacts.uncategorizedFiles,[]);
 for(const file of ['workers/shared/gpt-image-25.mjs','js/shared/gpt-image-25-contract.mjs'])assert.deepEqual(createReleasePlanFromRepo(repoRoot,{files:[file]}).workerDeploys.map(w=>w.worker),['ai','auth']);
 for(const file of ['js/shared/gpt-image-25-pricing.mjs','js/shared/ai-model-pricing.mjs'])assert.deepEqual(createReleasePlanFromRepo(repoRoot,{files:[file]}).workerDeploys.map(w=>w.worker),['auth']);
 for(const file of ['workers/ai/wrangler.jsonc','workers/ai/src/routes/unreviewed-image.js'])assert(!backendContinuationSupported(createReleasePlanFromRepo(repoRoot,{files:[...files,file]})));
 console.log('GPT Image 2.5: mapped provider/contracts; existing AI → Auth → static continuation; no migration/media; unknown/config denial retained.');
}

// The additive Canvas lifecycle uses the existing ordered backend continuation.
{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const files=['workers/auth/migrations/0090_add_canvas_private_outputs.sql','config/release-compat.json','workers/auth/src/lib/canvas-media-storage.js','workers/auth/src/routes/canvas.js','workers/ai/src/lib/invoke-ai.js','js/shared/grok-imagine-image-2-pricing.mjs','js/pages/canvas/main.js'];
 const plan=createReleasePlanFromRepo(repoRoot,{files});
 assert(backendContinuationSupported(plan));
 assert.deepEqual(plan.workerDeploys.map(w=>w.worker),['ai','auth']);
 assert.equal(plan.schemaApplies[0].latestMigration,JSON.parse(fs.readFileSync(path.join(repoRoot,'config/release-compat.json'))).release.schemaCheckpoints.auth.latest);
 assert(!plan.workerDeploys.some(w=>w.worker==='media'));
 assert(!backendContinuationSupported(createReleasePlanFromRepo(repoRoot,{files:[...files,'workers/ai/wrangler.jsonc']})));
 console.log('Canvas private outputs: additive schema, existing AI → Auth continuation, unchanged media and unreviewed config denial passed.');
}

{
 const {ensurePrivateVideoLogging}=await import('./lib/backend-publication.mjs');
 const initial={logpush:false,tags:['retained'],observability:{enabled:true,logs:{enabled:true,invocation_logs:true,persist:true},traces:{enabled:false}}};
 let state=structuredClone(initial),writes=0;
 const read=async()=>structuredClone(state),patch=async body=>{writes++;assert.deepEqual(Object.keys(body),['observability']);state.observability=body.observability;};
 await ensurePrivateVideoLogging({read,patch});assert.equal(writes,1);assert.equal(state.observability.logs.invocation_logs,false);
 await ensurePrivateVideoLogging({read,patch});assert.equal(writes,1,'Already-safe settings are not rewritten');
 await ensurePrivateVideoLogging({read,verifyOnly:true});
 await assert.rejects(ensurePrivateVideoLogging({read:async()=>initial,verifyOnly:true}),/logging remains enabled/);
 await assert.rejects(ensurePrivateVideoLogging({read:async()=>initial,patch:async()=>{throw Error('denied');}}),/denied/);
 await assert.rejects(ensurePrivateVideoLogging({read:async()=>initial,patch:async()=>{}}),/logging remains enabled/);
 console.log('Private video upload privacy: pre-activation readback, no-op reuse, denied/ineffective update and final receipt guard passed.');
}

// The H3 task adapter extends the reviewed AI service only; no media image or schema change.
{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const plan=createReleasePlanFromRepo(repoRoot,{files:['workers/ai/src/routes/video-task.js','workers/ai/src/lib/invoke-ai-video.js','workers/auth/src/lib/minimax-h3-callback.js','workers/auth/src/routes/ai/video-generate.js','js/shared/minimax-h3.mjs','js/pages/generate-lab/main.js']});
 assert(backendContinuationSupported(plan));assert.deepEqual(plan.workerDeploys.map(w=>w.worker),['ai','auth']);assert.equal(plan.schemaApplies.length,0);
 assert(!backendContinuationSupported(createReleasePlanFromRepo(repoRoot,{files:[...plan.changedFiles,'workers/ai/src/routes/unknown.js']})));
 const rest=createReleasePlanFromRepo(repoRoot,{files:['workers/auth/src/lib/h3-provider-result.js','workers/auth/src/lib/member-generation-jobs.js','config/release-compat.json','.github/workflows/static.yml','scripts/test-pages-candidate.mjs','scripts/test-release-plan.mjs','tests/workers.spec.js','tests/helpers/member-generation-control.mjs','tests/helpers/q2-runtime/environment.mjs']});
 assert(backendContinuationSupported(rest));assert.deepEqual(rest.workerDeploys.map(w=>w.worker),['auth']);
 assert.equal(rest.schemaApplies.length,0);assert.equal(rest.impacts.static.required,false);
 assert(rest.manualPrerequisites.required.some(p=>p.worker==='auth'&&p.kind==='secret'&&p.name==='H3_CLOUDFLARE_API_TOKEN'));
}

{
 const {mediaSmoke,mediaEvidenceRun}=await import('./lib/media-publication.mjs');
 const originalFetch=globalThis.fetch,keys=['REPAIR_SOURCE_SHA','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID'];
 const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]])),calls=[];let reads=0;
 try {
  process.env.REPAIR_SOURCE_SHA='a'.repeat(40);process.env.CLOUDFLARE_API_TOKEN='synthetic';process.env.CLOUDFLARE_ACCOUNT_ID='c'.repeat(32);
  globalThis.fetch=async(url,init={})=>{
   if(String(url).endsWith('/instances')){reads++;return Response.json({success:true,result:{instances:[{id:'instance',status:{state:reads===1?'inactive':'running',exit_code:0}}]}});}
   assert.equal(url,'https://bitbi.ai/api/internal/homepage/hero-videos/private-media/smoke');
   const body=JSON.parse(init.body);calls.push(body);assert.equal(body.fixtureSha,'a'.repeat(40));assert.equal(body.sha,'b'.repeat(40));
   if(body.action==='preflight')return Response.json({ok:true,data:{ready:true,admission:'private-media-smoke-v1',sha:body.sha,backend:body.backend}});
   return Response.json({ok:true,data:{sha:body.sha,backend:body.backend,...(body.action==='retry-reference'?{accepted:true}:{ready:false,failed:true,code:'media_smoke_reference_terminal'})}});
  };
  const diagnostics=[];
  await assert.rejects(mediaSmoke({sha:'b'.repeat(40),plan:{changedFiles:[]}},'synthetic',{application:'app'},{record:d=>diagnostics.push(d)}),/media_smoke_reference_terminal/);
  assert.deepEqual(calls.map(c=>c.action),['preflight','preflight','retry-reference','result'],'Terminal failure exits immediately, no reseeding or polling');
  assert.deepEqual(diagnostics,[{operation:'private-media-smoke',action:'result',backend:'github',status:200,code:'media_smoke_reference_terminal'}]);
  assert.deepEqual(mediaEvidenceRun({REPAIR_SOURCE_SHA:'old',GITHUB_RUN_ID:'new-run',GITHUB_RUN_ATTEMPT:'2',CANDIDATE_RUN:'old-run',CANDIDATE_ATTEMPT:'1'}),{run:'new-run',attempt:'2'});
 }finally{globalThis.fetch=originalFetch;for(const k of keys)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}
 console.log('Repair smoke: exact existing fixture, no reseeding, terminal fail-fast and fresh image run/attempt passed.');
}

// Exercise protected route admission through the actual release caller. Only
// read-only preflight may wait; arbitrary payloads never become diagnostics.
{
 const {mediaSmoke}=await import('./lib/media-publication.mjs');
 const {handlePrivateMediaService}=await import('../workers/auth/src/routes/private-media-service.js');
 const {PRIVATE_MEDIA_SMOKE_ERROR_CODES}=await import('../workers/auth/src/lib/private-media-smoke.js');
 const originalFetch=globalThis.fetch,keys=['REPAIR_SOURCE_SHA','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID'];
 const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 const sha='b'.repeat(40),secret='test-sensitive-secret-fixture-only',sensitive='test-private-url-token-body-sentinel';
 const route=(body,envSha=sha)=>handlePrivateMediaService({method:'POST',pathname:'/api/internal/homepage/hero-videos/private-media/smoke',
   request:new Request('https://bitbi.ai/api/internal/homepage/hero-videos/private-media/smoke',{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify(body)}),
   env:{PRIVATE_MEDIA_SOURCE_SHA:envSha,PRIVATE_MEDIA_PROCESSOR_SECRET:secret,
     DB:{prepare(){assert.fail('Preflight must not read or mutate D1');}},USER_IMAGES:{get(){assert.fail('Preflight must not read R2');},head(){assert.fail('Preflight must not read R2');}},
     PRIVATE_MEDIA_PROCESSOR:{fetch(){assert.fail('Preflight must not wake or verify the processor');}}}});
 const exercise=async(reply,{repair=false,persist=false}={})=>{
   if(repair)process.env.REPAIR_SOURCE_SHA='a'.repeat(40);else delete process.env.REPAIR_SOURCE_SHA;
   let time=0;const calls=[],diagnostics=[],pauses=[];
   const request=async(url,init)=>{
     assert.equal(url,'https://bitbi.ai/api/internal/homepage/hero-videos/private-media/smoke');
     assert.equal(init.method,'POST');assert.equal(init.redirect,'error');
     const body=JSON.parse(init.body);calls.push(body);
     return reply(body,calls.length);
   };
   let failure;
   try {await mediaSmoke({sha,plan:{changedFiles:[]}},secret,{application:'app'},
     {request,now:()=>time,pause:async ms=>{pauses.push(ms);time+=ms;},...(persist?{}:{record:d=>diagnostics.push(d)})});}
   catch(error){failure=error;}
   assert(failure,'The synthetic failing branch must stop publication');
   assert(!JSON.stringify({diagnostics,message:failure.message}).includes(secret));
   assert(!JSON.stringify({diagnostics,message:failure.message}).includes(sensitive));
   return {calls,diagnostics,pauses,time,failure};
 };
 try {
  process.env.CLOUDFLARE_API_TOKEN='synthetic';process.env.CLOUDFLARE_ACCOUNT_ID='c'.repeat(32);
  globalThis.fetch=async url=>{
   assert(String(url).endsWith('/instances'),'No unmocked network call');
   return Response.json({success:true,result:{instances:[{id:'instance',status:{state:'inactive',exit_code:0}}]}});
  };
  for(const first of ['source','legacy']) {
   const result=await exercise((body,n)=>body.action==='preflight'
     ? n===1?(first==='source'?route(body,'a'.repeat(40)):Response.json({ok:false,code:'media_service_unavailable',message:sensitive},{status:409})):route(body)
     :Response.json({ok:false,code:'media_smoke_output_invalid',message:sensitive},{status:409}));
   assert.deepEqual(result.calls.map(c=>[c.action,c.backend]),[['preflight','github'],['preflight','github'],['preflight','cloudflare'],['start','github']]);
   assert.deepEqual(result.pauses,[5000]);
   assert.equal(result.diagnostics[0].code,first==='source'?'media_smoke_source_mismatch':'media_service_unavailable');
   assert.equal(result.diagnostics.at(-1).code,'media_smoke_output_invalid');
  }
  for(const code of ['media_smoke_source_mismatch','media_service_unavailable']) {
   const result=await exercise(()=>Response.json({ok:false,code,message:sensitive},{status:409}));
   assert.equal(result.time,120000);assert.equal(result.calls.length,24);assert(result.calls.every(c=>c.action==='preflight'));
   assert.deepEqual(result.pauses,Array(24).fill(5000));
   assert.deepEqual(result.diagnostics.at(-1),{operation:'private-media-smoke',action:'preflight',backend:'github',status:null,code:'media_smoke_source_not_ready',lastCode:code});
  }
  const failures=[
   [body=>route({...body,fixture:btoa('not-media')}),'media_smoke_fixture_invalid'],
   [()=>Response.json({ok:false,code:'processor_auth_failed',message:sensitive},{status:403}),'processor_auth_failed'],
   [()=>Response.json({ok:false,code:'media_service_unavailable'},{status:503}),'media_service_unavailable'],
   [()=>Response.json({ok:false,code:'media_smoke_source_mismatch'},{status:500}),'media_smoke_source_mismatch'],
   [()=>new Response(sensitive,{status:409}),'media_smoke_response_invalid'],
   [()=>{throw Error(sensitive);},'media_smoke_transport_failed'],
   [()=>Response.json({ok:false,code:sensitive,message:sensitive},{status:409}),'media_smoke_failed'],
   [body=>Response.json({ok:true,data:{ready:true,sha,backend:body.backend}}),'media_smoke_response_invalid'],
   [body=>Response.json({ok:true,data:{ready:true,admission:'wrong',sha,backend:body.backend}}),'media_smoke_response_invalid'],
   [body=>Response.json({ok:true,data:{ready:true,admission:'private-media-smoke-v1',sha:'a'.repeat(40),backend:body.backend}}),'media_smoke_response_invalid'],
   [()=>Response.json({ok:true,data:{ready:true,admission:'private-media-smoke-v1',sha,backend:'cloudflare'}}),'media_smoke_response_invalid'],
  ];
  for(const [reply,code]of failures) {
   const result=await exercise(reply);assert.equal(result.calls.length,1);assert.deepEqual(result.pauses,[]);assert.equal(result.diagnostics[0].code,code);
  }
  for(const code of PRIVATE_MEDIA_SMOKE_ERROR_CODES) {
   const result=await exercise(body=>body.action==='preflight'?route(body):Response.json({ok:false,code,message:sensitive},{status:409}));
   assert.deepEqual(result.calls.map(c=>c.action),['preflight','preflight','start']);assert.deepEqual(result.pauses,[]);
   assert.equal(result.diagnostics.at(-1).code,code,'Every fixed Worker code survives the caller, but start never retries');
  }
  const repair=await exercise(body=>body.action==='preflight'?route(body):Response.json({ok:false,code:'media_smoke_source_mismatch'},{status:409}),{repair:true});
  assert.deepEqual(repair.calls.map(c=>c.action),['preflight','preflight','retry-reference']);assert.deepEqual(repair.pauses,[]);
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-smoke-diagnostic-')),cwd=process.cwd(),consoleError=console.error,logs=[];
  try {
   fs.mkdirSync(path.join(temp,'tests/fixtures/media'),{recursive:true});
   for(const file of ['canvas-end-frame.mp4','h3-overrun.mp4'])fs.copyFileSync(path.join(repoRoot,'tests/fixtures/media',file),path.join(temp,'tests/fixtures/media',file));
   process.chdir(temp);console.error=value=>logs.push(value);
   const result=await exercise(()=>Response.json({ok:false,code:sensitive,message:sensitive},{status:409}),{persist:true});
   assert.equal(result.calls.length,1);
   const records=fs.readFileSync('test-results/backend-diagnostics.jsonl','utf8');
   assert.deepEqual(JSON.parse(records),{operation:'private-media-smoke',action:'preflight',backend:'github',status:409,code:'media_smoke_failed'});
   assert(!records.includes(sensitive));assert(!records.includes(secret));assert.equal(logs.length,1);assert(!logs[0].includes(sensitive));
  }finally{process.chdir(cwd);console.error=consoleError;fs.rmSync(temp,{recursive:true,force:true});}
 }finally{globalThis.fetch=originalFetch;for(const k of keys)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}
 console.log('Protected smoke admission: actual route, both backends before mutation, bounded source/legacy convergence, strict failure/redaction and persisted diagnostics passed.');
}

{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const files=['workers/auth/migrations/0094_model_pricing.sql','config/release-compat.json','workers/auth/src/lib/model-tariffs.js','workers/auth/src/routes/model-pricing.js','js/shared/model-tariff.mjs','js/shared/model-pricing-catalog.mjs','js/pages/admin/model-pricing.js'];
 const plan=createReleasePlanFromRepo(repoRoot,{files});
 assert(backendContinuationSupported(plan));assert.deepEqual(plan.workerDeploys.map(w=>w.worker),['ai','auth']);assert.equal(plan.schemaApplies[0].latestMigration,JSON.parse(fs.readFileSync(path.join(repoRoot,'config/release-compat.json'))).release.schemaCheckpoints.auth.latest);
 assert(!plan.workerDeploys.some(w=>w.worker==='media'));
 assert.equal(plan.deploySteps[0].type,'schema-checkpoint');assert.equal(plan.deploySteps.at(-1).type,'static');
 console.log('Pricing: additive 0094 before AI/Auth and exact static artifact; unchanged media excluded.');
}

{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const files=['js/shared/appearance-contract.js','workers/auth/src/lib/appearance-settings.js','workers/auth/src/routes/appearance.js','js/shared/appearance.js','admin/index.html','css/base/appearance.css'];
 const plan=createReleasePlanFromRepo(repoRoot,{files});
 assert(backendContinuationSupported(plan));
 assert.deepEqual(plan.workerDeploys.map(w=>w.worker),['auth']);
 assert.deepEqual(plan.schemaApplies,[]);
 assert.deepEqual(plan.deploySteps.map(s=>s.id),['auth-worker','static-site']);
 assert.deepEqual(plan.impacts.uncategorizedFiles,[]);
 console.log('Appearance: existing app_settings; Auth before exact static artifact; AI/media and pricing schema unchanged.');
}

{
 const {backendContinuationSupported}=await import('./lib/backend-continuation.mjs');
 const files=['workers/ai/src/routes/music.js','workers/ai/src/lib/invoke-ai.js','workers/auth/src/routes/ai/music-generate.js','workers/auth/src/lib/canvas-contributors.js','js/shared/member-music-contract.mjs','js/shared/member-music-controls.js','js/pages/assets-manager/main.js'];
 const plan=createReleasePlanFromRepo(repoRoot,{files});
 assert(backendContinuationSupported(plan));assert.deepEqual(plan.workerDeploys.map(w=>w.worker),['ai','auth']);
 assert.deepEqual(plan.schemaApplies,[]);assert.equal(plan.deploySteps.at(-1).type,'static');
 for(const extra of ['workers/ai/wrangler.jsonc','workers/ai/src/routes/unknown.js','workers/contact/src/unreviewed.js'])assert(!backendContinuationSupported(createReleasePlanFromRepo(repoRoot,{files:[...files,extra]})));
 console.log('Member music: reviewed AI route then Auth then exact frontend; no schema/media or broader continuation.');
}

{
 const {captureImageDeliveryRecovery,verifyImageDeliveryRecovery,verifyImageDeliveryEvidence,decodeImageDeliveryOriginal,IMAGE_DELIVERY_INCIDENTS,IMAGE_DELIVERY_ACCEPTANCE_MS}=await import('./lib/image-delivery-acceptance.mjs');
 const {BITBI_GENERATION_TIMEOUT_MS}=await import('../js/shared/generation-timeout.mjs');
 const {IMAGE_DELIVERY_ATTEMPTS}=await import('../workers/auth/src/lib/image-delivery-recovery.js');
 const {createHash}=await import('node:crypto');const digest=v=>createHash('sha256').update(v).digest('hex');
 assert.deepEqual(IMAGE_DELIVERY_INCIDENTS.map(r=>r.id),['6779ba33ae9043a715c68940387a2edf','404b60bbdd0863323a5db28124850515']);
 assert(JSON.parse(fs.readFileSync('workers/auth/wrangler.jsonc')).triggers.crons.includes('*/5 * * * *'));
 assert.equal(IMAGE_DELIVERY_ACCEPTANCE_MS,5*60_000+IMAGE_DELIVERY_ATTEMPTS*BITBI_GENERATION_TIMEOUT_MS+2*60_000+2*60_000);
 const objects=new Map(),owner='synthetic-owner';
 const fixtures=IMAGE_DELIVERY_INCIDENTS.map(({id,model},index)=>{
  const prefix=`users/${owner}/generation-jobs/${id}/`,key=prefix+'provider-ai-0.json';
  const receipt={key,fingerprint:String(index+1).repeat(64),correlationId:String(index+3).repeat(32)};
  const original=fs.readFileSync(path.join(repoRoot,'tests/fixtures/media/member-image.png')),raw=Buffer.from(JSON.stringify({kind:'response',status:200,body:Buffer.from(JSON.stringify({state:'Completed',result:{image:`https://provider.example/${id}`}})).toString('base64')}));
  const base={id,user_id:owner,usage_attempt_id:`synthetic-attempt-${index}`,media_type:'image',input_r2_key:prefix+'input.json',asset_id:id,status:'outcome_unknown',attempt_count:8,provider_receipts_json:JSON.stringify({'ai-0':receipt}),billing_status:'released',reservation_released_at:'2026-09-22T11:10:00Z',debits:0};
  const saved={...base,status:'succeeded',attempt_count:9,result_r2_key:prefix+'result.json',provider_receipts_json:JSON.stringify({'ai-0':{...receipt,delivery:{status:'saved',billing:'released_no_debit',attempts:1}}}),metadata_json:JSON.stringify({image_delivery_reconciliation:{receiptSha256:digest(raw),creditsCharged:0}})};
  const asset={id,user_id:owner,r2_key:`users/${owner}/folders/default/${id}.png`,size_bytes:original.length};
  objects.set(key,raw);objects.set(base.input_r2_key,Buffer.from(JSON.stringify({model})));objects.set(asset.r2_key,original);
  objects.set(saved.result_r2_key,Buffer.from(JSON.stringify({billing:{credits_charged:0,billing_status:'released_no_debit'},data:{asset:{id},imageBase64:original.toString('base64')}})));
  return {base,saved,asset,receipt};
 });
 const object=async key=>{assert(objects.has(key),'Missing authenticated R2 object');return objects.get(key);};
 const capture=(rows,reader=object)=>captureImageDeliveryRecovery(async(sql,params)=>{
  assert(sql.endsWith('WHERE j.id IN (?,?)'));assert.deepEqual(params,IMAGE_DELIVERY_INCIDENTS.map(r=>r.id));return rows;
 },reader);
 const targets=await capture(fixtures.map(f=>f.base));
 for(const rows of [[],[fixtures[0].base],[fixtures[0].base,fixtures[0].base],fixtures.map(f=>({...f.base,id:'unrelated'}))])await assert.rejects(capture(rows),/Both exact/);
 await assert.rejects(capture(fixtures.map(f=>f.base),async key=>key.endsWith('/input.json')?Buffer.from('{"model":"unrelated"}'):object(key)),/Wrong incident model/);
 await assert.rejects(capture(fixtures.map(f=>f.base),async key=>key.endsWith('provider-ai-0.json')?Buffer.from('{"kind":"response","status":400}'):object(key)),/authenticated completed/);
 await assert.rejects(capture(fixtures.map(f=>f.base),async()=>{throw Error('R2 denied');}),/R2 denied/);
 const execute=async({rows=fixtures.map(f=>f.saved),reader=object,inputs=targets,current=async()=>{},resolveRows,hidden=false}={})=>{
  let elapsed=0,pauses=0;
  const result=await verifyImageDeliveryRecovery(inputs,{current,object:reader,now:()=>elapsed,pause:async ms=>{elapsed+=ms;pauses++;},query:async(sql,params)=>{
   assert(/^SELECT\b/.test(sql),'Acceptance must remain read-only');
   if(sql.startsWith('SELECT id FROM member_generation_unready_assets'))return hidden?[{id:params[0]}]:[];
   if(sql.startsWith('SELECT id,user_id')){
    assert.equal(params[1],owner);
    const assets=fixtures.map(f=>f.asset);
    // Execute the acceptance SQL against the migrated column contract: there
    // are no width/height columns. The former query fails this real SQL caller.
    return JSON.parse(execFileSync('python3',['-I','-c',`import sqlite3,json,sys
c=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row
c.execute('CREATE TABLE ai_images(id TEXT,user_id TEXT,r2_key TEXT,size_bytes INTEGER)')
for a in json.loads(sys.argv[2]):c.execute('INSERT INTO ai_images VALUES(?,?,?,?)',(a['id'],a['user_id'],a['r2_key'],a['size_bytes']))
print(json.dumps([dict(r) for r in c.execute(sys.argv[1],json.loads(sys.argv[3]))]))`,sql,JSON.stringify(assets),JSON.stringify(params)],{encoding:'utf8'}));
   }
   return (resolveRows?resolveRows(elapsed):rows).filter(row=>row.id===params[0]);
  }});
  return {result,elapsed,pauses};
 };
 const initial=await execute();assert.equal(initial.pauses,0);verifyImageDeliveryEvidence(initial.result);
 const raster=await decodeImageDeliveryOriginal(objects.get(fixtures[0].asset.r2_key));
 assert.deepEqual(initial.result.map(r=>({width:r.width,height:r.height})),[raster,raster]);
 for(const invalid of [Buffer.from('not an image'),objects.get(fixtures[0].asset.r2_key).subarray(0,40)])await assert.rejects(decodeImageDeliveryOriginal(invalid),/does not decode/);
 for(const results of [undefined,[],[initial.result[0]],[initial.result[0],initial.result[0]],initial.result.map(r=>({...r,job:'other'}))])assert.throws(()=>verifyImageDeliveryEvidence(results));
 for(const key of ['receiptSha256','assetSha256','resultSha256'])assert.throws(()=>verifyImageDeliveryEvidence(initial.result.map(r=>({...r,[key]:null}))));
 for(const patch of [{status:'failed'},{status:'outcome_unknown'},{debits:1},{billing_status:'finalized'},{user_id:'foreign'},{usage_attempt_id:'changed'},{error_code:'generation_asset_removed'},{asset_id:'different'},{attempt_count:12},{result_r2_key:'foreign'},{metadata_json:'{}'}])await assert.rejects(execute({rows:[{...fixtures[0].saved,...patch},fixtures[1].saved]}));
 await assert.rejects(execute({inputs:[]}),/Both exact/);
 await assert.rejects(execute({hidden:true}),/unfinished-asset guard/);
 await assert.rejects(execute({reader:async key=>key.endsWith('provider-ai-0.json')?Buffer.from('changed'):object(key)}));
 await assert.rejects(execute({reader:async key=>key.endsWith('input.json')?Buffer.from('changed'):object(key)}),/Recovery input changed/);
 await assert.rejects(execute({reader:async key=>key===fixtures[1].saved.result_r2_key?object(fixtures[0].saved.result_r2_key):object(key)}));
 await assert.rejects(execute({reader:async key=>key===fixtures[1].asset.r2_key?Buffer.from('wrong original'):object(key)}));
 await assert.rejects(execute({current:async()=>{throw Error('Superseded');}}),/Superseded/);
 const completedTargets=await capture(fixtures.map(f=>f.saved));assert.deepEqual(completedTargets.map(t=>t.attempts),[8,8]);
 assert.equal((await execute({inputs:completedTargets})).pauses,0,'Already recovered replay must not await cron or change billing');
 const partial=await capture([fixtures[0].saved,{...fixtures[1].saved,status:'processing'}]);assert.deepEqual(partial.map(t=>t.attempts),[8,8]);
 // Completion after the next cron plus processing (beyond the old 180s) passes.
 const delayed=await execute({resolveRows:elapsed=>fixtures.map((f,i)=>elapsed<(5*60_000+(i+1)*30_000)?f.base:f.saved)});
 assert.equal(delayed.elapsed,6*60_000);assert.equal(delayed.result.length,2);
 const lastAttempt=await execute({resolveRows:elapsed=>fixtures.map(f=>elapsed<IMAGE_DELIVERY_ACCEPTANCE_MS-10_000?f.base:f.saved)});
 assert.equal(lastAttempt.elapsed,IMAGE_DELIVERY_ACCEPTANCE_MS-10_000);
 await assert.rejects(execute({resolveRows:elapsed=>fixtures.map(f=>elapsed<=IMAGE_DELIVERY_ACCEPTANCE_MS?f.base:f.saved)}),/deadline/);
 let terminalPauses=0;
 await assert.rejects(verifyImageDeliveryRecovery(targets,{object,current:async()=>{},pause:async()=>{terminalPauses++;},query:async(sql,[id])=>[id===fixtures[0].base.id?fixtures[0].base:{...fixtures[1].base,status:'failed'}]}),/terminal/);
 assert.equal(terminalPauses,0,'Terminal second job must fail while first is still pending');
 console.log('Released image acceptance: BOTH exact incidents, authenticated input/result/original, terminal failure, 5-minute cron + processing, absolute deadline, owner/billing/replay and receipt completeness passed.');
}

{
 const {backendD1Diagnostic,findImageDeliveryActivation,verifyImageAcceptanceReceipt}=await import('./lib/backend-publication.mjs');
 assert.deepEqual(backendD1Diagnostic(400,{errors:[{code:7500,message:'no such column: width at offset 36: SQLITE_ERROR private-input'}]}),{http:400,codes:[7500],category:'sql'});
 for(const http of [401,403])assert.equal(backendD1Diagnostic(http,{errors:[{code:9109,message:'private-token'}]}).category,'authorization');
 assert.equal(backendD1Diagnostic(500,null).category,'service');assert.equal(backendD1Diagnostic(429,{}).category,'rate_limit');
 const sanitized=JSON.stringify(backendD1Diagnostic(400,{errors:Array.from({length:20},()=>({code:7500,message:'private signed-url prompt token'}))}));
 assert(!/private|prompt|token|signed/.test(sanitized));assert.equal(JSON.parse(sanitized).codes.length,8);
 const sha='a'.repeat(40),publicationSha='b'.repeat(40),base='c'.repeat(40),t='2026-09-22T15:48:00Z';
 const context={sha,base,publicationSha,runId:'101',attempt:'1'},publication={runId:'303',attempt:'1'};
 const states=['bitbi-auth','bitbi-ai'].map(worker=>({worker,version:{id:worker+'-version',annotations:{'workers/message':`${worker}:${sha}`}},deployment:{id:worker+'-deployment',created_on:t,versions:[{version_id:worker+'-version',percentage:100}]}}));
 const prior={d:{id:7,sha,environment:'cloudflare-static-production',task:'deploy'},run:{id:202,run_attempt:1,repository:{full_name:'bitbiai/Bitbi'},head_repository:{full_name:'bitbiai/Bitbi'},path:'.github/workflows/static.yml',head_branch:'main',head_sha:sha,event:'workflow_dispatch',status:'completed',conclusion:'failure'},job:{id:8,run_id:202,run_attempt:1,name:'deploy',head_sha:sha,status:'completed',conclusion:'failure',steps:[{name:'Validate candidate references before backend publication',status:'completed',conclusion:'success'},{name:'Apply verified candidate backend prerequisites',status:'completed',conclusion:'failure',started_at:'2026-09-22T15:47:00Z',completed_at:'2026-09-22T15:49:00Z'},{name:'Preserve backend activation evidence',status:'completed',conclusion:'skipped'}]}};
 const probe=async(mutator=()=>{})=>{const data=structuredClone(prior),active=structuredClone(states);mutator(data,active);return findImageDeliveryActivation(context,active,{read:async endpoint=>{
  if(endpoint.startsWith('deployments?'))return data.d?[data.d]:[];
  if(endpoint==='deployments/7/statuses')return [{state:'failure',log_url:'https://github.com/bitbiai/Bitbi/actions/runs/202/job/8'}];
  if(endpoint==='actions/jobs/8')return data.job;if(endpoint==='actions/runs/202')return data.run;throw Error('Unexpected platform read');
 }});};
 const activation=await probe();assert.equal(activation.run,'202');assert.equal(activation.authorization,7);
 for(const mutate of [d=>d.d=null,d=>d.d.environment='unprotected',d=>d.run.head_repository.full_name='foreign/repo',d=>d.run.head_sha=publicationSha,d=>d.run.run_attempt=2,d=>d.job.steps[1].conclusion='success',d=>d.job.steps[2].conclusion='success',(d,a)=>a[0].deployment.created_on='2026-09-22T14:00:00Z',(d,a)=>a[1].version.annotations['workers/message']='bitbi-ai:wrong',(d,a)=>a[0].deployment.versions[0].percentage=50])await assert.rejects(probe(mutate));
 const imageDelivery=['6779ba33ae9043a715c68940387a2edf','404b60bbdd0863323a5db28124850515'].map(job=>({job,receiptSha256:'d'.repeat(64),assetSha256:'e'.repeat(64),resultSha256:'f'.repeat(64),bytes:42,width:1024,height:1024,creditsCharged:0,releasePreserved:true,visibilityFenceCleared:true,verifiedAt:t}));
 const receipt={sha,base,run:'303',attempt:'1',processorRef:sha,activation,imageDelivery,acceptance:{publicationSha,candidateRun:'101',candidateAttempt:'1',verifiedAt:t}};
 verifyImageAcceptanceReceipt(receipt,context,publication,activation);
 for(const key of ['sha','base','run','attempt','processorRef'])assert.throws(()=>verifyImageAcceptanceReceipt({...receipt,[key]:'wrong'},context,publication,activation));
 for(const key of ['publicationSha','candidateRun','candidateAttempt','verifiedAt'])assert.throws(()=>verifyImageAcceptanceReceipt({...receipt,acceptance:{...receipt.acceptance,[key]:'wrong'}},context,publication,activation));
 assert.throws(()=>verifyImageAcceptanceReceipt({...receipt,activation:{...activation,run:'101'}},context,publication,activation));
 assert.throws(()=>verifyImageAcceptanceReceipt({...receipt,imageDelivery:[]},context,publication,activation));
 console.log('Image acceptance reconciliation: protected failed activation without receipt, exact original components, fresh acceptance identity, SQL/authorization diagnostics and rejection controls passed.');
}

await import('./test-media-activation-reuse.mjs');
await import('./test-completed-media-continuation.mjs');

await import('./test-contact-publication.mjs');
await import('./test-contact-release.mjs');

await import("./test-worker-ws-impact.mjs");
