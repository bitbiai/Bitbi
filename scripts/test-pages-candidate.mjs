import { releaseValidationSource } from './lib/release-validation-source.mjs';
import assert from 'node:assert/strict';
import './test-browser-fixture-repair.mjs';
import { selectCiTests } from './lib/ci-test-selection.mjs';
import { flattenHomepageDiscovery } from './lib/homepage-test-selection.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { REPOSITORY, Q4_BASE, REQUIRED_JOBS, requiredJobs, proofJobs, isRequiredValidationRun, validatePublishedDeployment, verifyAdminReport, verifyAssetReport, verifyPublicMediaReport, verifyWorkspaceHelpReport, tree, verifyLaterAttempt, validateSource, verifyManifest, verifyProofs, MEDIA_POLICY } from './pages-candidate.mjs';
const sha='a'.repeat(40),expected={repository:REPOSITORY,sha,base:Q4_BASE,run:'123',attempt:'1',currentRun:'456'};
const run={repository:{full_name:REPOSITORY},head_repository:{full_name:REPOSITORY},head_sha:sha,head_branch:'main',id:123,run_attempt:1,path:'.github/workflows/static.yml',event:'push',status:'completed',conclusion:'success',created_at:'2026-09-09T00:00:00Z'};
const jobs=Object.entries(REQUIRED_JOBS).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
const artifacts=['pages-candidate','pages-proof-homepage-validation'].map((name,i)=>({id:i+1,name:`${name}-${sha}-123-1`,expired:false,size_in_bytes:123,digest:`sha256:${'b'.repeat(64)}`,workflow_run:{id:123,head_sha:sha}}));
const valid={run,jobs,artifacts,laterRuns:[],mainSha:sha};
assert.equal(validateSource(valid,expected).length,2);
assert.equal(validateSource({...valid,run:{...run,conclusion:'failure'},jobs:[...jobs,{name:'deploy',status:'completed',conclusion:'failure'}]},expected).length,2,'A failed write does not erase completed passing validation');
assert.throws(()=>validateSource({...valid,run:{...run,conclusion:'failure'},jobs:[...jobs,
 {name:'homepage-webkit-media',status:'completed',conclusion:'failure'},
 {name:'deploy',status:'completed',conclusion:'skipped'},
]},expected), /Unexplained source failure/, 'Removing a former job cannot recertify its failed source run');
for(const patch of [{head_sha:'b'.repeat(40)},{run_attempt:2},{repository:{full_name:'foreign/repo'}},{head_repository:{full_name:'foreign/repo'}},{event:'pull_request'},{path:'.github/workflows/full-regression.yml'},{status:'in_progress'},{conclusion:'failure'}])assert.throws(()=>validateSource({...valid,run:{...run,...patch}},expected));
assert.throws(()=>validateSource(valid,{...expected,base:sha}));assert.throws(()=>validateSource({...valid,mainSha:'b'.repeat(40)},expected));
for(const j of jobs) {
 assert.throws(()=>validateSource({...valid,jobs:jobs.filter(x=>x!==j)},expected));
 assert.throws(()=>validateSource({...valid,jobs:jobs.map(x=>x===j?{...x,conclusion:'skipped'}:x)},expected));
 for(const step of j.steps)assert.throws(()=>validateSource({...valid,jobs:jobs.map(x=>x===j?{...x,steps:x.steps.filter(s=>s!==step)}:x)},expected));
}
for(const a of artifacts) {
 assert.throws(()=>validateSource({...valid,artifacts:artifacts.filter(x=>x!==a)},expected));
 for(const patch of [{expired:true},{digest:null},{workflow_run:{id:999,head_sha:sha}},{size_in_bytes:0}])assert.throws(()=>validateSource({...valid,artifacts:artifacts.map(x=>x===a?{...x,...patch}:x)},expected));
}
for(const [status,conclusion] of [['completed','failure'],['in_progress',null]])assert.throws(()=>validateSource({...valid,laterRuns:[{...run,id:200,created_at:'2026-09-09T01:00:00Z',status,conclusion}]},expected));
assert.equal(validateSource({...valid,laterRuns:[{...run,id:456,created_at:'2026-09-09T01:00:00Z',status:'in_progress'}]},expected).length,2);
// An ordinary Admin release after published Q4 requires its selected Admin
// execution and tested bytes, not unrelated Worker/decoder receipts.
const newsSelection=selectCiTests(['admin/index.html','css/admin/newsfeed.css','js/pages/admin/main.js','js/pages/admin/newsfeed.js','js/pages/admin/router.js','tests/oma2-q3-newsfeed.spec.js']);
assert.equal(newsSelection.full,false);
const ordinary={...expected,base:'843a566372cefc7184a11a73ab981801ef7854ed',selection:newsSelection};
const newsJobs=Object.entries(requiredJobs(newsSelection)).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
const newsArtifacts=[artifacts[0],{...artifacts[1],name:`pages-proof-browser-validation-${sha}-123-1`}];
const newsEvidence={...valid,jobs:newsJobs,artifacts:newsArtifacts};
assert.deepEqual(proofJobs(newsSelection),['browser-validation']);
assert.equal(validateSource({...newsEvidence,jobs:[...newsJobs,{name:'worker-validation',conclusion:'skipped'}]},ordinary).length,2);
for(const name of Object.keys(requiredJobs(newsSelection))) {
 for(const result of ['failure','skipped','cancelled'])assert.throws(()=>validateSource({...newsEvidence,jobs:newsJobs.map(j=>j.name===name?{...j,conclusion:result}:j)},ordinary));
 assert.throws(()=>validateSource({...newsEvidence,jobs:newsJobs.filter(j=>j.name!==name)},ordinary));
}
assert.throws(()=>validateSource({...newsEvidence,artifacts:[newsArtifacts[0]]},ordinary));
assert.throws(()=>validateSource({...newsEvidence,laterRuns:[{...run,id:200,created_at:'2026-09-09T01:00:00Z',conclusion:'failure'}]},ordinary));
const published={environment:'github-pages',sha};
const status={state:'success',log_url:'https://github.com/bitbiai/Bitbi/actions/runs/123/job/456'};
const deploymentJob={id:456,head_sha:sha,status:'completed',conclusion:'success',steps:[{name:'Deploy to GitHub Pages',status:'completed',conclusion:'success'}]};
assert.equal(validatePublishedDeployment(published,status,run,deploymentJob),sha);
for(const patch of [{state:'pending'},{state:'failure'},{log_url:'https://github.com/foreign/repo/actions/runs/123/job/456'}])assert.throws(()=>validatePublishedDeployment(published,{...status,...patch},run,deploymentJob));
for(const patch of [{head_sha:'b'.repeat(40)},{steps:[]},{conclusion:'skipped'},{id:999}])assert.throws(()=>validatePublishedDeployment(published,status,run,{...deploymentJob,...patch}));
assert.throws(()=>validatePublishedDeployment(published,status,{...run,path:'.github/workflows/unknown.yml'},deploymentJob));
const adminReport={stats:{expected:10,unexpected:0,flaky:0,skipped:0},suites:[{specs:[]}]} ;
for(const engine of ['chromium','webkit'])for(const [scope,files] of [
 ['reader',['oma2-q3-newsfeed.spec.js','oma2-q3-shell.spec.js','oma2-q3-auth-lifecycle.spec.js']],
 ['mfa',['auth-admin.spec.js']],['smoke',['smoke.spec.js']],
])for(const file of files)adminReport.suites[0].specs.push({id:engine+file,file,tests:[{projectName:`${engine}-${scope}`,results:[{status:'passed'}]}]});
verifyAdminReport(adminReport,adminReport);
for(const fault of ['missing','failed','skipped','empty','foreign']) {
 const bad=structuredClone(adminReport);
 if(fault==='missing')bad.suites[0].specs.pop();
 else if(fault==='empty')bad.suites=[];
 else if(fault==='foreign')bad.suites[0].specs[0].id='wrong-build-case';
 else bad.suites[0].specs[0].tests[0].results[0].status=fault;
 assert.throws(()=>verifyAdminReport(bad,adminReport),fault);
}
assert.throws(()=>verifyAdminReport({suites:[]},{suites:[]}));
const missingDiscovery=structuredClone(adminReport);missingDiscovery.suites[0].specs.pop();
assert.throws(()=>verifyAdminReport(missingDiscovery,missingDiscovery));
// Synthetic repositories inherit OS settings, never the invoking release's
// identity, tokens or Actions output files. Poisoned parent values exercise
// this boundary locally as well as in the actual repair CI environment.
const parentEnv={...process.env,REPAIR_SOURCE_SHA:'f'.repeat(40),REPAIR_SOURCE_RUN:'987',REPAIR_SOURCE_ATTEMPT:'7',CANDIDATE_RUN:'987',CANDIDATE_ATTEMPT:'7'};
const processKeys=['PATH','HOME','TMPDIR','TMP','TEMP','SystemRoot','WINDIR','LANG','LC_ALL'];
const fixtureProcessEnv=Object.fromEntries(processKeys.filter(key=>parentEnv[key]!==undefined).map(key=>[key,parentEnv[key]]));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-candidate-'));
try {
 const git=(...args)=>{const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
 git('init','-q');git('config','user.name','Synthetic');git('config','user.email','synthetic@example.invalid');
 fs.writeFileSync(path.join(dir,'README.md'),'base');git('add','.');git('commit','-qm','base');const base=git('rev-parse','HEAD');
 fs.mkdirSync(path.join(dir,'admin'));fs.writeFileSync(path.join(dir,'admin/index.html'),'unpublished news');git('add','.');git('commit','-qm','failed unpublished push');
 fs.mkdirSync(path.join(dir,'.github/workflows'),{recursive:true});fs.writeFileSync(path.join(dir,'.github/workflows/full-regression.yml'),'synthetic broad input');
 git('add','.');git('commit','-qm','candidate');const candidateSha=git('rev-parse','HEAD');
 const selection=selectCiTests(['.github/workflows/full-regression.yml','admin/index.html']);
 const candidateExpected={...expected,sha:candidateSha,base,selection};
 fs.mkdirSync(path.join(dir,'_site'));fs.writeFileSync(path.join(dir,'_site/index.html'),'<main>synthetic candidate</main>');
 const cli=new URL('./pages-candidate.mjs',import.meta.url).pathname;
 const env={...fixtureProcessEnv,GITHUB_REPOSITORY:REPOSITORY,GITHUB_SHA:candidateSha,GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',CANDIDATE_BASE:base,CANDIDATE_FULL:'true'};
 const invoke=(command,extra={})=>{const r=spawnSync(process.execPath,[cli,command],{cwd:dir,env:{...env,...extra},encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r;};
 assert.throws(()=>invoke('record',{REPAIR_SOURCE_SHA:parentEnv.REPAIR_SOURCE_SHA}),/Not a valid commit name/,'The production CLI must still reject a foreign repair identity');
 invoke('record');
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'candidate/manifest.json')));
 assert.deepEqual([manifest.sha,manifest.base,manifest.run,manifest.attempt],[candidateSha,base,'123','1'],'Parent release identity must not enter fixture artifacts');
 assert.equal(manifest.mediaPolicy,MEDIA_POLICY);
 assert.deepEqual(manifest.selection,selection, 'Scope includes the intervening unpublished Admin commit');
 verifyManifest(manifest,candidateExpected,path.join(dir,'_site'));
 assert.throws(()=>verifyManifest({...manifest,full:false},candidateExpected,path.join(dir,'_site')));
 assert.throws(()=>verifyManifest({...manifest,full:false},candidateExpected,path.join(dir,'_site'),{allowPartial:true}));
 for(const policy of [undefined, 'retired', 'decorative-core-v1', 'decorative-fallback-v2']) {
   assert.throws(()=>verifyManifest({...manifest,mediaPolicy:policy},candidateExpected,path.join(dir,'_site')));
   fs.writeFileSync(path.join(dir,'candidate/manifest.json'),JSON.stringify({...manifest,mediaPolicy:policy}));
   assert.throws(()=>invoke('proof',{GITHUB_JOB:'homepage-validation',CANDIDATE_REPORT:'report.json'}), /Different media acceptance policy/);
 }
 fs.writeFileSync(path.join(dir,'candidate/manifest.json'),JSON.stringify(manifest));
 const goodReport={errors:[],stats:{expected:4,unexpected:0,flaky:0,skipped:0},suites:[{specs:
   ['en','de'].flatMap(locale=>['chromium','webkit'].map(engine=>({
     file:'homepage-media-loading.spec.js',title:`${locale}: homepage news detail remains usable`,tags:[],
     tests:[{projectName:engine,expectedStatus:'passed',results:[{status:'passed',retry:0,errors:[]}]}],
   }))),
 }]};
 fs.mkdirSync(path.join(dir,'test-results'));
 const discovery={status:'passed',collections:{functional:flattenHomepageDiscovery(goodReport)}};
 const discoveryFile=path.join(dir,'test-results/homepage-discovery.json');
 fs.writeFileSync(discoveryFile,JSON.stringify(discovery));
 fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(goodReport));
 invoke('proof',{GITHUB_JOB:'homepage-validation',CANDIDATE_REPORT:'report.json'});
 for(const name of ['static','carousel'])fs.copyFileSync(path.join(dir,'report.json'),path.join(dir,`test-results/candidate-${name}.json`));
 const nativeFile=path.join(dir,'test-results/canvas-voice-native-browser/result.json');
 assert.throws(()=>invoke('proof',{GITHUB_JOB:'browser-validation'}),/canvas-voice-native-browser/,'Full cannot omit native Voice browser evidence');
 fs.mkdirSync(path.dirname(nativeFile));
 const nativeReport={schema:1,sourceSha:candidateSha,records:[['chromium_en',48000],['webkit_de',44100]].map(([name,rate])=>({
   name:'canvas_voice_browser_'+name,status:'PASS',connections:1,microphoneCalls:1,runCount:1,replayRunCount:1,productionRun:'b'.repeat(32),
   captureSampleRate:rate,turns:8,captureDurationMs:27000,appends:250,workletLoaded:true,sessionCompleted:true,productionSurvivesVoiceStop:true,
   bargeInVerified:true,retainedInterruptionMs:120,silenceFrames:5,
   syntheticMicrophone:true,syntheticProvider:true,savedBrief:{duration:{targetDurationSeconds:12},fields:{story:{value:'Synthetic'},style:{value:'Cartoon'},audio:{value:'Music'}}},
 }))};
 for(const fault of [value=>{value.sourceSha='f'.repeat(40);},value=>{value.records[1].status='FAIL';}]) {
   const broken=structuredClone(nativeReport);fault(broken);fs.writeFileSync(nativeFile,JSON.stringify(broken));
   assert.throws(()=>invoke('proof',{GITHUB_JOB:'browser-validation'}),/Native Voice evidence|FAIL/,'Full rejects foreign or failed native Voice evidence');
 }
 fs.writeFileSync(nativeFile,JSON.stringify(nativeReport));
 invoke('proof',{GITHUB_JOB:'browser-validation'});
 assert.deepEqual(proofJobs(selection),['homepage-validation','browser-validation']);
 // The remaining functional report is required independently of the removed
 // decorative pipeline. Exercise malformed, absent, skipped and failed evidence
 // through the production proof CLI; case/discovery identity remains binding.
 for(const fault of ['missing-report','invalid-json','missing-case','unexecuted','failed','skipped','empty',
   'wrong-project','duplicate','global-error','result-error','missing-stats','wrong-stats','inconsistent-stats','retried',
   'missing-discovery','malformed-discovery','failed-discovery','empty-discovery']) {
   const bad=structuredClone(goodReport),spec=bad.suites[0].specs[0],result=spec.tests[0].results[0];
   fs.writeFileSync(discoveryFile,JSON.stringify(discovery));
   if(fault==='missing-case')bad.suites[0].specs.pop();
   if(fault==='unexecuted')spec.tests[0].results=[];
   if(fault==='failed'||fault==='skipped')result.status=fault;
   if(fault==='empty')bad.suites=[];
   if(fault==='wrong-project')spec.tests[0].projectName='foreign';
   if(fault==='duplicate')bad.suites[0].specs.push(structuredClone(spec));
   if(fault==='global-error')bad.errors=[{message:'Browser initialization failed'}];
   if(fault==='result-error')result.errors=[{message:'Navigation failed'}];
   if(fault==='missing-stats')delete bad.stats;
   if(fault==='wrong-stats')bad.stats.expected='4';
   if(fault==='inconsistent-stats')bad.stats.expected=99;
   if(fault==='retried')spec.tests[0].results.unshift({...result,status:'failed'});
   if(fault==='missing-discovery')fs.unlinkSync(discoveryFile);
   if(fault==='malformed-discovery')fs.writeFileSync(discoveryFile,'not JSON');
   if(fault==='failed-discovery')fs.writeFileSync(discoveryFile,JSON.stringify({...discovery,status:'failed'}));
   if(fault==='empty-discovery')fs.writeFileSync(discoveryFile,JSON.stringify({...discovery,collections:{functional:[]}}));
   fs.writeFileSync(path.join(dir,'bad-report.json'),fault==='invalid-json'?'not JSON':JSON.stringify(bad));
   assert.throws(()=>invoke('proof',{GITHUB_JOB:'homepage-validation',CANDIDATE_REPORT:fault==='missing-report'?'absent.json':'bad-report.json'}),undefined,fault);
 }
 fs.writeFileSync(discoveryFile,JSON.stringify(discovery));
 console.log('Functional homepage proof: current policy, exact discovery, 19 missing/malformed/failure controls and retired-policy denial passed through the production CLI.');
 const proofs=fs.readdirSync(path.join(dir,'candidate-proofs')).map(f=>JSON.parse(fs.readFileSync(path.join(dir,'candidate-proofs',f))));
 verifyProofs(manifest,proofs);assert.throws(()=>verifyProofs(manifest,proofs.slice(1)));assert.throws(()=>verifyProofs(manifest,proofs.map(p=>({...p,manifestHash:'foreign'}))));
 for(const file of fs.readdirSync(path.join(dir,'candidate-proofs')))fs.copyFileSync(path.join(dir,'candidate-proofs',file),path.join(dir,'candidate',file));
 const before=tree(path.join(dir,'_site'));fs.renameSync(path.join(dir,'_site'),path.join(dir,'tested-site'));
 invoke('publish');assert.deepEqual(tree(path.join(dir,'_site')),before);
 fs.writeFileSync(path.join(dir,'_site/index.html'),'wrong token');assert.throws(()=>verifyManifest(manifest,candidateExpected,path.join(dir,'_site')));
 // The same real CLI accepts an ordinary post-publication Admin build with
 // only its selected browser receipt, and refuses absent/empty evidence.
 fs.mkdirSync(path.join(dir,'js/pages/admin'),{recursive:true});fs.writeFileSync(path.join(dir,'js/pages/admin/newsfeed.js'),'// synthetic Admin input');
 git('add','js/pages/admin/newsfeed.js');git('commit','-qm','ordinary Admin');
 const ordinarySha=git('rev-parse','HEAD'),ordinarySelection=selectCiTests(['js/pages/admin/newsfeed.js']);
 Object.assign(env,{GITHUB_SHA:ordinarySha,CANDIDATE_BASE:candidateSha,CANDIDATE_FULL:'false'});
 fs.rmSync(path.join(dir,'candidate'),{recursive:true});fs.rmSync(path.join(dir,'candidate-proofs'),{recursive:true});
 invoke('record');const ordinaryManifest=JSON.parse(fs.readFileSync(path.join(dir,'candidate/manifest.json')));
 verifyManifest(ordinaryManifest,{...expected,sha:ordinarySha,base:candidateSha,selection:ordinarySelection},path.join(dir,'_site'));
 assert.equal(ordinaryManifest.full,false);
 assert.throws(()=>invoke('proof',{GITHUB_JOB:'homepage-webkit-media',CANDIDATE_REPORT:'report.json'}));
 assert.throws(()=>invoke('proof',{GITHUB_JOB:'browser-validation'}));
 fs.writeFileSync(path.join(dir,'test-results/candidate-admin-release.json'),JSON.stringify({stats:{expected:1,unexpected:0,flaky:0},suites:[]}));
 assert.throws(()=>invoke('proof',{GITHUB_JOB:'browser-validation'}));
 fs.writeFileSync(path.join(dir,'test-results/admin-discovery.json'),JSON.stringify(adminReport));
 fs.writeFileSync(path.join(dir,'test-results/candidate-admin-release.json'),JSON.stringify(adminReport));invoke('proof',{GITHUB_JOB:'browser-validation'});
 fs.copyFileSync(path.join(dir,'candidate-proofs/proof-browser-validation.json'),path.join(dir,'candidate/proof-browser-validation.json'));
 const ordinaryBytes=tree(path.join(dir,'_site'));fs.rmSync(path.join(dir,'_site'),{recursive:true});invoke('publish');assert.deepEqual(tree(path.join(dir,'_site')),ordinaryBytes);

 // The real selector CLI and candidate record independently read the same Git
 // sources. No source context or a neighboring credit edit may narrow the spec.
 fs.mkdirSync(path.join(dir,'tests'),{recursive:true});
 const memberFile='tests/oma2-q1-member.spec.js';
 const memberSource=fs.readFileSync(new URL('../'+memberFile,import.meta.url),'utf8');
 fs.writeFileSync(path.join(dir,memberFile),memberSource);git('add',memberFile);git('commit','-qm','published member tests');
 const pickerBase=git('rev-parse','HEAD');
 fs.mkdirSync(path.join(dir,'js/pages/canvas'),{recursive:true});
 fs.writeFileSync(path.join(dir,'js/pages/canvas/asset-picker.js'),'// synthetic picker');
 fs.writeFileSync(path.join(dir,memberFile),memberSource.replace('expect(accepted).toBe(1);','expect(accepted).toBe(1); // body-only correction'));
 git('add',memberFile,'js/pages/canvas/asset-picker.js');git('commit','-qm','picker and saved-state test');
 fs.mkdirSync(path.join(dir,'scripts'),{recursive:true});
 fs.copyFileSync(new URL('./select-ci-tests.mjs',import.meta.url),path.join(dir,'scripts/select-ci-tests.mjs'));
 fs.symlinkSync(new URL('./lib',import.meta.url).pathname,path.join(dir,'scripts/lib'),'dir');
 for(const broader of [false,true]) {
   if(broader) {fs.appendFileSync(path.join(dir,memberFile),'\n// changed shared/other member context');git('add',memberFile);git('commit','-qm','broader member change');}
   const pickerHead=git('rev-parse','HEAD');
   const selected=spawnSync(process.execPath,['scripts/select-ci-tests.mjs','--base',pickerBase,'--head',pickerHead],{cwd:dir,env:fixtureProcessEnv,encoding:'utf8'});
   assert.equal(selected.status,0,selected.stderr);
   const parsed=JSON.parse(selected.stdout.slice(selected.stdout.indexOf('{')));
   assert.equal(parsed.policy==='member-assets-v1',!broader);
   fs.rmSync(path.join(dir,'candidate'),{recursive:true});
   Object.assign(env,{GITHUB_SHA:pickerHead,CANDIDATE_BASE:pickerBase});
   invoke('record');
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'candidate/manifest.json'))).selection,parsed,'Selector and proof source contracts must agree');
 }
} finally {fs.rmSync(dir,{recursive:true,force:true});}

// Execute the actual job selection expression: reuse performs no second suite.
const workflow=releaseValidationSource();
const block=name=>workflow.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  [a-z][\\w-]*:|$(?![\\s\\S]))`,'m'))[0];
for (const [job, steps] of Object.entries(REQUIRED_JOBS)) {
  for (const step of steps) assert(block(job).includes(`- name: ${step}\n`), `Unwired required evidence: ${job}/${step}`);
}
assert(!block('release-compatibility').includes('CI_FORCE_FULL:'));
assert(block('release-compatibility').includes('CI_BASE_REF: ${{ env.CANDIDATE_BASE }}'));
assert(!block('release-compatibility').includes('github.event.before'));
// Evaluate the real selected-step conditions, not only job names/counts.
for(const files of [['workers/media/src/index.js','scripts/test-private-media-lifecycle.mjs'],['js/pages/index/public-media-detail-panel.js'],['js/shared/saved-assets-browser.js','workers/auth/src/lib/asset-names.js'],['admin/index.html','tests/oma2-q3-newsfeed.spec.js'],['README.md'],['workers/auth/src/index.js'],['index.html'],['.github/workflows/static.yml'],['css/components/news-pulse.css'],['tests/homepage-media-loading.spec.js']]) {
 const selection=selectCiTests(files);
 const outputs=Object.fromEntries(Object.entries(selection).map(([k,v])=>[k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),String(v)]));
 const ctx={env:{REPAIR_SOURCE_SHA:''},needs:{'release-compatibility':{outputs}},steps:{selection:{outputs},media_image:{outputs:{required:String(files.some(f=>f.startsWith('workers/media/')))}},homepage_discovery:{outcome:selection.homepage||selection.carousel?'success':'skipped'}},success:()=>true};
 const active=(condition)=>condition ? Boolean(vm.runInNewContext(condition.replace(/^\$\{\{ (.*) \}\}$/,'$1').replace(/needs\.([\w-]+)/g,(_,key)=>`needs[${JSON.stringify(key)}]`),ctx)) : true;
 for(const [job,required] of Object.entries(requiredJobs(selection))) {
   const steps=[...block(job).matchAll(/^      - name: (.+)\n([\s\S]*?)(?=^      - name:|$(?![\s\S]))/gm)];
   for(const title of required) {
     const step=steps.find(m=>m[1]===title);assert(step,`Missing wired step ${title}`);
     assert(active(step[2].match(/^        if: (.+)$/m)?.[1]),`${files}: required step would be skipped: ${title}`);
   }
 }
 for(const job of ['homepage-validation']) if(!requiredJobs(selection)[job]) {
   const title='Run Linux homepage functional acceptance';
   const body=block(job).split(`      - name: ${title}\n`)[1].split('      - name:')[0];
   assert(!active(body.match(/^        if: (.+)$/m)?.[1]),`Unselected ${title} still runs`);
 }

}
assert(workflow.includes('deployments: read'),'Verified baseline needs read-only deployment metadata permission');
for(const job of ['release-compatibility','homepage-validation','browser-validation','reuse-candidate','deploy']) {
 const checkout=block(job).split('uses: actions/checkout@v5')[1].split('      - name:')[0];
 assert(checkout.includes('fetch-depth: 0'),'Candidate scope needs its historical base in every consumer');
}
assert(block('browser-validation').includes('STATIC_TEST_ROOT: _site'));
assert(block('browser-validation').includes('node scripts/pages-candidate.mjs restore'));
assert(block('browser-validation').includes('pages-proof-browser-validation-'));
const expression=name=>block(name).match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1];
const permits=(name,ctx)=>Boolean(vm.runInNewContext(expression(name).replace(/needs\.([\w-]+)/g, (_, key) => `needs[${JSON.stringify(key)}]`),ctx));
const context={github:{ref:'refs/heads/main',event_name:'workflow_dispatch',event:{inputs:{candidate_run_id:'123'}}},cancelled:()=>false,needs:Object.fromEntries([...Object.keys(REQUIRED_JOBS),'reuse-candidate'].map(name=>[name,{result:name==='reuse-candidate'?'success':'skipped'}]))};
assert.equal(permits('release-compatibility',context),false);assert.equal(permits('reuse-candidate',context),true);assert.equal(permits('deploy',context),true);
for(const result of ['failure','skipped','cancelled'])assert.equal(permits('deploy',{...context,needs:{...context.needs,'reuse-candidate':{result}}}),false);
assert.equal(permits('deploy',{...context,cancelled:()=>true}),false);
const normal={...context,github:{ref:'refs/heads/main',event_name:'push',event:{inputs:{}}},needs:Object.fromEntries([...Object.keys(REQUIRED_JOBS),'reuse-candidate'].map(name=>[name,{result:name==='reuse-candidate'?'skipped':'success',outputs:{pages_allowed:'true',pages_required:'true',workers:'true',homepage:'true',carousel:'true',assets:'true',auth:'true'}}]))};
const validationOnly={...normal,needs:{...normal.needs,'release-compatibility':{result:'success',outputs:{pages_allowed:'false',pages_required:'true'}}}};
assert.equal(permits('deploy',{...normal,needs:{...normal.needs,'release-compatibility':{result:'success',outputs:{}}}}),false);
assert.equal(permits('deploy',validationOnly),false,'Validation-only run must not acquire the production write lock');
assert.equal(permits('release-compatibility',normal),true);assert.equal(permits('reuse-candidate',normal),false);assert.equal(permits('deploy',normal),true);
const backendOnly={...normal,needs:{...normal.needs,'release-compatibility':{...normal.needs['release-compatibility'],outputs:{...normal.needs['release-compatibility'].outputs,pages_allowed:'false',pages_required:'false',backend_continuation:'true'}}}};
assert.equal(permits('deploy',backendOnly),true,'Changed backend must enter the existing protected publication job without an unnecessary frontend deployment');
for(const name of ['release-compatibility'])for(const result of ['failure','skipped','cancelled'])assert.equal(permits('deploy',{...backendOnly,needs:{...backendOnly.needs,[name]:{...backendOnly.needs[name],result}}}),false,'Backend-only publication preserves selected acceptance');
assert.equal(permits('deploy',{...backendOnly,github:{...backendOnly.github,event:{inputs:{validation_only:'true'}}}}),false);
const prepareCondition=block('deploy').split('- name: Prepare deployment')[1].match(/\n        if: (.+)/)[1];
const preparesFrontend=(event,required,reused=false)=>vm.runInNewContext(prepareCondition.replace(/needs\.([\w-]+)/g,(_,key)=>`needs[${JSON.stringify(key)}]`),{
  success:()=>true,github:{event_name:event},needs:{'release-compatibility':{outputs:{backend_continuation:reused?'':'true'}},'reuse-candidate':{outputs:{backend_continuation:reused?'true':''}}},
  steps:{static_safety:{outcome:'success',outputs:{static_deploy_allowed:'true',static_deploy_skipped:'false',static_deploy_required:required?'true':'false'}}},
});
for(const event of ['push','workflow_dispatch'])for(const reused of [false,true]){
  assert.equal(preparesFrontend(event,false,reused),false,'Backend-only continuation must not republish unchanged frontend');
  assert.equal(preparesFrontend(event,true,reused),true,'Mixed continuation must still publish its tested frontend');
}
for(const name of ['release-compatibility'])assert.equal(permits('deploy',{...normal,needs:{...normal.needs,[name]:{...normal.needs[name],result:'failure'}}}),false);
assert(!/^concurrency:/m.test(workflow));assert(block('deploy').includes('group: "pages"'));
assert(block('browser-validation').includes('needs: [release-compatibility, homepage-validation, worker-validation]'));
assert(!block('deploy').includes('npm run build:static'),'Publication must not regenerate its tested artifact');
for(const job of ['homepage-validation'])assert(block(job).includes('node scripts/pages-candidate.mjs restore')&&block(job).includes('node scripts/pages-candidate.mjs proof'));
assert(block('deploy').includes('digest-mismatch: error'));assert(block('deploy').includes('node scripts/pages-candidate.mjs source'));
console.log('Exact candidate/run/attempt/suite/artifact, later-failure, full-scope, immutable bytes and no-second-suite controls passed.');

for (const [file,jobName,required] of [
 ['full-regression.yml','browser-tests',['release-security','homepage-validation','worker-tests']],
]) {
 const source=fs.readFileSync(new URL(`../.github/workflows/${file}`,import.meta.url),'utf8');
 const planner=source.match(/^  release-security:\n[\s\S]*?(?=^  [a-z][\w-]*:|$(?![\s\S]))/m)[0];
 const plannerCheckout=planner.split('uses: actions/checkout@v5')[1].split('      - name:')[0];
 assert(plannerCheckout.includes('fetch-depth: 0'),'Release planner ancestry checks need historical repair commits');
 const section=source.match(new RegExp(`^  ${jobName}:\\n[\\s\\S]*?(?=^  [a-z][\\w-]*:|$(?![\\s\\S]))`,'m'))[0];
 const dependencies=section.match(/^    needs: \[(.+)\]/m)[1].split(',').map(s=>s.trim());
 assert.deepEqual(dependencies,required);
 const supportedBrowserRunner = value => {
   assert(/^    runs-on: ubuntu-24\.04$/m.test(value), 'Pinned Playwright requires the supported Ubuntu 24.04 browser runner');
   assert(value.includes('npx playwright install --with-deps chromium firefox webkit'), 'Preserve the complete browser matrix');
 };
 supportedBrowserRunner(section);
 for (const runner of ['ubuntu-latest','ubuntu-26.04']) assert.throws(() => supportedBrowserRunner(section.replace('runs-on: ubuntu-24.04', `runs-on: ${runner}`)));
 assert.throws(() => supportedBrowserRunner(section.replace('chromium firefox webkit','chromium')));
 assert(!/^    if:/m.test(section),'Default success() must retain upstream failure/cancellation gating');
 const starts=states=>dependencies.every(name=>states[name]==='success');
 const passed=Object.fromEntries(required.map(name=>[name,'success']));
 assert(starts(passed));
 for(const name of required)for(const state of ['failure','cancelled','skipped',undefined])assert(!starts({...passed,[name]:state}),`${file} started after ${name}/${state}`);
 // Worker job deliberately reporting unselected work is successful. That is
 // different from a required failed/skipped job; existing selection owns it.
 assert(starts({...passed,[required.at(-1)]:'success'}));
}

// Execute the actual job conditions: unrelated jobs are skipped, while every
// selected result and every selection flag must be present and successful.
const narrow=structuredClone({github:normal.github,needs:normal.needs});narrow.cancelled=()=>false;
Object.assign(narrow.needs['release-compatibility'].outputs,{workers:'false',homepage:'false',carousel:'false',assets:'false',auth:'false'});
for(const name of ['worker-validation','homepage-validation','browser-validation']) {
 narrow.needs[name].result='skipped';assert(!permits(name,narrow),name+' must not allocate a runner');
}
assert(permits('deploy',narrow),'Native frontend/release-only candidate publishes without browser/backend jobs');
for(const key of ['workers','homepage','carousel','assets','auth']) {
 const missing={...narrow,needs:structuredClone(narrow.needs)};delete missing.needs['release-compatibility'].outputs[key];
 missing.needs['release-compatibility'].result='failure';
 assert(!permits('deploy',missing),'Import rejects missing selection '+key);
 const selected={...narrow,needs:structuredClone(narrow.needs)};selected.needs['release-compatibility'].outputs[key]='true';
 selected.needs['release-compatibility'].result='failure';
 assert(!permits('deploy',selected),'Import rejects skipped selected '+key);
}
const adminOnly={...narrow,needs:structuredClone(narrow.needs)};adminOnly.needs['release-compatibility'].outputs.auth='true';
assert(permits('browser-validation',adminOnly),'Admin starts despite unrelated skipped upstream jobs');
adminOnly.needs['browser-validation'].result='success';assert(permits('deploy',adminOnly));
for(const result of ['failure','cancelled','skipped',undefined]) {
 const bad={...normal,needs:structuredClone(normal.needs)};
 for(const name of ['worker-validation','homepage-validation']) {
  const c={...bad,needs:structuredClone(bad.needs)};c.needs[name].result=result;
  assert(!permits('browser-validation',c),name+'/'+result);c.needs['release-compatibility'].result='failure';assert(!permits('deploy',c));
 }
 const c={...adminOnly,needs:structuredClone(adminOnly.needs)};c.needs['browser-validation'].result=result;c.needs['release-compatibility'].result='failure';assert(!permits('deploy',c));
}
assert(!permits('deploy',{...narrow,cancelled:()=>true}));

const loggingSelection=selectCiTests(['frontend/index.mjs','frontend/wrangler.jsonc','scripts/lib/ci-test-selection.mjs']);
const loggingExpected={...ordinary,selection:loggingSelection};
const loggingJobs=Object.entries(requiredJobs(loggingSelection)).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
assert.deepEqual(Object.keys(requiredJobs(loggingSelection)),['release-compatibility']);assert.deepEqual(proofJobs(loggingSelection),[]);
const loggingEvidence={...valid,jobs:loggingJobs,artifacts:[artifacts[0]]};
assert.equal(validateSource(loggingEvidence,loggingExpected).length,1);
for(const step of loggingJobs[0].steps)for(const state of ['failure','skipped',undefined]) {
 const bad=structuredClone(loggingJobs);bad[0].steps.find(s=>s.name===step.name).conclusion=state;
 assert.throws(()=>validateSource({...loggingEvidence,jobs:bad},loggingExpected));
}
const loggingManifest={selection:loggingSelection,hosting:{},sha};
const loggingProof={job:'frontend-runtime',manifestHash:crypto.createHash('sha256').update(JSON.stringify(loggingManifest)).digest('hex'),status:'passed',tests:28,reportHash:'synthetic-runtime'};
verifyProofs(loggingManifest,[loggingProof]);
for(const patch of [{tests:0},{status:'failed'},{manifestHash:'wrong'}])assert.throws(()=>verifyProofs(loggingManifest,[{...loggingProof,...patch}]));
assert.throws(()=>verifyProofs(loggingManifest,[]));
for(const status of ['in_progress','completed']) {
 assert.equal(isRequiredValidationRun({path:'.github/workflows/full-regression.yml'},loggingSelection),false);
 assert.equal(isRequiredValidationRun({path:'.github/workflows/full-regression.yml'},{full:true}),true);
 const extended={...run,path:'.github/workflows/full-regression.yml',id:200,created_at:'2026-09-09T01:00:00Z',status,conclusion:'failure'};
 assert.equal(validateSource({...loggingEvidence,laterRuns:[extended]},loggingExpected).length,1);
 assert.throws(()=>validateSource({...valid,laterRuns:[extended]},expected),'Full selection still requires its later full acceptance');
 assert.throws(()=>validateSource({...loggingEvidence,laterRuns:[{...extended,path:'.github/workflows/static.yml'}]},loggingExpected));
}

// Real Playwright discovery guards this config against lost News coverage or an
// accidental single-engine/empty selection. It does not execute the browser.
const discoveryDir=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-admin-discovery-'));
try {
 const root=new URL('../',import.meta.url).pathname;
 const discover=(config,files=[])=>{
   const output=path.join(discoveryDir,'list.json');
   const r=spawnSync(process.execPath,[path.join(root,'node_modules/@playwright/test/cli.js'),'test','-c',config,...files,'--list','--reporter=json'],{cwd:root,env:{...process.env,PLAYWRIGHT_JSON_OUTPUT_NAME:output},encoding:'utf8'});
   assert.equal(r.status,0,r.stderr);return JSON.parse(fs.readFileSync(output));
 };
 const scoped=discover('playwright.admin-release.config.js');
 const baseline=discover('playwright.config.js',['tests/oma2-q3-newsfeed.spec.js']);
 const cases=(report,project)=>{
   const result=[];const visit=suite=>{for(const spec of suite.specs||[])if(path.basename(spec.file)==='oma2-q3-newsfeed.spec.js'&&spec.tests.some(t=>t.projectName===project))result.push(`${spec.line}:${spec.title}`);(suite.suites||[]).forEach(visit);};(report.suites||[]).forEach(visit);return result.sort();
 };
 const allNews=cases(baseline,'chromium');assert(allNews.length>0);
 for(const engine of ['chromium','webkit'])assert.deepEqual(cases(scoped,`${engine}-reader`),allNews,'Every existing News scenario must be selected');
 // Fill synthetic result statuses only to exercise the discovery contract;
 // real acceptance still requires the separate actual report and bytes.
 const sample=structuredClone(scoped);const fill=suite=>{for(const spec of suite.specs||[])for(const t of spec.tests)t.results=[{status:'passed'}];(suite.suites||[]).forEach(fill);};sample.suites.forEach(fill);
 verifyAdminReport(sample,scoped);
 console.log(`Admin discovery: ${allNews.length} News scenarios in each engine; all reader/MFA/smoke groups present (discovery only).`);
} finally { fs.rmSync(discoveryDir,{recursive:true,force:true}); }

// Exercise the workflow's real discovery -> execution commands. No browser
// fixture is requested: this isolates Playwright's output cleanup lifecycle.
const lifecycleDir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-admin-report-lifecycle-')));
try {
 const root=new URL('../',import.meta.url).pathname;
 const commands=block('browser-validation').split('      - name: Run selected Admin release acceptance\n')[1]
   .split('      - name:')[0].split('        run: |\n')[1].trim().split('\n').map(line=>line.trim());
 assert.equal(commands.length,3,'Keep lifecycle regression aligned with the complete Admin command sequence');
 for(const oldLayout of [true,false]) {
   const cwd=path.join(lifecycleDir,oldLayout?'old':'fixed');fs.mkdirSync(cwd);
   fs.writeFileSync(path.join(cwd,'package.json'),JSON.stringify({scripts:{'test:static':`node ${JSON.stringify(path.join(root,'node_modules/@playwright/test/cli.js'))} test`}}));
   fs.writeFileSync(path.join(cwd,'playwright.admin-release.config.js'),`
     const config=require(${JSON.stringify(path.join(root,'playwright.admin-release.config.js'))});
     module.exports={...config,testDir:__dirname,webServer:undefined,
       outputDir:require('node:path').resolve(__dirname,${oldLayout?"'test-results'":"config.outputDir"}),
       projects:config.projects.map(project=>({...project,testMatch:'lifecycle.spec.js',grep:undefined}))};
   `);
   fs.writeFileSync(path.join(cwd,'lifecycle.spec.js'),`
     const {test,expect}=require(${JSON.stringify(path.join(root,'node_modules/@playwright/test'))});
     test('writes disposable evidence',async({},info)=>{
       require('node:fs').writeFileSync(info.outputPath('artifact.txt'),'current run');
       expect(true).toBe(true);
     });
   `);
   const discovery=path.join(cwd,'test-results/admin-discovery.json');
   const report=path.join(cwd,'test-results/candidate-admin-release.json');
   const output=path.join(cwd,oldLayout?'test-results':'test-results/admin-artifacts');
   fs.mkdirSync(output,{recursive:true});
   for(const file of [discovery,report,path.join(output,'stale.txt')])fs.writeFileSync(file,'stale');
   const execute=command=>{
     const r=spawnSync('/bin/sh',['-ec',command],{cwd,env:{...process.env,CI:'1'},encoding:'utf8',timeout:30000});
     assert.equal(r.status,0,r.error?.message||r.stdout+r.stderr);
   };
   execute(commands[0]);assert(!fs.existsSync(discovery)&&!fs.existsSync(report),'Evidence starts fresh');
   execute(commands[1]);const before=fs.readFileSync(discovery);
   const listed=JSON.parse(before);assert.equal(listed.config.projects.length,6);
   for(const project of listed.config.projects)assert.equal(project.outputDir,output);
   execute(commands[2]);
   assert(!fs.existsSync(path.join(output,'stale.txt')),'Disposable output must still be cleaned');
   const result=JSON.parse(fs.readFileSync(report));
   assert.equal(result.stats.expected,6);assert.equal(result.stats.unexpected+result.stats.skipped+result.stats.flaky,0);
   assert.equal(fs.existsSync(discovery),!oldLayout,'Old layout must lose discovery; fixed layout must retain it');
   if(!oldLayout)assert.deepEqual(fs.readFileSync(discovery),before,'Execution must preserve exact pre-run discovery bytes');
 }
 console.log('Actual Playwright lifecycle: old layout loses discovery; isolated artifacts retain fresh discovery and all 6 project results. Browser-free control.');
} finally {fs.rmSync(lifecycleDir,{recursive:true,force:true});}

// Same config and npm/workflow commands as the selected Assets -> Auth job.
// Only the product scenarios are replaced by tiny browser-free cases.
const sequenceDir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-selected-report-lifecycle-')));
try {
 const root=new URL('../',import.meta.url).pathname;
 const workflow=block('browser-validation');
 const stepRun=name=>workflow.split(`      - name: ${name}\n`)[1].split('      - name:')[0]
   .split('        run: ')[1].replace(/^\|\n/,'').trim().split('\n').map(s=>s.trim()).join('\n');
 const scripts=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).scripts;
 for(const oldLayout of [true,false]) {
   const cwd=path.join(sequenceDir,oldLayout?'old':'fixed');fs.mkdirSync(cwd);
   const git=(...args)=>{const r=spawnSync('git',args,{cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
   git('init','-q');git('config','user.name','Synthetic');git('config','user.email','synthetic@example.invalid');
   fs.writeFileSync(path.join(cwd,'README.md'),'base');
   fs.mkdirSync(path.join(cwd,'tests'));
   for(const file of ['assets-manager-focused.spec.js','auth-admin.spec.js','oma2-q1-member.spec.js','canvas.spec.js','oma2-q1-canvas.spec.js'])fs.writeFileSync(path.join(cwd,'tests',file),`
     const {test,expect}=require(${JSON.stringify(path.join(root,'node_modules/@playwright/test'))});
     test('${file==='auth-admin.spec.js'?'account Assets Manager lets the owner publish':file==='oma2-q1-member.spec.js'?'durable generation selected':'selected cards'}',async({},info)=>{
       expect(require('node:fs').existsSync(require('node:path').join(info.project.outputDir,'stale.txt'))).toBe(false);
       require('node:fs').writeFileSync(info.outputPath('artifact.txt'),'current invocation');
     });
   `);
   git('add','README.md','tests/canvas.spec.js','tests/oma2-q1-canvas.spec.js');git('commit','-qm','base');
   const base=git('rev-parse','HEAD');
   git('add','.');git('commit','-qm','selected candidate');const head=git('rev-parse','HEAD');
   fs.writeFileSync(path.join(cwd,'package.json'),JSON.stringify({scripts:Object.fromEntries(['test:static','test:assets-manager','test:auth'].map(name=>[name,scripts[name].replace(/^playwright /,`node ${JSON.stringify(path.join(root,'node_modules/@playwright/test/cli.js'))} `)]))}));
   fs.writeFileSync(path.join(cwd,'playwright.config.js'),`
     const config=require(${JSON.stringify(path.join(root,'playwright.config.js'))});
     module.exports={...config,testDir:require('node:path').join(__dirname,'tests'),webServer:undefined,
       retries:0};
   `);
   fs.writeFileSync(path.join(cwd,'playwright.assets.config.js'),fs.readFileSync(path.join(root,'playwright.assets.config.js'),'utf8') + `\nmodule.exports.outputDir=${JSON.stringify(oldLayout?'test-results':'test-results/asset-artifacts')};`);
   fs.mkdirSync(path.join(cwd,'scripts'));fs.writeFileSync(path.join(cwd,'scripts/pages-candidate.mjs'),`import {spawnSync} from 'node:child_process';const r=spawnSync(process.execPath,[${JSON.stringify(new URL('./pages-candidate.mjs',import.meta.url).pathname)},...process.argv.slice(2)],{stdio:'inherit'});process.exitCode=r.status ?? 1;`);
   const env={...fixtureProcessEnv,CI:'1',GITHUB_REPOSITORY:REPOSITORY,GITHUB_SHA:head,GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',GITHUB_JOB:'browser-validation',CANDIDATE_BASE:base,CANDIDATE_FULL:'false'};
   const execute=(command,success=true,extra={})=>{if(oldLayout)command=command.replace(' --output=test-results/browser-artifacts','');const r=spawnSync('/bin/sh',['-ec',command],{cwd,env:{...env,...extra},encoding:'utf8',timeout:30000});assert.equal(r.status===0,success,r.error?.message||r.stdout+r.stderr);return r;};
   fs.mkdirSync(path.join(cwd,'_site'));fs.writeFileSync(path.join(cwd,'_site/index.html'),'synthetic tested build');
   execute('node scripts/pages-candidate.mjs record');fs.rmSync(path.join(cwd,'_site'),{recursive:true});
   const reportDir=path.join(cwd,'test-results');fs.mkdirSync(reportDir);
   const reports=['candidate-assets.json','candidate-auth.json'].map(f=>path.join(reportDir,f));
   for(const f of reports)fs.writeFileSync(f,'stale report');
   execute(stepRun('Restore exact candidate static site'));
   for(const f of reports)assert(!fs.existsSync(f),'Restore must remove stale evidence before any selected invocation');
   execute(stepRun('Confirm tested browser candidate bytes'),false);
   execute(stepRun('Run selected Assets Manager tests'));
   const first=fs.readFileSync(reports[0]);
   const report=JSON.parse(first);assert.equal(report.stats.expected,10);
   const output=report.config.projects[0].outputDir;
   assert.equal(output,path.join(cwd,oldLayout?'test-results':'test-results/asset-artifacts'));
   const nextOutput=path.join(cwd,oldLayout?'test-results':'test-results/browser-artifacts');
   fs.mkdirSync(nextOutput,{recursive:true});
   fs.writeFileSync(path.join(nextOutput,'stale.txt'),'previous invocation');
   execute(stepRun('Run selected auth and admin tests').replaceAll('${{ needs.release-compatibility.outputs.canvas_voice }}','false').replaceAll('${{ needs.release-compatibility.outputs.appearance }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_completion }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_transitions }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_export_repair }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_examples }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio_fit }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_inspector }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_text }}','false').replaceAll('${{ needs.release-compatibility.outputs.public_media }}','false').replaceAll('${{ needs.release-compatibility.outputs.appearance }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_completion }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_transitions }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_export_repair }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_examples }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio_fit }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_inspector }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_text }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_status }}','false').replaceAll('${{ needs.release-compatibility.outputs.workspace_help }}','false'));
   assert(!fs.existsSync(path.join(nextOutput,'stale.txt')),'Second invocation must still clean disposable output');
   assert.equal(fs.existsSync(reports[0]),!oldLayout);
   execute(stepRun('Confirm tested browser candidate bytes'),!oldLayout);
   if(!oldLayout) {
     assert.deepEqual(fs.readFileSync(reports[0]),first);
     const proofFile=path.join(cwd,'candidate-proofs/proof-browser-validation.json');
     const proof=JSON.parse(fs.readFileSync(proofFile));assert.equal(proof.tests,12);
     const auth=fs.readFileSync(reports[1]);
     for(const fault of ['missing','failed','empty']) {
       if(fault==='missing')fs.unlinkSync(reports[1]);
       else {const bad=JSON.parse(auth);bad.stats.expected=0;bad.stats.unexpected=fault==='failed'?1:0;fs.writeFileSync(reports[1],JSON.stringify(bad));}
       execute(stepRun('Confirm tested browser candidate bytes'),false);fs.writeFileSync(reports[1],auth);
     }
     for(const extra of [{GITHUB_SHA:'b'.repeat(40)},{GITHUB_RUN_ID:'999'},{GITHUB_RUN_ATTEMPT:'2'}])execute(stepRun('Confirm tested browser candidate bytes'),false,extra);
     fs.appendFileSync(path.join(cwd,'_site/index.html'),'changed bytes');execute(stepRun('Confirm tested browser candidate bytes'),false);
   }
 }
 console.log('Actual selected Assets -> Auth -> proof: old output loses Assets; fixed output preserves both reports, cleans disposable files and rejects missing/failed/empty evidence or wrong candidate identity.');
} finally {fs.rmSync(sequenceDir,{recursive:true,force:true});}

for(const c of [context,normal]) {
 assert.equal(permits('deploy',{...c,github:{...c.github,ref:'refs/heads/prep/hosting'}}),false);
 assert.equal(permits('deploy',{...c,github:{...c.github,event:{inputs:{...c.github.event.inputs,validation_only:'true'}}}}),false);
}

const assetReport={suites:[{specs:[]}]};
for(const engine of ['chromium','webkit'])for(const [scope,file] of [['cards','assets-manager-focused.spec.js'],['jobs','oma2-q1-member.spec.js'],['actions','auth-admin.spec.js'],['canvas','canvas.spec.js'],['canvas','oma2-q1-canvas.spec.js']])
 assetReport.suites[0].specs.push({id:engine+file,file,tests:[{projectName:`${engine}-${scope}`,results:[{status:'passed'}]}]});
verifyAssetReport(assetReport,assetReport);
for (const file of ['canvas.spec.js','oma2-q1-canvas.spec.js']) {
 const missing=structuredClone(assetReport);missing.suites[0].specs=missing.suites[0].specs.filter(spec=>spec.file!==file);
 assert.throws(()=>verifyAssetReport(missing,missing),/Missing required Admin discovery/);
}
for(const fault of ['missing','failed','skipped','empty','foreign']) {
 const bad=structuredClone(assetReport);
 if(fault==='missing')bad.suites[0].specs.pop();
 else if(fault==='empty')bad.suites=[];
 else if(fault==='foreign')bad.suites[0].specs[0].id='another-case';
 else bad.suites[0].specs[0].tests[0].results[0].status=fault;
 assert.throws(()=>verifyAssetReport(bad,assetReport),fault);
}
assert.throws(()=>verifyAssetReport({suites:[]},{suites:[]}));

const detailReport={suites:[{specs:['chromium','webkit'].map(engine=>({
 id:engine+'-dialog',file:'public-media-dialog.spec.js',tests:[{projectName:engine+'-dialog',results:[{status:'passed'}]}]
}))}]};
detailReport.suites[0].specs.push({id:'route',file:'workers.spec.js',title:'public Memvid file and poster routes original contract',tests:[{projectName:'file-contract',results:[{status:'passed'}]}]});
for(const engine of ['chromium','webkit'])for(const file of ['smoke.spec.js','auth-admin.spec.js'])detailReport.suites[0].specs.push({id:engine+file,file,tests:[{projectName:engine+'-neighbors',results:[{status:'passed'}]}]});
verifyPublicMediaReport(detailReport,detailReport);
for(const status of ['failed','skipped','timedOut']) {
 const bad=structuredClone(detailReport);bad.suites[0].specs[0].tests[0].results[0].status=status;
 assert.throws(()=>verifyPublicMediaReport(bad,detailReport));
}
const missingRoute=structuredClone(detailReport);missingRoute.suites[0].specs=missingRoute.suites[0].specs.filter(spec=>spec.file!=='workers.spec.js');
assert.throws(()=>verifyPublicMediaReport(missingRoute,missingRoute));
const missingBrowser=structuredClone(detailReport);missingBrowser.suites[0].specs.shift();
assert.throws(()=>verifyPublicMediaReport(missingBrowser,detailReport));
const detailSelection=selectCiTests(['js/pages/index/public-media-detail-panel.js']);
assert.deepEqual(Object.keys(requiredJobs(detailSelection)),['release-compatibility','browser-validation']);
assert(requiredJobs(detailSelection)['browser-validation'].includes('Run selected auth and admin tests'));

const dialogContext=structuredClone(normal.needs);
dialogContext['release-compatibility'].outputs={pages_allowed:'true',pages_required:'true',workers:'false',homepage:'false',carousel:'false',assets:'false',auth:'true',public_media:'true'};
for(const job of ['worker-validation','homepage-validation'])dialogContext[job].result='skipped';
const publicContext={...normal,needs:dialogContext};
assert(permits('browser-validation',publicContext));assert(permits('deploy',publicContext));
for(const result of ['failure','skipped','cancelled',undefined]) {
 assert(!permits('deploy',{...publicContext,needs:{...dialogContext,'release-compatibility':{...dialogContext['release-compatibility'],result},'browser-validation':{result}}}));
}

const workspaceDiscovery={suites:[{specs:['chromium','webkit'].flatMap(engine=>[
 {id:engine+'-form',file:'smoke.spec.js',tests:[{projectName:engine+'-workspace',results:[]}]},
 {id:engine+'-copy',file:'locale.spec.js',tests:[{projectName:engine+'-guidance',results:[]}]},
])}]};
const workspaceReport=structuredClone(workspaceDiscovery);
for(const spec of workspaceReport.suites[0].specs)spec.tests[0].results=[{status:'passed'}];
verifyWorkspaceHelpReport(workspaceReport,workspaceDiscovery);
for(const status of ['failed','skipped','timedOut']) {
 const invalid=structuredClone(workspaceReport);invalid.suites[0].specs[0].tests[0].results=[{status}];
 assert.throws(()=>verifyWorkspaceHelpReport(invalid,workspaceDiscovery));
}
const missingWorkspace=structuredClone(workspaceReport);missingWorkspace.suites[0].specs.pop();
assert.throws(()=>verifyWorkspaceHelpReport(missingWorkspace,workspaceDiscovery));
assert.throws(()=>verifyWorkspaceHelpReport({suites:[]},{suites:[]}));
const workspaceSelection=selectCiTests(['js/pages/generate-lab/model-help.js']);
assert.deepEqual(Object.keys(requiredJobs(workspaceSelection)),['release-compatibility','browser-validation']);
const workspaceNeeds=structuredClone(dialogContext);
workspaceNeeds['release-compatibility'].outputs.public_media='false';
workspaceNeeds['release-compatibility'].outputs.workspace_help='true';
assert(permits('browser-validation',{...normal,needs:workspaceNeeds}));
assert(permits('deploy',{...normal,needs:workspaceNeeds}));
for(const result of ['failure','skipped','cancelled',undefined])assert(!permits('deploy',{...normal,needs:{...workspaceNeeds,'release-compatibility':{...workspaceNeeds['release-compatibility'],result},'browser-validation':{result}}}));
// Execute the actual selected shell branch. Browser results above and in the
// dedicated config are separate from this command-routing/fail-fast control.
const workspaceShell=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-workspace-shell-'));
try {
 const text=releaseValidationSource();
 const block=text.split('      - name: Run selected auth and admin tests\n')[1].split('\n      - name:')[0];
 const command=block.split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n')
   .replaceAll('${{ needs.release-compatibility.outputs.canvas_voice }}','false').replaceAll('${{ needs.release-compatibility.outputs.appearance }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_completion }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_transitions }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_export_repair }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_examples }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio_fit }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_inspector }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_text }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_status }}','false').replaceAll('${{ needs.release-compatibility.outputs.workspace_help }}','true')
   .replaceAll('${{ needs.release-compatibility.outputs.public_media }}','false');
 fs.writeFileSync(path.join(workspaceShell,'npm'),'#!/bin/sh\nprintf "%s\\n" "$*" >> calls\nexit "${FAIL_NPM:-0}"\n',{mode:0o755});
 for(const fail of ['0','1']) {
   fs.rmSync(path.join(workspaceShell,'calls'),{force:true});
   const result=spawnSync('bash',['-e','-c',command],{cwd:workspaceShell,env:{...process.env,PATH:workspaceShell+':'+process.env.PATH,FAIL_NPM:fail},encoding:'utf8'});
   assert.equal(result.status,Number(fail));
   const calls=fs.readFileSync(path.join(workspaceShell,'calls'),'utf8').trim().split('\n');
   assert.equal(calls.length,fail==='0'?2:1);
   assert(calls[0].includes('--config playwright.workspace.config.js --list --reporter=json'));
   if(fail==='0')assert(calls[1].includes('--config playwright.workspace.config.js --reporter=list,json'));
 }
} finally {fs.rmSync(workspaceShell,{recursive:true,force:true});}

const {verifyModelStatusReport}=await import('./pages-candidate.mjs');
const statusDiscovery={suites:[{specs:['chromium','webkit'].map(engine=>({id:engine+'-status',file:'oma2-q3-model-status.spec.js',tests:[{projectName:engine+'-status',results:[]}]}))}]};
const statusReport=structuredClone(statusDiscovery);for(const s of statusReport.suites[0].specs)s.tests[0].results=[{status:'passed'}];
verifyModelStatusReport(statusReport,statusDiscovery);
for(const status of ['failed','skipped','timedOut']){const wrong=structuredClone(statusReport);wrong.suites[0].specs[0].tests[0].results=[{status}];assert.throws(()=>verifyModelStatusReport(wrong,statusDiscovery));}
assert.throws(()=>verifyModelStatusReport({suites:[]},statusDiscovery));
const statusSelection=selectCiTests(['workers/auth/src/lib/admin-model-status.js','js/pages/admin/model-status.js']);
assert.deepEqual(Object.keys(requiredJobs(statusSelection)),['release-compatibility','worker-validation','browser-validation']);
const statusShell=releaseValidationSource().split('      - name: Run selected auth and admin tests\n')[1].split('\n      - name:')[0].split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n').replaceAll('${{ needs.release-compatibility.outputs.canvas_voice }}','false').replaceAll('${{ needs.release-compatibility.outputs.appearance }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_completion }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_transitions }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_export_repair }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_examples }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_audio_fit }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_inspector }}','false').replaceAll('${{ needs.release-compatibility.outputs.canvas_text }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_status }}','true').replaceAll('${{ needs.release-compatibility.outputs.model_areas }}','true').replaceAll('${{ needs.release-compatibility.outputs.workspace_help }}','false').replaceAll('${{ needs.release-compatibility.outputs.public_media }}','false');
const statusTmp=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-status-shell-'));
try{
 fs.mkdirSync(path.join(statusTmp,'test-results'));fs.writeFileSync(path.join(statusTmp,'npm'),'#!/bin/sh\nprintf "%s\\n" "$*" >> calls\nexit "${FAIL_NPM:-0}"\n',{mode:0o755});
 for(const fail of ['0','37']){fs.rmSync(path.join(statusTmp,'calls'),{force:true});const r=spawnSync('bash',['-e','-c',statusShell],{cwd:statusTmp,env:{...process.env,PATH:statusTmp+':'+process.env.PATH,FAIL_NPM:fail},encoding:'utf8'});assert.equal(r.status,Number(fail));const calls=fs.readFileSync(path.join(statusTmp,'calls'),'utf8').trim().split('\n');assert.equal(calls.length,fail==='0'?2:1);assert(calls[0].includes('playwright.model-status.config.js --list'));if(fail==='0')assert(calls[1].includes('playwright.model-status.config.js --reporter=list,json'));}
}finally{fs.rmSync(statusTmp,{recursive:true,force:true});}

const layoutContext={...normal,needs:structuredClone(normal.needs)};
Object.assign(layoutContext.needs['release-compatibility'].outputs,{workers:'false',carousel:'false',assets:'false',auth:'false'});
layoutContext.needs['worker-validation'].result='skipped';
assert(permits('browser-validation',layoutContext)); assert(permits('deploy',layoutContext));
for(const result of ['failure','skipped',undefined]) {
 const bad={...layoutContext,needs:structuredClone(layoutContext.needs)};
 bad.needs['homepage-validation'].result=result;assert(!permits('browser-validation',bad));bad.needs['release-compatibility'].result='failure';assert(!permits('deploy',bad));
}

// Registry parity must reach the ordinary production caller, not only a fast-path flag.
const models=selectCiTests(['js/shared/member-model-exposure.mjs']);
assert(requiredJobs(models)['browser-validation'].includes('Run selected homepage core tests'));
const fastWorkflow=fs.readFileSync(new URL('../.github/workflows/ui-fast-deploy.yml',import.meta.url),'utf8');
assert(fastWorkflow.includes('Refuse the retired duplicate validation path'));
assert(fastWorkflow.includes('exit 1'));assert(!fastWorkflow.includes('npm run test:'));


verifyLaterAttempt({...run,run_attempt:2,conclusion:'failure'},[{name:'deploy',conclusion:'failure'}],newsSelection);
assert.throws(()=>verifyLaterAttempt({...run,status:'in_progress'},[{name:'deploy',conclusion:null}],newsSelection));
assert.throws(()=>verifyLaterAttempt({...run,conclusion:'failure'},[{name:'deploy',conclusion:'skipped'},{name:'browser-validation',conclusion:'failure'}],newsSelection));

{
 const selection=selectCiTests(['workers/media/src/index.js','scripts/test-private-media-lifecycle.mjs']);
 const required=requiredJobs(selection);
 const selectedJobs=Object.entries(required).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
 const scope={...ordinary,selection},evidence={...valid,jobs:selectedJobs,artifacts:[artifacts[0]]};
 assert.equal(validateSource(evidence,scope).length,1);
 const worker=selectedJobs.find(j=>j.name==='worker-validation');
 for(const result of ['failure','skipped','cancelled'])assert.throws(()=>validateSource({...evidence,jobs:selectedJobs.map(j=>j===worker?{...j,conclusion:result}:j)},scope));
 for(const step of worker.steps)assert.throws(()=>validateSource({...evidence,jobs:selectedJobs.map(j=>j===worker?{...j,steps:j.steps.filter(s=>s!==step)}:j)},scope));
 assert.throws(()=>validateSource({...evidence,mainSha:'b'.repeat(40)},scope));
 console.log('Media lifecycle selection: real required steps, missing/failed execution and supersession remain blocking.');
}

{
  const {verifyCanvasTextReport,verifyCanvasCandidateReports,requiredJobs}=await import('./pages-candidate.mjs');
  const suite=(result=true)=>({suites:[{specs:['canvas.spec.js','oma2-q1-canvas.spec.js','auth-admin.spec.js','smoke.spec.js','oma2-q1-member.spec.js'].map((file,i)=>({id:String(i),file,tests:['chromium','webkit-canvas'].map(projectName=>({projectName,results:result?[{status:'passed'}]:[]}))}))}]});
  const report=suite(),discovery=suite(false);
  assert.throws(()=>verifyCanvasTextReport(report,discovery),/Missing required Admin discovery/);
  for(const [data,executed] of [[report,true],[discovery,false]])data.suites[0].specs.push({id:'omni-pricing',file:'oma2-q3-model-pricing.spec.js',tests:['chromium','webkit-pricing'].map(projectName=>({projectName,results:executed?[{status:'passed'}]:[]}))});
  verifyCanvasTextReport(report,discovery);
  const names=['test-results/candidate-assets.json','test-results/candidate-auth.json'];
  verifyCanvasCandidateReports(names,[{suites:[]},report],discovery);
  assert.throws(()=>verifyCanvasCandidateReports(names,[report,{suites:[]}],discovery));
  assert.throws(()=>verifyCanvasCandidateReports([names[0]],[report],discovery));
  assert.throws(()=>verifyCanvasCandidateReports([names[1],names[1]],[report,report],discovery));
  for(const status of ['skipped','failed','timedOut']){const bad=structuredClone(report);bad.suites[0].specs[0].tests[0].results=[{status}];assert.throws(()=>verifyCanvasTextReport(bad,discovery));}
  const missing=structuredClone(report);missing.suites[0].specs.pop();assert.throws(()=>verifyCanvasTextReport(missing,discovery));
  const jobs=requiredJobs({canvasText:true,workers:true,auth:true,static:true});assert(jobs['worker-validation']);assert(jobs['browser-validation']);assert(!jobs['homepage-webkit-media']);
}

{
 const {assertRepairFiles,repairSelection,assertRepairAcceptance}=await import('./lib/media-repair-source.mjs');
 const files=['services/homepage-ffmpeg-processor/video-reference.mjs','workers/auth/src/lib/private-media-smoke.js','.github/workflows/static.yml'];
 const full=selectCiTests(['js/pages/canvas/main.js',...files]);
 const repair=repairSelection(full,files);
 assert.equal(repair.workers,true);assert.equal(repair.mediaLifecycle,true);assert.equal(repair.canvasText,false);
 for(const key of ['auth','homepage','carousel','full'])assert.equal(repair[key],false);
 assert.deepEqual(repair.files,full.files,'Complete unpublished range remains recorded');
 for(const file of ['index.html','workers/auth/src/lib/session.js','workers/ai/src/index.js','unknown.mjs','services/homepage-ffmpeg-processor/processor.mjs'])assert.throws(()=>assertRepairFiles([...files,file]));
 const required=requiredJobs(repair);required['release-compatibility']=required['release-compatibility'].filter(n=>n!=='Record candidate build');
 required['release-compatibility'].push('Select tests from changed files');required['worker-validation'].push('Verify repaired native media smoke');
 const jobs=Object.entries(required).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
 assertRepairAcceptance(jobs,sha);
 for(const j of jobs) {
  assert.throws(()=>assertRepairAcceptance(jobs.filter(x=>x!==j),sha));
  for(const conclusion of ['failure','skipped','cancelled'])assert.throws(()=>assertRepairAcceptance(jobs.map(x=>x===j?{...x,conclusion}:x),sha));
  for(const step of j.steps)assert.throws(()=>assertRepairAcceptance(jobs.map(x=>x===j?{...x,steps:x.steps.filter(s=>s!==step)}:x),sha));
 }
 assert.throws(()=>assertRepairAcceptance(jobs,'d'.repeat(40)));
 const outputs=Object.fromEntries(Object.entries(repair).map(([k,v])=>[k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),String(v)]));
 outputs.repair_source_sha=sha;
 const context={needs:{'release-compatibility':{outputs}},env:{REPAIR_SOURCE_SHA:sha},success:()=>true,steps:{media_image:{outputs:{required:'true'}}}};
 const active=body=>{const condition=body.match(/^        if: (.+)$/m)?.[1];return !condition||Boolean(vm.runInNewContext(condition.replace(/needs\.([\w-]+)/g,(_,k)=>`needs[${JSON.stringify(k)}]`),context));};
 for(const name of ['Run worker route tests','Verify native Linux isolation before Worker tests'])assert(!active(block('worker-validation').split(`- name: ${name}\n`)[1].split('      - name:')[0]));
 for(const name of required['worker-validation'])assert(active(block('worker-validation').split(`- name: ${name}\n`)[1].split('      - name:')[0]),name);
 assert(!active(block('release-compatibility').split('- name: Record candidate build\n')[1].split('      - name:')[0]));
 console.log('Closed media repair: unchanged candidate identity, full range, fresh native/image checks and unknown/security deltas fail closed.');
}

{
 const {repairKind,repairDelta,repairSelection,assertUnchangedReleaseInputs,assertRepairAcceptance}=await import('./lib/media-repair-source.mjs');
 const toolingFiles=['.github/workflows/static.yml','scripts/validate-site-references.mjs','scripts/lib/media-repair-source.mjs'];
 const original=selectCiTests(['js/shared/appearance.js','workers/auth/src/lib/appearance-settings.js']);
 const selected=repairSelection(original,toolingFiles);
 assert.equal(selected.policy,'release-tooling-repair-v1');assert.equal(selected.static,true);assert.equal(repairKind(toolingFiles),'tooling');
 assert.deepEqual(selected.files,original.files,'Reuse keeps the complete unpublished range, not just the repair');
 for(const key of ['workers','mediaLifecycle','mediaRepair','appearance','modelPricing','auth','runtime','homepage','carousel','full'])assert.equal(selected[key],false,key);
 const requirements=requiredJobs(selected);requirements['release-compatibility']=requirements['release-compatibility'].filter(name=>name!=='Record candidate build');
 requirements['release-compatibility'].push('Select tests from changed files','Validate static website references');
 assert.deepEqual(Object.keys(requirements),['release-compatibility'],'Unchanged product execution is neither allocated nor claimed');
 const accepted=Object.entries(requirements).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
 assertRepairAcceptance(accepted,sha,toolingFiles);
 for(const result of ['failure','skipped','cancelled'])assert.throws(()=>assertRepairAcceptance(accepted.map(job=>({...job,conclusion:result})),sha,toolingFiles));
 for(const step of accepted[0].steps)assert.throws(()=>assertRepairAcceptance([{...accepted[0],steps:accepted[0].steps.filter(item=>item!==step)}],sha,toolingFiles));
 assert.throws(()=>assertRepairAcceptance([],sha,toolingFiles));assert.throws(()=>assertRepairAcceptance(accepted,'d'.repeat(40),toolingFiles));
 const fixture=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-tooling-repair-'))),previous=process.cwd();
 const git=(args,input)=>{const result=spawnSync('git',args,{cwd:fixture,env:fixtureProcessEnv,encoding:'utf8',input});assert.equal(result.status,0,result.stderr);return result.stdout.trim();};
 const write=(file,text)=>{fs.mkdirSync(path.dirname(path.join(fixture,file)),{recursive:true});fs.writeFileSync(path.join(fixture,file),text);};
 try {
  git(['init','-q']);git(['config','user.name','Synthetic']);git(['config','user.email','synthetic@example.invalid']);
  const protectedFiles=['index.html','css/base/appearance.css','workers/auth/src/index.js','workers/ai/src/index.js','scripts/build-static-site.mjs','config/static-hosting.json','package-lock.json','tests/appearance.spec.js'];
  for(const file of protectedFiles)write(file,'original input\n');
  git(['add','.']);git(['commit','-qm','published base']);const base=git(['rev-parse','HEAD']);
  write('admin/index.html','accepted appearance\n');git(['add','.']);git(['commit','-qm','accepted candidate']);const source=git(['rev-parse','HEAD']);
  for(const file of toolingFiles)write(file,'reviewed release tooling\n');
  git(['add','.']);git(['commit','-qm','reference repair']);const head=git(['rev-parse','HEAD']);
  process.chdir(fixture);
  assert.deepEqual(repairDelta(source,head,base).sort(),[...toolingFiles].sort());assertUnchangedReleaseInputs(source,head);
  // Real Git tree objects, not only a simulated changed-file list, prove that
  // all product/build/test bytes and modes stay outside this reuse exception.
  for(const file of [...protectedFiles,'unmapped.mjs']) {
   git(['read-tree',head]);const blob=git(['hash-object','-w','--stdin'],'changed bytes\n');
   git(['update-index','--add','--cacheinfo',`100644,${blob},${file}`]);
   const changed=git(['commit-tree',git(['write-tree']),'-p',head],`changed ${file}\n`);
   assert.throws(()=>repairDelta(source,changed,base),file);assert.throws(()=>assertUnchangedReleaseInputs(source,changed),file);
  }
  git(['read-tree',head]);git(['update-index','--force-remove','index.html']);
  const deleted=git(['commit-tree',git(['write-tree']),'-p',head],'deleted source\n');assert.throws(()=>assertUnchangedReleaseInputs(source,deleted));
  git(['read-tree',head]);const link=git(['hash-object','-w','--stdin'],'../untrusted-script.mjs');
  git(['update-index','--cacheinfo',`120000,${link},scripts/validate-site-references.mjs`]);
  const symlink=git(['commit-tree',git(['write-tree']),'-p',head],'symlink checker\n');assert.throws(()=>repairDelta(source,symlink,base));
  // The image acceptance repair has the same protected product trees, but
  // requires its actual verifier, backend caller and regression together.
  for(const file of ['scripts/lib/image-delivery-acceptance.mjs','scripts/lib/backend-publication.mjs','scripts/test-release-plan.mjs'])write(file,'reviewed image acceptance tooling\n');
  git(['add','.']);git(['commit','-qm','image acceptance repair']);const imageHead=git(['rev-parse','HEAD']);
  const imageFiles=repairDelta(source,imageHead,base);assert.equal(repairKind(imageFiles),'tooling');
  const imageSelection=repairSelection(original,imageFiles);assert.equal(imageSelection.imageModels,false);assert.equal(imageSelection.workers,false);assert.equal(imageSelection.auth,false);
  assertRepairAcceptance(accepted,sha,imageFiles);
  assert.throws(()=>repairKind(imageFiles.filter(f=>f!=='scripts/test-release-plan.mjs')),/caller\/regression/);
  assert.throws(()=>repairKind([...imageFiles,'workers/auth/src/lib/image-delivery-recovery.js']),/outside/);
  assert.throws(()=>repairDelta('f'.repeat(40),head,base));assert.throws(()=>repairDelta(head,source,base));assert.throws(()=>repairDelta(source,head,head));
  const sourceExpected={...ordinary,sha:source,publicationSha:head,base};
  const evidence={...newsEvidence,mainSha:head,run:{...run,head_sha:source},jobs:newsJobs.map(job=>({...job,head_sha:source})),artifacts:newsArtifacts.map(artifact=>({...artifact,name:artifact.name.replace(sha,source),workflow_run:{id:123,head_sha:source}}))};
  assert.equal(validateSource(evidence,sourceExpected,{mediaRepair:true}).length,2,'Original exact source/run/attempt and passed jobs remain required');
  for(const patch of [{sha:base},{run:'999'},{attempt:'2'}])assert.throws(()=>validateSource(evidence,{...sourceExpected,...patch},{mediaRepair:true}));
  assert.throws(()=>validateSource({...evidence,mainSha:source},sourceExpected,{mediaRepair:true}));
  assert.throws(()=>validateSource({...evidence,jobs:evidence.jobs.filter(job=>job.name!=='browser-validation')},sourceExpected,{mediaRepair:true}));
 } finally {process.chdir(previous);fs.rmSync(fixture,{recursive:true,force:true});}
 console.log('Closed tooling repair: protected Git bytes, exact source evidence and fresh named release acceptance; no product reruns.');
}

const {verifyModelPricingReport}=await import('./pages-candidate.mjs');
const pricingDiscovery={suites:[{specs:['chromium','webkit'].map(engine=>({id:engine+'-pricing',file:'oma2-q3-model-pricing.spec.js',tests:[{projectName:engine+'-pricing',results:[]}]}))}]};
const pricingReport=structuredClone(pricingDiscovery);for(const spec of pricingReport.suites[0].specs)spec.tests[0].results=[{status:'passed'}];
verifyModelPricingReport(pricingReport,pricingDiscovery);
for(const status of ['failed','skipped','timedOut']){const wrong=structuredClone(pricingReport);wrong.suites[0].specs[0].tests[0].results=[{status}];assert.throws(()=>verifyModelPricingReport(wrong,pricingDiscovery));}
assert.throws(()=>verifyModelPricingReport({suites:[]},pricingDiscovery));
assert.throws(()=>verifyModelPricingReport(pricingReport,{suites:[]}));
const pricingSelected=selectCiTests(['workers/auth/src/lib/model-tariffs.js','tests/oma2-q3-model-pricing.spec.js']);
assert.deepEqual(Object.keys(requiredJobs(pricingSelected)),['release-compatibility','worker-validation','browser-validation']);
// Execute the exact named browser branch; fail-fast preserves the discovery/run contract.
const pricingShell=releaseValidationSource().split('      - name: Run selected auth and admin tests\n')[1].split('\n      - name:')[0].split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n').replaceAll('${{ needs.release-compatibility.outputs.canvas_voice }}','false').replaceAll('${{ needs.release-compatibility.outputs.appearance }}','false').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','true');
const pricingTmp=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-pricing-shell-'));
try{
 fs.mkdirSync(path.join(pricingTmp,'test-results'));fs.writeFileSync(path.join(pricingTmp,'npm'),'#!/bin/sh\nprintf "%s\\n" "$*" >> calls\nexit "${FAIL_NPM:-0}"\n',{mode:0o755});
 for(const fail of ['0','37']){fs.rmSync(path.join(pricingTmp,'calls'),{force:true});const result=spawnSync('bash',['-e','-c',pricingShell],{cwd:pricingTmp,env:{...process.env,PATH:pricingTmp+':'+process.env.PATH,FAIL_NPM:fail},encoding:'utf8'});assert.equal(result.status,Number(fail),result.stderr);const calls=fs.readFileSync(path.join(pricingTmp,'calls'),'utf8').trim().split('\n');assert.equal(calls.length,fail==='0'?2:1);assert(calls[0].includes('playwright.model-pricing.config.js --list'));if(fail==='0')assert(calls[1].includes('playwright.model-pricing.config.js --reporter=list,json'));}
}finally{fs.rmSync(pricingTmp,{recursive:true,force:true});}
console.log('Pricing: actual selected shell, both engines and missing/failed/skipped/empty report rejection.');

// Discover the actual combined config. Synthetic result filling checks only
// the acceptance validator; the protected browser job must execute these cases.
{
 const root=new URL('../',import.meta.url).pathname,dir=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-image-pricing-discovery-'));
 try {
  const output=path.join(dir,'discovery.json');
  const result=spawnSync(process.execPath,[path.join(root,'node_modules/@playwright/test/cli.js'),'test','-c','playwright.model-pricing.config.js','--list','--reporter=json'],{cwd:root,env:{...process.env,CI_IMAGE_MODELS:'true',CI_APPEARANCE:'true',PLAYWRIGHT_JSON_OUTPUT_NAME:output},encoding:'utf8',timeout:30000});
  assert.equal(result.status,0,result.stderr);
  const discovery=JSON.parse(fs.readFileSync(output)),cases=[];
  const collect=suite=>{for(const spec of suite.specs||[])for(const test of spec.tests||[])cases.push({file:path.basename(spec.file),title:spec.title,project:test.projectName});(suite.suites||[]).forEach(collect);};discovery.suites.forEach(collect);
  for(const engine of ['chromium','webkit']) {
   const rows=cases.filter(c=>c.project===`${engine}-pricing`);
   for(const file of ['oma2-q3-model-pricing.spec.js','oma2-q3-appearance.spec.js','auth-admin.spec.js','smoke.spec.js','canvas.spec.js'])assert(rows.some(c=>c.file===file),`Missing combined ${engine}/${file}`);
   for(const locale of ['en','de'])for(const file of ['smoke.spec.js','canvas.spec.js'])assert(rows.some(c=>c.file===file&&c.title.includes('GPT Image 2.5')&&c.title.includes(` ${locale} `)),`Missing localized image acceptance ${engine}/${file}/${locale}`);
   assert(rows.some(c=>c.file==='auth-admin.spec.js'&&c.title.includes('GPT Image 2.5 Admin')));
   assert(rows.some(c=>c.file==='auth-admin.spec.js'&&c.title.includes('shows GPT Image 2 controls')),'Legacy GPT Image 2 still selected');
   assert(rows.some(c=>c.title.includes('cold workspace exposes grouped tasks')),'Shared Admin appearance navigation selected');
  }
  const report=structuredClone(discovery),fill=suite=>{for(const spec of suite.specs||[])for(const test of spec.tests)test.results=[{status:'passed'}];(suite.suites||[]).forEach(fill);};report.suites.forEach(fill);
  const selection={modelPricing:true,imageModels:true,appearance:true};verifyModelPricingReport(report,discovery,selection);
  for(const file of ['auth-admin.spec.js','smoke.spec.js','canvas.spec.js','oma2-q3-appearance.spec.js']) {
   const missing=structuredClone(discovery),remove=suite=>{suite.specs=(suite.specs||[]).filter(spec=>path.basename(spec.file)!==file);(suite.suites||[]).forEach(remove);};missing.suites.forEach(remove);
   assert.throws(()=>verifyModelPricingReport(report,missing,selection),`Missing ${file} discovery must block`);
   const failed=structuredClone(report),fail=suite=>{for(const spec of suite.specs||[])if(path.basename(spec.file)===file)for(const test of spec.tests)test.results=[{status:'failed'}];(suite.suites||[]).forEach(fail);};failed.suites.forEach(fail);
   assert.throws(()=>verifyModelPricingReport(failed,discovery,selection),`Failed ${file} must block`);
  }
  console.log(`Combined image/pricing/appearance discovery: ${cases.length} exact cases in both engines; missing or failed selected evidence blocks (discovery only).`);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
}

// Run the real named Worker shell with inert executables. A failure in either
// optional block must terminate the job before any following checks can run.
{
 const shell=block('worker-validation').split('      - name: Run worker route tests\n')[1].split('\n      - name:')[0].split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n')
  .replaceAll('${{ needs.release-compatibility.outputs.appearance }}','true').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','true');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-image-worker-shell-'));
 try {
  const executable='#!/bin/sh\nprintf "%s %s\\n" "$(basename "$0")" "$*" >> calls\ncount=$(wc -l < calls | tr -d " ")\nif [ "$count" = "${FAIL_AT:-0}" ]; then exit 37; fi\nexit 0\n';
  for(const name of ['node','npx','npm'])fs.writeFileSync(path.join(dir,name),executable,{mode:0o755});
  for(const [images,appearance,count] of [['false','false',4],['true','false',7],['false','true',6],['true','true',9]]) {
   for(const fail of [0,...Array.from({length:count},(_,i)=>i+1)]) {
    fs.rmSync(path.join(dir,'calls'),{force:true});
    const result=spawnSync('/bin/bash',['-e','-c',shell],{cwd:dir,env:{...process.env,PATH:dir+':'+process.env.PATH,Q2_RUNTIME_ARTIFACTS:dir,CI_IMAGE_MODELS:images,CI_APPEARANCE:appearance,FAIL_AT:String(fail)},encoding:'utf8'});
    assert.equal(result.status,fail?37:0,result.stderr);
    const calls=fs.readFileSync(path.join(dir,'calls'),'utf8').trim().split('\n');assert.equal(calls.length,fail||count,'Failed Worker check must stop immediately');
    if(!fail){assert.equal(calls.some(c=>c.includes('q2-gpt-image-25.spec.js')),images==='true');assert.equal(calls.some(c=>c.includes('--suite canvas')),images==='true');assert.equal(calls.some(c=>c.includes('--suite appearance')),appearance==='true');}
   }
  }
  console.log('Actual named Worker step: base, image, appearance and combined paths stop at every failed check; optional unselected suites do not run.');
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
}

const {verifyAppearanceReport,verifyAppearanceCandidateReports}=await import('./pages-candidate.mjs');
{
 const shell=block('worker-validation').split('      - name: Run worker route tests\n')[1].split('\n      - name:')[0].split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n')
  .replaceAll('${{ needs.release-compatibility.outputs.appearance }}','true').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','false');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-presentation-worker-shell-'));
 try {
  const executable='#!/bin/sh\nprintf "%s %s\\n" "$(basename "$0")" "$*" >> calls\ncount=$(wc -l < calls | tr -d " ")\nif [ "$count" = "${FAIL_AT:-0}" ]; then exit 37; fi\nexit 0\n';
  for(const name of ['node','npx'])fs.writeFileSync(path.join(dir,name),executable,{mode:0o755});
  for(const [member,count] of [['false',3],['true',5]])for(const fail of [0,...Array.from({length:count},(_,i)=>i+1)]){
   fs.rmSync(path.join(dir,'calls'),{force:true});
   const result=spawnSync('/bin/bash',['-e','-c',shell],{cwd:dir,env:{...process.env,PATH:dir+':'+process.env.PATH,Q2_RUNTIME_ARTIFACTS:dir,CI_MEMBER_ASSETS:member,FAIL_AT:String(fail)},encoding:'utf8'});
   assert.equal(result.status,fail?37:0,result.stderr);
   const calls=fs.readFileSync(path.join(dir,'calls'),'utf8').trim().split('\n');assert.equal(calls.length,fail||count);
   if(!fail)assert.equal(calls.some(call=>call.includes('--suite member-generation')),member==='true');
  }
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
const appearanceDiscovery={suites:[{specs:['chromium','webkit-appearance'].flatMap(projectName=>['oma2-q3-appearance.spec.js','auth-admin.spec.js'].map(file=>({id:projectName+file,file,tests:[{projectName,results:[]}]})))}]};
const appearanceReport=structuredClone(appearanceDiscovery);for(const spec of appearanceReport.suites[0].specs)spec.tests[0].results=[{status:'passed'}];
verifyAppearanceReport(appearanceReport,appearanceDiscovery);
const presentationReports=['test-results/candidate-assets.json','test-results/candidate-auth.json'];
verifyAppearanceCandidateReports(presentationReports,[{suites:[]},appearanceReport],appearanceDiscovery);
assert.throws(()=>verifyAppearanceCandidateReports(presentationReports,[appearanceReport,{suites:[]}],appearanceDiscovery));
assert.throws(()=>verifyAppearanceCandidateReports([presentationReports[0]],[appearanceReport],appearanceDiscovery));
assert.throws(()=>verifyAppearanceCandidateReports([presentationReports[1],presentationReports[1]],[appearanceReport,appearanceReport],appearanceDiscovery));
for(const status of ['failed','skipped','timedOut','interrupted']) {const bad=structuredClone(appearanceReport);bad.suites[0].specs[0].tests[0].results=[{status}];assert.throws(()=>verifyAppearanceReport(bad,appearanceDiscovery));}
for(const fault of ['missing','wrong-project','retry']) {const bad=structuredClone(appearanceReport);if(fault==='missing')bad.suites[0].specs.pop();else if(fault==='wrong-project')bad.suites[0].specs[0].tests[0].projectName='foreign';else bad.suites[0].specs[0].tests[0].results.unshift({status:'failed'});assert.throws(()=>verifyAppearanceReport(bad,appearanceDiscovery),fault);}
assert.throws(()=>verifyAppearanceReport({suites:[]},appearanceDiscovery));assert.throws(()=>verifyAppearanceReport(appearanceReport,{suites:[]}));
const appearanceSelected=selectCiTests(['js/shared/appearance.js','workers/auth/src/lib/appearance-settings.js','css/base/tokens.css','tests/oma2-q3-appearance.spec.js']);
assert.equal(appearanceSelected.policy,'appearance-v1');assert.equal(appearanceSelected.adminRelease,false);
const appearanceJobs=Object.entries(requiredJobs(appearanceSelected)).map(([name,steps])=>({name,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}));
const appearanceExpected={...ordinary,selection:appearanceSelected};
assert.equal(validateSource({...newsEvidence,jobs:appearanceJobs},appearanceExpected).length,2);
for(const name of ['worker-validation','browser-validation']) {
 assert.throws(()=>validateSource({...newsEvidence,jobs:appearanceJobs.filter(job=>job.name!==name)},appearanceExpected));
 for(const conclusion of ['failure','skipped','cancelled'])assert.throws(()=>validateSource({...newsEvidence,jobs:appearanceJobs.map(job=>job.name===name?{...job,conclusion}:job)},appearanceExpected));
}
assert.throws(()=>validateSource({...newsEvidence,jobs:appearanceJobs,mainSha:'d'.repeat(40)},appearanceExpected));
const appearanceContext={...normal,needs:structuredClone(normal.needs)};
Object.assign(appearanceContext.needs['release-compatibility'].outputs,{appearance:'true',homepage:'false',carousel:'false',assets:'false',workers:'true',auth:'true'});
for(const job of ['homepage-validation'])appearanceContext.needs[job].result='skipped';
assert(permits('browser-validation',appearanceContext));assert(permits('deploy',appearanceContext));
const appearanceMediaTools=block('worker-validation').split('      - name: Install Worker media test tools\n')[1].split('      - name:')[0].match(/^        if: (.+)$/m)[1];
assert.equal(Boolean(vm.runInNewContext(appearanceMediaTools.replaceAll('needs.release-compatibility', "needs['release-compatibility']"),appearanceContext)),false,'Appearance must not install unrelated FFmpeg tools');
for(const name of ['worker-validation','browser-validation'])for(const result of ['failure','skipped',undefined]){const ctx={...appearanceContext,needs:structuredClone(appearanceContext.needs)};ctx.needs[name].result=result;ctx.needs['release-compatibility'].result='failure';assert(!permits('deploy',ctx));}

// Actual existing discovery -> execution shell with browser-free fixtures proves
// fresh reports survive Playwright cleanup at the effective per-project paths.
const appearanceShell=block('browser-validation').split('      - name: Run selected auth and admin tests\n')[1].split('\n      - name:')[0].split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n').replaceAll('${{ needs.release-compatibility.outputs.canvas_voice }}','false').replaceAll('${{ needs.release-compatibility.outputs.appearance }}','true').replaceAll('${{ needs.release-compatibility.outputs.model_pricing }}','false');
const appearanceTmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'bitbi-appearance-report-'))),appearanceRoot=new URL('../',import.meta.url).pathname;
try {
 const discoveryCommands=appearanceShell.split('\n').map(line=>line.trim()).filter(line=>line.startsWith('PLAYWRIGHT_JSON_OUTPUT_NAME=test-results/appearance-discovery.json '));
 assert.equal(discoveryCommands.length,1,'One named appearance discovery producer');
 const executionCommands=appearanceShell.split('\n').map(line=>line.trim()).filter(line=>line.startsWith('PLAYWRIGHT_JSON_OUTPUT_NAME=test-results/candidate-auth.json ')&&line.includes('--project=webkit-appearance'));
 assert.equal(executionCommands.length,1,'One named appearance execution caller');
 const commandInputs=command=>command.replace(/^PLAYWRIGHT_JSON_OUTPUT_NAME=\S+ /,'').replace(/ --list(?= |$)/g,'').replace(/ --reporter=\S+/g,'');
 assert.equal(commandInputs(discoveryCommands[0]),commandInputs(executionCommands[0]),'Discovery and actual execution must use identical files/projects/grep/output/worker/retry inputs');
 const discoverAppearance=(command,name)=>{
   const output=path.join(appearanceTmp,name+'.json');
   const escaped="'"+output.replaceAll("'","'\\''")+"'";
   const actual=command.replace(/^PLAYWRIGHT_JSON_OUTPUT_NAME=\S+/,`PLAYWRIGHT_JSON_OUTPUT_NAME=${escaped}`);
   const result=spawnSync('/bin/sh',['-ec',actual],{cwd:appearanceRoot,env:fixtureProcessEnv,encoding:'utf8',timeout:30000});
   assert.equal(result.status,0,result.error?.message||result.stdout+result.stderr);return JSON.parse(fs.readFileSync(output));
 };
 const appearanceCases=report=>{
   const cases=[];const visit=suite=>{for(const spec of suite.specs||[])for(const test of spec.tests||[])cases.push({file:path.basename(spec.file),title:spec.title,project:test.projectName,key:`${test.projectName}:${spec.id}`});(suite.suites||[]).forEach(visit);};(report.suites||[]).forEach(visit);return cases;
 };
 // Baseline discovers the entire dedicated feature spec, irrespective of titles.
 const allAppearance=appearanceCases(discoverAppearance(discoveryCommands[0].replace(' tests/auth-admin.spec.js','').replace(/--grep '[^']*'/,"--grep '.*'"),'all-appearance'));
 const assertScopedAppearance=report=>{
   const cases=appearanceCases(report);
   assert(cases.every(row=>['chromium','webkit-appearance'].includes(row.project)),'Only the two required engines');
   assert(cases.every(row=>['oma2-q3-appearance.spec.js','auth-admin.spec.js'].includes(row.file)),'No unrelated spec may enter appearance acceptance');
   for(const project of ['chromium','webkit-appearance']) {
     const expected=allAppearance.filter(row=>row.project===project).map(row=>row.key).sort();assert(expected.length>0);
     assert.deepEqual(cases.filter(row=>row.project===project&&row.file==='oma2-q3-appearance.spec.js').map(row=>row.key).sort(),expected,'Every feature case must be selected in both engines');
     assert.deepEqual(cases.filter(row=>row.project===project&&row.file==='auth-admin.spec.js').map(row=>row.title),['cold workspace exposes grouped tasks and each group can collapse independently'],'Exactly the existing navigation case, no other Admin tests');
   }
 };
 assertScopedAppearance(discoverAppearance(discoveryCommands[0],'actual-appearance'));
 // Playwright grep includes the project name. The old bare "appearance" also
 // matched every auth-admin test under webkit-appearance; prove that is rejected.
 const oldGrepConfig=path.join(appearanceTmp,'old-grep.config.cjs');
 fs.writeFileSync(oldGrepConfig,`const c=require(${JSON.stringify(path.join(appearanceRoot,'playwright.config.js'))});module.exports={...c,testDir:${JSON.stringify(path.join(appearanceRoot,'tests'))},webServer:undefined,projects:c.projects.map(p=>p.name==='webkit-appearance'?{...p,grep:/appearance|cold workspace exposes grouped tasks/}:p)};`);
 const broadAppearance=discoverAppearance(discoveryCommands[0].replace(/--grep '[^']*'/,"--grep 'appearance|cold workspace exposes grouped tasks'")+` --config '${oldGrepConfig.replaceAll("'","'\\''")}'`,'wrong-project-name-grep');
 assert.throws(()=>assertScopedAppearance(broadAppearance),/Exactly the existing navigation case/);
 fs.mkdirSync(path.join(appearanceTmp,'tests'));fs.mkdirSync(path.join(appearanceTmp,'test-results/appearance-artifacts'),{recursive:true});
 fs.writeFileSync(path.join(appearanceTmp,'package.json'),JSON.stringify({scripts:{'test:static':`node ${JSON.stringify(path.join(appearanceRoot,'node_modules/@playwright/test/cli.js'))} test -c playwright.config.js`}}));
 fs.writeFileSync(path.join(appearanceTmp,'playwright.config.js'),`const c=require(${JSON.stringify(path.join(appearanceRoot,'playwright.config.js'))});module.exports={...c,testDir:__dirname+'/tests',webServer:undefined};`);
 for(const file of ['oma2-q3-appearance.spec.js','auth-admin.spec.js'])fs.writeFileSync(path.join(appearanceTmp,'tests',file),`const {test,expect}=require(${JSON.stringify(path.join(appearanceRoot,'node_modules/@playwright/test'))});test(${JSON.stringify(file==='auth-admin.spec.js'?'cold workspace exposes grouped tasks and each group can collapse independently':'appearance report lifecycle')},async({},info)=>{expect(require('fs').existsSync(require('path').join(info.project.outputDir,'stale.txt'))).toBe(false);expect(info.project.outputDir).toBe(require('path').join(${JSON.stringify(appearanceTmp)},'test-results/appearance-artifacts'));});`);
 for(const file of ['appearance-discovery.json','candidate-auth.json','appearance-artifacts/stale.txt'])fs.writeFileSync(path.join(appearanceTmp,'test-results',file),'stale');
 const executed=spawnSync('/bin/bash',['-e','-c',appearanceShell],{cwd:appearanceTmp,env:{...fixtureProcessEnv,CI:'1'},encoding:'utf8',timeout:30000});
 assert.equal(executed.status,0,executed.error?.message||executed.stdout+executed.stderr);
 const discovered=JSON.parse(fs.readFileSync(path.join(appearanceTmp,'test-results/appearance-discovery.json'))),actual=JSON.parse(fs.readFileSync(path.join(appearanceTmp,'test-results/candidate-auth.json')));
 assert.equal(actual.stats.expected,4);assert.equal(actual.stats.unexpected+actual.stats.skipped+actual.stats.flaky,0);verifyAppearanceReport(actual,discovered);
 assert(!fs.existsSync(path.join(appearanceTmp,'test-results/appearance-artifacts/stale.txt')));
} finally {fs.rmSync(appearanceTmp,{recursive:true,force:true});}
console.log('Appearance: real selected discovery/execution keeps fresh evidence, required native/browser jobs and both engines; missing, failed, retried or wrong-identity acceptance blocks.');

// Area acceptance requires both workspace/Admin controls AND the real Main Help suite.
assert.throws(()=>verifyModelStatusReport(statusReport,statusDiscovery,{modelAreas:true}));
const areaDiscovery=structuredClone(statusDiscovery);
for(const engine of ['chromium','webkit'])areaDiscovery.suites[0].specs.push({id:engine+'-assistant',file:'website-assistant.spec.js',tests:[{projectName:engine+'-status',results:[]}]});
const areaReport=structuredClone(areaDiscovery);for(const spec of areaReport.suites[0].specs)spec.tests[0].results=[{status:'passed'}];
verifyModelStatusReport(areaReport,areaDiscovery,{modelAreas:true});
for(const status of ['failed','skipped','timedOut']){const invalid=structuredClone(areaReport);invalid.suites[0].specs.at(-1).tests[0].results=[{status}];assert.throws(()=>verifyModelStatusReport(invalid,areaDiscovery,{modelAreas:true}));}
