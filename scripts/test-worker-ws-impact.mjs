// Imported by test-release-plan: real Git ranges exercise the actual planner.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadReleaseCompatibilityContext} from './lib/release-compat.mjs';
import {createReleasePlan, resolveChangedFiles} from './lib/release-plan.mjs';
import {backendContinuationSupported} from './lib/backend-continuation.mjs';
import {isWsToolingPatch, workerToolingPatchEvidence} from './lib/worker-tooling-impact.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bitbi-ws-impact-'));
const git = args => execFileSync('git', args, {cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const write = (file,value) => {const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,typeof value==='string'?value:JSON.stringify(value));};
const commit = message => {git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm',message]);return git(['rev-parse','HEAD']);};
const leaf = (version, dev) => ({version,...(dev?{dev:true}:{}),resolved:`https://registry.npmjs.org/ws/-/ws-${version}.tgz`,integrity:'sha512-YWJjZA==',engines:{node:'>=10.0.0'}});
const pair = version => ({manifest:{devDependencies:{wrangler:'4.129.0'},overrides:{ws:version}},lock:{lockfileVersion:3,packages:{'':{devDependencies:{wrangler:'4.129.0'}},'node_modules/ws':leaf(version,true),'node_modules/miniflare':{version:'5.20260903.0-alpha',dev:true,dependencies:{ws:'8.21.0'}},'node_modules/wrangler':{version:'4.129.0',dev:true,dependencies:{miniflare:'5.20260903.0-alpha'}}}}});
const rootPair = version => ({manifest:{dependencies:{viem:'2.38.5'},overrides:{ws:version}},lock:{packages:{'':{dependencies:{viem:'2.38.5'}},'node_modules/viem':{version:'2.38.5',dependencies:{isows:'1.0.7'}},'node_modules/isows':{version:'1.0.7',dependencies:{ws:'8.21.0'}},'node_modules/ws':leaf(version,false),'node_modules/cross-spawn':{version:version==='8.21.0'?'7.0.6':'7.1.2',dev:true}}}});
const put = (prefix,value) => {write(`${prefix}package.json`,value.manifest);write(`${prefix}package-lock.json`,value.lock);};
const old=pair('8.21.0'), next=pair('8.23.0');
const context={...loadReleaseCompatibilityContext(repo),repoRoot:root};
const plan = (base,head) => createReleasePlan(context,resolveChangedFiles(root,{base,head}));
let count=0;
try {
  assert(isWsToolingPatch(old,next));count++;
  for(const mutate of [v=>{v.lock.packages['node_modules/ws'].dev=false;},v=>{v.manifest.dependencies={ws:'8.23.0'};},v=>{v.lock.packages['node_modules/ws'].version='8.24.0';},v=>{v.lock.packages['node_modules/ws'].resolved='https://invalid.example/ws.tgz';},v=>{v.lock.packages['node_modules/ws'].integrity='missing';},v=>{v.lock.packages['node_modules/miniflare'].version='6.0.0';},v=>{v.lock.packages['node_modules/ws'].dependencies={extra:'1.0.0'};}]) {
    const bad=structuredClone(next);mutate(bad);assert(!isWsToolingPatch(old,bad));count++;
  }
  git(['init','-q']);put('',rootPair('8.21.0'));
  for(const w of ['auth','ai','contact']) {
    put(`workers/${w}/`,old);write(`workers/${w}/wrangler.jsonc`,{main:'src/index.js'});
    write(`workers/${w}/src/index.js`,"export {runtime} from '../../shared/ws-fixture.mjs';\n");
  }
  write('workers/shared/ws-fixture.mjs','export const runtime=1;\n');
  const base=commit('baseline');
  put('',rootPair('8.23.0'));for(const w of ['auth','ai','contact'])put(`workers/${w}/`,next);
  write('workers/auth/src/index.js',"import {getAddress} from 'viem';export default {getAddress};\n");
  write('legal/privacy.html','Reviewed privacy update');const head=commit('ws remediation with affected Auth');
  const good=plan(base,head);
  assert.deepEqual(good.workerDeploys.map(s=>s.worker),['auth']);assert(backendContinuationSupported(good));
  assert.equal(good.toolingOnlyWorkerPackageFiles.length,4);assert.equal(good.reviewedToolingPatchFiles.length,6);count++;
  // Dirty working inputs cannot certify different committed sources.
  write('workers/contact/src/index.js',"import ws from 'ws';export default ws;\n");assert.deepEqual(plan(base,head).workerDeploys.map(s=>s.worker),['auth']);git(['restore','.']);count++;
  const cases=[
    ['direct runtime','workers/contact/src/index.js','export default {fetch:()=>new Response("changed")};\n',false],
    ['shared runtime','workers/shared/ws-fixture.mjs','export const runtime=2;\n',false],
    ['ws import','workers/contact/src/index.js',"import client from 'ws';export default client;\n",true],
    ['root ancestor','workers/contact/src/index.js',"import client from 'viem';export default client;\n",false],
    ['root transitive','workers/contact/src/index.js',"import client from 'isows';export default client;\n",false],
    ['tooling ancestor','workers/contact/src/index.js',"import client from 'miniflare';export default client;\n",true],
    ['dynamic import','workers/contact/src/index.js','const name="ws";export default await import(name);\n',true],
    ['alias config','workers/contact/wrangler.jsonc',{main:'src/index.js',alias:{client:'ws'}},true],
    ['binding config','workers/contact/wrangler.jsonc',{main:'src/index.js',vars:{NEW:'true'}},true],
    ['implicit tsconfig','tsconfig.json',{compilerOptions:{paths:{client:['node_modules/ws']}}},true],
    ['package compiler','workers/contact/package.json',{...next.manifest,devDependencies:{wrangler:'4.130.0'}},true],
    ['root runtime dependency','package-lock.json',(()=>{const v=rootPair('8.23.0').lock;v.packages['node_modules/viem'].version='2.39.0';return v;})(),true],
    ['root dependency declaration','package.json',{...rootPair('8.23.0').manifest,dependencies:{viem:'2.39.0'}},true],
  ];
  for(const [label,file,value,noReview] of cases) {
    git(['checkout','-q',head]);write(file,value);const broken=commit(label),p=plan(base,broken);
    assert(p.workerDeploys.some(s=>s.worker==='contact'),label);assert(!p.toolingOnlyWorkerPackageFiles.some(f=>f.startsWith('workers/contact/')),label);
    if(noReview)assert(!p.reviewedToolingPatchFiles.some(f=>f.startsWith('workers/contact/')),label);
    assert(!backendContinuationSupported(p),label);count++;
  }
  // A pre-existing root package import is unsafe even without source changes.
  git(['checkout','-q',base]);write('workers/contact/src/index.js',"export * from 'viem';\n");const importBase=commit('existing viem');
  put('',rootPair('8.23.0'));for(const w of ['auth','ai','contact'])put(`workers/${w}/`,next);
  const importHead=commit('root runtime leaf with unchanged source');assert(plan(importBase,importHead).workerDeploys.some(s=>s.worker==='contact'));count++;
  for(const source of [{mode:'explicit'},{mode:'git-diff',base:'missing',head}]){assert.deepEqual(workerToolingPatchEvidence(root,source,good.changedFiles).toolingOnlyWorkerPackageFiles,[]);count++;}
  console.log(`Worker ws impact: ${count} positive/negative controls passed through real Git range/planner; root runtime, shared source, config, compiler and unknown evidence remain conservative.`);
} finally {fs.rmSync(root,{recursive:true,force:true});}
