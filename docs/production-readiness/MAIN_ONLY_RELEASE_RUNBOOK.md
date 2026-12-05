# Main-Only Release Runbook

CI acceptance and protected-continuation procedure updated: 2026-09-30.
The broader operator readiness checklist below retains its original scope.

Status: **release procedure, not authorization**. Only the current assignment authorizes its scoped operations. This runbook does not itself approve production readiness, live billing, remote migrations, paid calls, settings/secret changes or rollback.

## Portable local release validation

Owner instruction, 2026-10-04: move equivalently portable release checks to the
development Mac without reducing coverage. The normal authorized command is
`npm run release:local`, after committing the intended inputs on main. It reads
the verified live baseline using existing protected credentials, selects the
complete unpublished range, validates locally, uploads evidence, pushes in the
foreground and starts/reuses the existing `static.yml` continuation once.
`npm run release:preflight` performs the same local acceptance without publication;
a later `release:local` reuses its exact successful receipt. Do not run both suites
or an additional Full dispatch. Direct legacy `release-apply --execute` and Fast UI
reject before testing/deploying; the protected candidate backend continuation remains.

| Execution owner | Checks and reason |
| --- | --- |
| Development Mac, dedicated Linux VM | Existing release/security/dependency/quality/selection checks, static build, native frontend HTTP, selected Worker/FFmpeg/Q2 chain, Linux homepage and the complete carousel matrix, import/link/metadata checks. Commands and conditions live in `config/release-validation.yml`. No decorative Hero automation. |
| Development Mac, native Chromium/WebKit | Existing selected core/Auth/Assets/static user-media browser commands at the locked Playwright version. Linux ARM Chromium cannot decode the required H.264 fixtures. Native preparation checks real decoding before suites and fingerprints Node, locks, OS, browsers and media tools. Full static retains its separate Linux carousel command, including Firefox. |
| Existing GitHub release workflow | Independently verify authenticated local evidence, source tree, full-range selection, all required command/report hashes, current main/base, candidate bytes and committed secrets. These protect the remote publication boundary; they do not repeat local suites. |
| Existing protected deploy/recovery jobs | Owner/environment review, shared write lock, actual backend prerequisites, final live/current-source checks, publication/readback and durable receipt. These require protected production credentials and authoritative live state. |
| Scheduled Full / Memvid | Unchanged workflows, schedule, commands and operation. Full stays independent of per-release local acceptance. No extra dispatch is implied. CodeQL/Dependabot remain independent. |

`npm run release:local:prepare` provisions or verifies Colima profile
`bitbi-release` / Docker context `colima-bitbi-release`, without changing the global
context or the separate media profile. Pins: Node 22.23.1, official Playwright
1.58.2 Noble image by digest; locked root/Auth/AI/Contact/media dependencies in
separately cached installation layers. Linux ARM64 uses the same browser/runtime
versions and CI settings, but browser launch alone does not prove codec support.
The native browser dependency cache and official browser installations persist; each
run gets a disposable home, profile and test server without credentials. A warm check
reuses verified versions/binary hashes; changed inputs require preparation.
The host's physical RAM automatically selects a bounded resource profile:
16–<24 GiB uses `compact-16g-v1` (VM 4 CPUs/4 GiB; test container 4 CPUs/3 GiB),
and >=24 GiB retains `standard-24g-v1` (VM 6 CPUs/12 GiB; container 4 CPUs/10 GiB).
Both retain the 80 GiB VM disk, 1 GiB container shared-memory limit and existing
one-worker browser commands. Hosts below 16 GiB fail before provisioning. A
conflicting running release VM fails without resizing or restarting it; stop and
explicitly reconfigure only `bitbi-release` before retrying. This does not pause
other VMs or services. On constrained hosts, coordinate any separately authorized
temporary test-VM pause and restoration; allocation limits alone do not prove
adequate free capacity, so observe host pressure during setup and acceptance.

Each disposable Linux workspace reuses the selected immutable image's five
dependency installations through container-internal read-only binds, rather than
copying and recursively changing their ownership on every attempt. Both the
workspace paths and image-source aliases are read-only; source/output ownership
is prepared before mounting. Preparation verifies the actual container image,
real paths, mount flags and device/inode identity, rejecting unexpected populated
directories, nested mounts and unknown dependency symlinks. Only the exact native
cache links recorded by the caller may be replaced in the disposable copy; the
original resume checkout is unchanged. There is no writable/install fallback.
Q2 still stages its own isolated dependency copies and retains its escape guards.
This reduces preparation work, not selected coverage or the VM/container limits;
actual memory sufficiency requires measured Linux and native-browser acceptance.

Evidence records and verifies the named profile, host RAM, configured/observed VM
capacity and actual container limits. Changing profiles invalidates resume; it
does not relabel old evidence or change the seven-day freshness rule. Dependency
cache identity remains source/lock/image based, not host-resource based. Changing
the environment manager still changes its existing input hash and cache key.

Affected media images retain their actual Linux AMD64 build/test target. Their
separate fixed 1 CPU/6 GiB test container and exact command-digest contract are
unchanged. Compact hosts reject a selection requiring that private media image
before VM preparation, builds or suites: no selected test is silently omitted.
Use a qualified standard host until compact AMD64 media acceptance is separately
implemented and verified, including concurrent-container memory demand. Compact
environment readiness is not Full/media or current-candidate product acceptance.
Record architecture, not a claimed x64 run.

Only `~/Library/Caches/bitbi-local-release` is shared with the VM; no personal home,
SSH agent or Docker socket is shared with tests. Sources, browser sessions, services
and data are disposable per exact candidate. Tests get no production/GitHub tokens.
Ordinary Linux processes drop all capabilities and disable privilege reacquisition. Q2 alone
uses the reviewed namespace/filesystem/drop-privilege bootstrap under the distinct
`development-mac-v1` container origin, never forged `github-hosted` flags. Full keeps
its existing hosted-origin guard. The preparer retains immutable tool/browser images
and validated installations across reboots; changed lock/tool/image/platform inputs
invalidate only affected cached layers. It does not redownload browsers each run.

After reboot the ordinary command starts the existing VM. To stop it when idle:
`colima stop --profile bitbi-release`. If preparation reports an unsafe mount, stop
that profile and start it with `--activate=false --ssh-agent=false --mount
/Users/bitbi/Library/Caches/bitbi-local-release:w`; do not expand host access. Preserve
`runs/<sha>-<id>/checkpoint.json`, logs and failed attempts. A process lock is acquired
before credential checks or preparation; a concurrent entry fails before any suites.
A dead process lock is recoverable without certifying its unfinished checkpoint. After diagnosing an
interruption, use `npm run release:local -- --resume <directory>`: only exact matching
source/base/toolchain/commands can retain passed commands. Changed source requires
fresh affected acceptance; missing or changed outputs cannot inherit a pass. The
closed `a918c749` migration continuation pins the original failed checkpoint/list
report, exact corrected fixtures and subsequent 3+1 executed JSON results. It
checks the complete 1,408-case discovery union, retains 1,404 unchanged passes,
refreshes changed release checks and completes the remaining native tail. The
subsequent `ed7a7d6a` attempt retains passed FFmpeg and 25 launcher/staging checks;
only its two repaired origin/counterexample cases execute again, followed by the
actual native runtime. `b1efd966` passed the two repaired guards and all 272 native
checks; that exact native checkpoint/report is retained. Before another job
restores the candidate, the adapter verifies both generated/stored byte trees
and removes only the matching disposable `_site`; changed bytes or symlinks fail.
The unchanged selector also requires fresh Auth browser
acceptance after the Worker spec correction; no downstream proof is inferred. Changed product, shared fixture, dependency or command inputs reject
this exception; failed originals remain failed. Archive tools (`zip`, `unzip`)
are checked before suites alongside the browser/media prerequisites. There is
no hosted fallback, blind rerun, or retention of browser/database sessions.

The closed `1b3b6deb` H3 pricing-fixture continuation uses that same `--resume`
entrypoint. Its GPT Image 2.5 dimension loop incorrectly filtered its GPT results for MiniMax H3;
only that exact fixture correction plus bounded release-verifier tooling is
admitted as a direct successor. Original checkpoint, logs, reports, full discovery
and intentional exclusions stay source-pinned under `reuse/test-results/`.
Unchanged first-attempt browser passes are retained; failed, retry-only and
unexecuted required cases remain unresolved until fresh one-worker, zero-retry
execution. A skip is never counted as a pass. Affected tooling/build/byte checks
run again; native static continuation cannot replace the following Linux carousel,
native Canvas Voice journey or final candidate proof. Product assets and hosting
membership must match, allowing only existing source-version token normalization.
UUID-scoped attempts preserve raw discovery, execution and exit records. An
interruption before fresh execution may start a new attempt; one after fresh
execution starts requires diagnosis unless complete raw success is verifiable.
A verified same-source static success can survive a later carousel failure without
repeating those static cases. Final local verification and protected upload/import
read and verify those same raw reports from their actual evidence directory.
No old failed receipt is rewritten, no new pipeline or timeout relaxation exists,
and these continuation guards do not themselves establish publication or live
acceptance.

The exact `b0b16249` verifier-only successor repairs a pre-suite resume rejection:
Docker guest-usable `MemTotal` changed by 8 KiB across a VM restart, although the
configured allocation did not change. Both original and fresh raw observations
must pass the existing resource validator before that single measured value is
normalized for identity comparison. Raw evidence remains intact; profile, host,
VM configuration/CPU, container limits, image and toolchain identities stay exact.
Only the closed verifier/test/documentation follow-up is admitted; original
browser evidence and all unresolved acceptance remain mandatory.

The exact `b8387ec7` proof-tail follow-up retains its completed static/carousel
and native Voice execution after final proof failed on root-owned private
reports. Native output transport validates regular output trees and transfers
ownership only in the disposable Linux `test-results`/`candidate-proofs` trees
to the existing UID/GID 1001 consumer; private 0600/0700 modes and host originals
remain unchanged. Never make reports world-readable or run proof as root.
The actual dispatcher invokes this helper before returning to Linux. Its
guarded Linux regression includes missing-transfer EACCES, unprivileged byte
readback, unrelated-user denial and symlink rejection.

Only a direct transport/caller/verifier/test/documentation successor is admitted.
The failed checkpoint, original bundle and finally-snapshotted candidate/reports
are pinned separately: the failed job had not collected its browser reports into
the bundle. Thirty-four unchanged blocks retain their original execution; the
21 affected tooling/build/proof blocks run on final inputs. Restore only pinned
static/carousel reports after browser candidate restoration clears them. Raw
static attempt and Voice source fields remain `b8387ec7`; the shared final and
import proof verifies those original reports plus the new candidate's exact
membership/hosting and existing version-token-normalized bytes. Missing or
changed reports, source lineage, product inputs, hosting, environment or proof
remain fatal. Preserve the original start time and failed final row; these
guard controls are not completed release or live acceptance.

The `97e0ec95` Auth browser run retained 664 first-attempt passes, with 44 failures
and one retry-only case still unresolved. Native Mac `a4d3f433` repaired 42/43
non-Lab cases; `004ff2ec` repaired only the remaining authorized Admin locale fixture.
Keep all 707 genuine passes and their original reports. A deterministic EN/DE
control confirms a separate Lab pricing-await race: the second rejected UI submission
clears the first submission's busy state. A two-line product fix passed both controls
in a private candidate. Owner-approved final EN/DE acceptance passed at `115eecc5`;
this local result alone was not publication evidence.
The release correction rechecks busy immediately after pricing; it changes no
provider, credit or authentication contract. Exact source pins permit only this
verified guard and the reviewed fixture/tooling changes. The existing successful
production browser proof (`903f4680`, run `37195464481/1`) preserves another 224
unchanged Canvas cases. Full current discovery is bound to the union of retained
and freshly executed cases; missing, failed, skipped or retried cases still block.
Do not run the whole Auth/core suites again. The locale fixture also selects
homepage acceptance: `8c471701` passed 45 applicable Linux cases (five existing
engine-specific exclusions) and 225/245 newly selected core cases. Preserve these
results alongside the other 249 retained core cases. The remaining 20 core failures
were missing public availability in legacy Lab/Models/help fixtures. Reuse the
existing approved fixture and await the complete catalog before measuring it;
retain exact membership and missing/duplicate/substitution countercontrols. Only
those 20 cases and the two unresolved Lab cases required fresh browser execution.
`136def1d` passed 19 corrected cases; `115eecc5` passed the remaining Admin case
and both Lab cases. `e637dce9` completed the full evidence union. No product cases
remain unresolved and none repeat for the import-permission correction.
Source/candidate comparison permits only the reviewed guard and generated cache
version tokens; the frontend Worker/runtime/configuration must remain identical.
The local import verifier resolves asset-size checks against the actual bundled
candidate root. Native frontend proofs wait for process/stream closure before
hashing the persisted log. The initial 28 passing HTTP checks retain their exact
original proof and full log, including its one late response line; the closed
continuation verifies both rather than relabelling or rerunning them. Missing
bundle files, changed logs and incorrect late-output attribution fail executable
controls, including an actual child-process drain check.

Evidence expires after seven days. The existing owner credential uploads a digest-bound
archive as an unpublished draft asset, indexed by a nonproduction GitHub deployment
metadata record (`bitbi-local-validation`). It creates no public release/tag event,
new token, production activation or new workflow. Private draft assets require the
owner-approved `contents: write` permission on `release-compatibility` only; this is
repository-content/release write access, not asset-only read access. Workflow defaults
and other jobs retain their existing permissions. Checkout never persists credentials;
dependency installation disables lifecycle scripts and token environment variables
are restricted to necessary read/import steps. `validationPlan()` checks this boundary
before suites; missing/scoped-down or broadened permissions and skipped import fail.
The hosting review uses this same `verifyImportWorkflow()` contract, rather than a
second blanket rule contradicting the approved importer. Local source `e4ca9f58`
stopped at that stale assertion after 36 passed steps. Its closed permission
continuation retains exact unchanged logs and refreshes affected verifiers/build
metadata before executing the failed hosting check and all unexecuted media/native/
browser work. The pinned failed checkpoint, exact corrected assertion, unchanged
product/workflow/dependencies and command list are enforced; no failed result is
relabelled. Existing `test:local-release` counterchecks reject changed inputs,
forged passes, altered logs/checkpoints and missing evidence. The subsequent
`c5f7535c` run passed hosting and 25/27 launcher cases: stage the new smooth control
and represent its two schema guards in the existing fixture. Its continuation
executes only those two failed launcher cases, then the unexecuted native/media/
browser tail. A pinned frontend manifest/proof plus byte comparison permits only
cache-token rebinding; actual runtime code, asset membership or content changes
invalidate the retained HTTP proof. Local `a2866590` subsequently passed all five
native cases and the actual AMD64 image, plus 208/228 browser cases. Its 20 failures
were exact legacy request bodies missing the new explicit `smoothJoins:false` and
an unqualified checkbox-count assertion. Retain the music-only boundary and require
the new join setting OFF. The closed browser continuation authenticates that failed
report, discovers all 228 cases, and executes only the 20 unresolved identities;
missing, failed, skipped or retry-only replacements block the actual candidate proof.
Product, environment and image/test inputs must remain unchanged. The tested image
keeps its original SHA and digest through import and protected publication; an
explicit publication-to-image association is verified, never a rebuilt or relabelled
claim of fresh testing. Opening a new checkbox must not invalidate unrelated
controls: test their accessible names and independently assert new default behavior.
A Docker image ID is storage-engine dependent: the Mac containerd store returns
an OCI index/manifest ID, while classic Docker returns the config ID after load.
The protected media publisher verifies the authenticated archive association,
Linux/AMD64 platform, complete runtime config and ordered filesystem layers before
push. Matching tags alone never suffice. `test:release-plan` exercises both identities
and wrong-config/layer/platform controls without repeating processor tests.
The closed `e637dce9` continuation permits only the exact reviewed workflow delta,
pins its passed source evidence/manifest/contract log, and permits only generated
cache-version changes in the candidate. Original source identities remain intact.
Retained/imported proof metadata lives under the existing `test-results` boundary;
its file/hash maps must not be scanned as product code. Candidate source still passes
the unchanged secret scanner, including a planted-secret countercheck through the
actual import staging function. The transport correction is separately hash-pinned.
The actual Actions import and protected publication must still succeed; syntax or
local fixtures do not prove draft access. The schema-3 candidate envelope retains the original local manifest,
reports and proof identity; the Actions run/attempt identifies the import, not invented
hosted execution. Missing access/evidence, stale source, failed or incomplete commands,
changed reports/candidate bytes and unsupported setup all block release. Retain the
local checkpoint and transport IDs for reconciliation; never overwrite unknown uploads.

The owner-authorized linearization of `0f0bae56` through `b36082f4` is a closed
exception, not general same-tree equivalence. `local-release-linear.mjs` pins the
original successful evidence and Git objects, proves the identical linear anchor,
and permits only its named release-tool/test/documentation delta. The ordinary
`release:local -- --resume <original-directory>` path preserves all original logs,
reports and identities under `reuse/linear-origin`, reruns affected release/history
checks, rebuilds commit-versioned assets and verifies their exact normalized bytes.
Runtime/dependency/selection changes reject reuse. Fresh frontend HTTP checks and
proof envelopes bind publication to the final candidate; GitHub import independently
verifies the same chain. A cheap fast-forward/linear-history guard runs before
acceptance and again before push; concurrent remote changes still require integration.

Focused controls live in `test:local-release`, existing candidate/workflow/selection
and launcher guards. They exercise real Git/file/report boundaries, invalid transport,
missing prerequisites, failed/skipped commands, legacy wrapper rejection and synthetic
browser-image launch. They do not certify product behavior by discovery alone. An
exact local run records preparation and per-command timings; repeat only the short
`release:local:prepare` readiness command to measure warm reuse. Initial image downloads
and failed provisioning attempts are separate from warm readiness/test timing.
Observed 2026-10-04 warm readiness: Linux 211 ms, native browsers 241 ms; both
reused matching installations. This is setup timing, not an end-to-end speedup. Actual
acceptance/publication is established by that source's receipts and workflow results,
not by this document or a successful upload.


## Purpose

Delivery uses `main` and the existing protected release path; no separate staging environment is mandatory. Verify the task commit, affected prerequisites, tested candidate and required live evidence. Preserve unrelated working drafts; they do not belong in the task commit or candidate.

Production readiness remains **BLOCKED** unless all evidence gates are satisfied and reviewed by a human operator. Live billing readiness remains **BLOCKED**. Current readiness tooling includes a final RC validation matrix, Release Candidate Go/No-Go manifest, local-only production execution dossier, Cloudflare resource model, live-read-only verification plan, and rollback drill. These artifacts help collect evidence; they do not deploy, run remote migrations, call Cloudflare/Stripe/providers, change secrets, execute rollback, or approve readiness.

## Scope

This runbook covers current direct-main release evidence for the static site, Auth Worker, AI Worker, Contact Worker, auth D1 migration checkpoint, Cloudflare bindings/resources, Admin readiness/evidence panels, billing review/reconciliation/evidence controls, AI budget controls, tenant asset evidence, operator timeline, production execution dossier, live-read-only verification, and rollback drill.

Use `npm run release:plan` and `config/release-compat.json` as the current deploy-unit and auth migration checkpoint source.

Static/pages, Auth Worker, AI Worker, Contact Worker, and remote auth migration requirements are release-plan dependent. Repo-supported readiness is not live readiness; Cloudflare resource declarations and Wrangler parity still require operator live evidence.

`.github/workflows/static.yml` owns immutable tested frontend candidates and protected
publication; `config/static-hosting.json` selects the Cloudflare frontend Worker.
Selection uses the whole unpublished range from the last verified successful
publication. Missing/ambiguous provenance fails closed. Its existing protected
continuation may apply supported affected backend/schema prerequisites before the
tested frontend. Preserve owner review, candidate/source guards and the shared
write lock; an acknowledgement is neither authority nor evidence. See
`scripts/lib/backend-continuation.mjs`, `scripts/pages-candidate.mjs` and the current
workflow before execution. Do not redeploy unchanged components.

Contact-only and Auth+Contact changes use the same protected deploy job and backend
receipt. `contact-publication.mjs` admits only the existing Contact configuration,
secret and rate-limiter namespace; it uploads/deploys a version without changing
routes, then verifies active traffic, bundle bytes and triggers. Contact-only skips
Auth/schema/media publication. Pending Auth migrations must be both supported and
present in the candidate delta. `test:release-plan` executes the Contact publisher
and protected-caller counterchecks; a listed plan is not deployment support.

The following CI procedure governs ordinary delivery and explicitly requested
acceptance; the numbered operator readiness checklist is for a separately scoped
broad readiness review, not a blanket suite or deployment authorization for every edit.

## Decorative Hero acceptance

Owner decision, 2026-09-30, supersedes the warning-only policy: remove all
**dedicated decorative homepage Hero video** automated tests, state/decoder/timing
probes, synthetic controls and diagnostics from every engine, local/default
collection, scheduled Full and release. No warning-only run, skipped placeholder,
poster/freeze replacement or native Hero job remains. The actual videos are
unchanged; the unresolved stall is accepted without further investigation. This
coverage decision is not a playback repair and does not recertify failed runs.

Existing functional suites retain independent EN/DE Models navigation, cold
loading, responsive layout and accessibility. Canvas, user-controlled players,
audio, generation, saving, authentication, ownership, credits and security remain
required under their existing selection. Mixed navigation tests have no Hero
playback, poster, video-ready or decoder prerequisites.

`check:homepage-selection` checks actual retained discovery and rejects retired
Hero scenarios in every configured/default collection. Required execution reports
must match functional discovery; missing, malformed, failed, skipped or retried
required cases fail. Full and Fast invoke the report verifier; static candidate
proof uses the same contract. `MEDIA_POLICY=homepage-functional-v3` versions the
manifest boundary and rejects old candidate policies; no `decorativeMedia` proof
or native-Hero artifact is required. Source/run/attempt identity, selected-job
success, candidate bytes, backend prerequisites and protected publication remain
unchanged. Old failed artifacts are historical evidence only.

Before every task push, `npm run test:quality-gates` executes the actual repository
secret scan as well as guard tests. The installed push hook scans each proposed
branch-tip Git tree with the same CI secret rules and file selection, alongside
the existing budgets. Guard unit tests alone are not a repository scan. A clean
working file cannot hide a failing committed blob; diagnostics contain only
path, line and rule. Keep the independent CI secret step and its detection rules.

## CI repair and required acceptance

The website assistant and `/admin/#website-assistant` publish through this same
Auth → frontend path with inference off. Model access does not block the disabled
release; activation still requires genuine access, pricing/terms, explicit spending
approval and EN/DE acceptance. Settings never reset its durable budget. See
[Website assistant](WEBSITE_ASSISTANT.md) for knowledge preview/recovery, scoped
disable and focused checks; fixture success does not authorize activation.

Use this procedure when the assignment explicitly requires CI repair through final
acceptance or publication. Ordinary commit/push still ends after local checks and a
confirmed foreground push, with at most one immediate CI snapshot and unverified
status reported. Explicit acceptance instead includes the requested terminal results;
it does not authorize new production operations, paid calls or protection changes.

1. Read the matching [regression entry](../runbooks/REGRESSION_REGISTER.md). Record
   failing source SHA, run/attempt, job, command and artifacts. Reproduce against the
   actual candidate/runtime. Distinguish product defects from stale fixtures,
   measurements or synchronization using intended user behavior and source contracts.
   A test repair must accept that contract and reject a meaningful broken case;
   preserve coverage, independent assertions, unexpected-request checks and limits.
2. Inspect `package.json`, `scripts/lib/ci-test-selection.mjs` and the consuming
   workflows against the entire unpublished range from the last verified publication.
   Check discovered cases, runtime prerequisites and downstream jobs. Discovery,
   helper mocks and a green prefix of an `&&` chain are not complete acceptance.
   After shared native fixture/schema changes, run the complete small staging/
   launcher guard from that caller before push. The shared local release contract
   schedules it and stops on failure; a passing named-test subset does not certify its
   siblings. Git-tree-dependent checks run on the committed SHA, and static
   currentness/build checks use final inputs. Reuse unchanged product evidence;
   this requirement does not mandate another broad local regression.
3. For full Worker acceptance, use the pinned local root/Auth installations and
   execute both FFmpeg and ffprobe before tests. Scheduled Full retains its
   `bash scripts/setup-media-tools.sh` Ubuntu preparation. Run `node scripts/test-q2-runtime.mjs --preflight` before
   expensive Worker cases. `npm run test:workers` must finish the media-tool check,
   Q4 selection, Playwright routes, real `test:homepage-ffmpeg-processor` 2/5-clip
   exports, then staging/launcher self-tests and native `test:q2-runtime`. A local
   macOS pass does not certify Linux namespace/workerd/D1/R2 acceptance. Narrow
   jobs keep their actual selected callers; do not require this chain for every edit.
4. Browser repairs run the existing selected collection on the built candidate.
   `test:homepage-core` executes audio-player, canvas, oma2-q1-canvas, locale and smoke
   in Chromium/`webkit-canvas`; the local command contract restores `_site` via `STATIC_TEST_ROOT`
   and retains `candidate-homepage.json` plus browser artifacts. Full release selection in
   the local contract runs `test:static` and retains `candidate-static.json`, including the
   core scope. Focused EN/DE and broken-case checks precede the selected collection;
   they do not replace it. Full's
   downstream browser job runs `npm run test:static` after
   security, Worker and selected Linux homepage jobs succeed.
   Shared fixtures must establish fresh feature settings for every affected sibling
   caller. For retained user-media assertions, check the final measurement in each affected
   runtime; local macOS success is not Linux evidence. Use decoded output and broken-signal controls for audio.
5. A main push starts the static workflow, not Full regression. When Full is an
   explicit acceptance requirement, first inspect runs for the exact SHA, then use
   the existing `full-regression.yml` `workflow_dispatch` if no matching requested
   run exists. Record the dispatched run's resolved SHA; do not duplicate a matching
   run or dispatch a second validation pipeline merely to publish.
6. Observe required runs with bounded status checks unless the owner explicitly
   requests asynchronous handoff. In that mode, initiate each required existing
   workflow once for the exact SHA, record links/checkpoint and stop active waiting;
   pending CI/publication remains open. Otherwise inspect completed failures and
   continue scoped repairs. Never report queued/running jobs as acceptance. Keep source/run/attempt, case reports and
   candidate identity together. A failed/skipped required downstream gate is not a
   pass. Report an evidenced review/rights/runner blocker instead of claiming success.
   For explicit publication, finish the existing protected affected-backend/frontend
   continuation, durable receipt and authorized live verification. Reuse matching
   candidate evidence where supported; never redeploy unchanged components for a green run.

The explicitly reviewed Undici7.29.1 →7.30.1 security update is also admitted
under the same unchanged-dev-leaf/runtime-input proof; other minor jumps remain
unsupported. This changes deployment impact, never test/evidence requirements.

The reviewed Undici and exact Sharp 0.35.4 → 0.35.5 security-patch exceptions
change deployment classification only. `scripts/lib/worker-tooling-impact.mjs`
requires immutable Git base/head evidence: the compatible Undici leaf, or Sharp
and its existing native family (libvips packages 1.3.3 → 1.3.4), unchanged
non-target dependencies/compiler inputs, and no application imports of that tool
chain or custom build/resolution path. The Sharp proof can accompany only the
separately reviewed Canvas activation flags; it cannot hide other configuration
changes. Auth/AI selected by product changes still deploy. Contact is omitted only
when its own reachable runtime and configuration remain unchanged.
The existing literal import traversal requires
every reached source to remain byte-identical across base/head; an unrelated
frontend-only shared module does not force an unchanged Worker deployment.
A separate proof of that same reviewed package patch can accompany an already
selected Auth/AI runtime deployment; it never removes that deployment or admits an
unreviewed package/compiler/config change. Unknown or missing evidence retains normal
deployment requirements. Audits and affected Worker tests still run. Existing
`test:release-plan` real-Git controls cover mixed product changes, missing evidence,
runtime/tool imports, custom builds and unsafe fallback; this is not a general
development-dependency exemption.

The exact ws 8.21.0 → 8.23.0 remediation uses the same strict Worker dev-leaf
proof. An independently changed root ws is admitted only when all other root
runtime entries/declarations are unchanged; omitting a Worker additionally
requires no reference to ws or its root dependency ancestors (including
viem/isows), unchanged reachable source and unchanged build/configuration.
Root cross-spawn is a development-only server tool, not a blanket runtime
exemption. The before/after AI and Contact dry-run outputs, source maps, settings
and complete import graphs were compared under identical pinned tools.
`test:release-plan` imports `test-worker-ws-impact.mjs` for real-Git/planner
positive and changed-runtime/config/compiler/root-dependency countercontrols.
Affected Auth still deploys; validation, exact candidate proof, protected review
and the explicit Full acceptance requirement are unchanged.

Executable prevention stays in existing callers: `test:static-deploy-safety`
checks media setup/order and real missing-tool failures across workflow callers;
staging/launcher tests check native admission, chain order and the actual suite/control source plus filesystem-media input closure after required root/Auth dependency preparation; `test:ci-selection`
and `test:release-plan` check affected selection plus unknown-input countercontrols.
Merge confirmed cause, smallest countercheck and remaining uncertainty into the
matching regression entry. Do not replace functional acceptance with prose or add
blanket suites for documentation/cosmetic edits.

## Non-Negotiable Safety Rules

- Do not paste secret values, raw cookies, bearer tokens, API keys, webhook secrets, Stripe signatures, private keys, or raw provider payloads.
- Do not run remote migrations from this runbook.
- Do not enable live billing flags from this runbook.
- Do not call Stripe APIs from this runbook.
- Do not mutate billing event records, credit ledgers, subscription state, checkout records, D1, R2, Queues, Cloudflare settings, GitHub settings, DNS, WAF, or secrets.
- Do not delete billing evidence during rollback.

## Main-Only Deploy Order

1. Verify the intended commit/candidate and preserve unrelated working drafts.
2. Run local preflight.
3. If selected and authorized, verify/apply required D1 prerequisites from `config/release-compat.json` and `npm run release:plan` before dependent backend code.
4. Deploy only required affected backend units in the contract order through the authorized protected process (AI/media before dependent Auth).
5. Publish the same tested frontend candidate through protected continuation only when required by the reviewed release plan.
6. Run the live readiness evidence collector against explicit live URLs.
7. Perform manual admin and member smoke checks required by the reviewed release plan.
8. Record evidence in `docs/production-readiness/EVIDENCE_TEMPLATE.md`.
9. Keep final verdict `BLOCKED`, `MAIN DEPLOYED - EVIDENCE INCOMPLETE`, or `MAIN DEPLOYED - OPERATOR VERIFIED`; never automatically mark production-ready.

## 1. Verify Clean Commit and Worktree

```bash
git branch --show-current
git rev-parse HEAD
git status --short
npm run check:main-release-readiness
```

Do not publish dirty or unverified candidate bytes. Preserve unrelated work and validate the intended Git/candidate inputs; this broad readiness helper's dirty-worktree result is not permission to discard user drafts. `--allow-dirty` is planning evidence only:

```bash
npm run check:main-release-readiness -- --allow-dirty --markdown
```

## 2. Run Local Preflight

```bash
npm run check:js
npm run check:secrets
npm run check:doc-currentness
npm run validate:release
npm run test:release-compat
npm run test:release-plan
npm run test:static-deploy-safety
npm run check:static-deploy-safety
npm run test:readiness-evidence
npm run test:cloudflare-resource-model
npm run test:readiness-dossier
npm run test:rollback-drill
npm run test:release-rc
npm run test:rc-check
npm run test:main-release-readiness
npm run rc:check
npm run release:rc
npm run release:rc:markdown
npm run cloudflare:resource-model
npm run readiness:dossier
npm run release:rollback-drill
npm run release:preflight
npm run release:plan
git diff --check
git status --short
```

Record pass/fail output with branch, commit, operator, and date. Do not paste secret values.

## 3. Build Production Execution Evidence

Generate the RC packet, local evidence packet, and resource model before deployment:

```bash
npm run rc:check
npm run release:rc
npm run release:rc:markdown
npm run readiness:dossier
npm run readiness:dossier:markdown
npm run cloudflare:resource-model
npm run cloudflare:resource-model:markdown
npm run release:rollback-drill
```

These commands are local-only and non-mutating. `rc:check` prints the final local validation matrix by default. The RC manifest supports code-merge/deploy preparation only. The Cloudflare model is repo-declared evidence unless the operator attaches separate live evidence. The rollback drill records placeholders and smoke checks; it does not execute rollback.

## 4. Verify Production D1 Migration Status

The production auth D1 database must be verified through the latest auth migration reported by `config/release-compat.json` before deploying current auth Worker code and before live smoke checks. Record migration names/status only.

This runbook does not provide or authorize a remote migration command. If production is not verified through the release-contract latest migration, stop and record final verdict `BLOCKED`.

## 5. Deploy Auth Worker

Task-specific deployment authority is required. Use the existing protected continuation for supported affected Auth changes; preserve review and dependency guards. Record:

- operator
- date/time
- deployed commit
- auth Worker version/deployment id if available
- rollback target
- whether live billing flags remained disabled

Do not change secrets, bindings, dashboard settings, or live billing flags as part of this checklist unless a separate approved change exists.

## 6. Publish the Tested Frontend, If Required

Use the existing protected `static.yml` path selected by the complete release plan.
Supported affected backend prerequisites precede frontend continuation; unresolved
unsupported prerequisites fail closed. A skipped mixed push does not complete an
explicit publication task. Dependency acknowledgement must reflect handled
prerequisites and never substitutes for authority, proof or owner review.

Preserve exact candidate bytes and selected successful reports, final dependency
guards and the shared publication lock. When supported, `candidate_run_id` /
`candidate_run_attempt` reuse the accepted source candidate without rebuilding or
duplicate validation. Record source and publication run/attempt, active frontend
version/readback and durable deployment receipt. If activation preceded a later
failure, reconcile actual versions and receipts before any continuation; do not
redeploy unchanged backends to obtain new annotations. Hosting/recovery details
remain in [Static hosting migration](../runbooks/STATIC_HOSTING_MIGRATION.md).

For an explicitly reviewed browser-fixture correction, the existing closed repair
continuation can preserve successful source cases and completed upstream jobs. It
requires exact source/run/attempt and artifact digests, unchanged product/build/
backend inputs, reviewed before/after test hashes, complete fresh discovery and
fresh execution of every behaviorally changed, failed or flaky case plus unexecuted
command tails. A reviewed synchronization-only change may retain a passing case
when its assertions, fixture semantics and product bytes are unchanged; pin the
exact diff and retain its original result instead of rerunning it. Its composite proof names the original and new evidence separately; the
old failed run remains failed. Unknown deltas, missing cases, new failures, stale
artifacts or incomplete proof block publication. This is not general permission
to reuse failed candidates or to repeat a failed job until it turns green. The reviewed incident profiles preserve their own immutable provenance; the Omni catalog correction reuses 297 unchanged browser passes plus successful Worker acceptance and executes exactly six repaired Chromium/WebKit cases. Its complete discovery must remain 303 cases. Preparation requires the selected independent proofs only; an unselected homepage job is not fabricated or rerun.

The Canvas merge fixture continuation pins `11f1c54d` / `37150831760/1`:
315 Worker, 188 native and 322 browser passes are retained; only four audition
fixture failures and one DE Chromium deletion-synchronization failure execute.
`test-browser-fixture-repair.mjs --canvas-merge` checks this exact five-case union;
full discovery must still contain 327 cases. No processor/backend/product bytes
change in this correction. The original failed run is never relabelled successful.

Private-media release admission is checked through the authenticated smoke route
before seeding fixed synthetic jobs. Its write-free preflight validates the serving
media source, protocol marker and exact fixtures. Only explicit source mismatch or
the prior handler's exact legacy rejection can be observed within the bounded
readiness window; neither is acceptance. Invalid credentials, fixtures, responses
and output proofs fail closed. Mutating smoke actions are never retried by this
readiness check. Persist fixed action/backend/status/reason diagnostics without
request bodies, private media or credentials. After partial activation, preserve
the original media source/artifact and active-version identity when unchanged
inputs and protected activation provenance are verified; require fresh backend
functional acceptance before frontend continuation. See the `8c0cb42a` incident in
the [regression register](../runbooks/REGRESSION_REGISTER.md).

## 7. Run Live Readiness Evidence Collector

Use explicit URLs only. Do not include credentials in URLs.

```bash
npm run readiness:evidence -- \
  --include-live \
  --static-url https://bitbi.ai/ \
  --auth-worker-url https://bitbi.ai/ \
  --ai-worker-url https://<live-ai-worker-origin>/ \
  --contact-worker-url https://contact.bitbi.ai/ \
  --output docs/production-readiness/evidence/YYYY-MM-DD-main-readiness.md
```

The helper performs opt-in read-only checks and keeps the verdict `BLOCKED`. The post-deploy path is GET-only by default; admin readiness, billing evidence, operations timeline, and tenant evidence checks remain skipped/pending unless an admin cookie is supplied through the environment and redacted from output. Passing this command does not prove production readiness or live billing readiness.

## 8. Manual Admin Smoke Checks

Use a live admin account only after the operator has approved the direct-main smoke window. Redact all user data and never paste cookies or tokens.

Required live smoke areas:

- Admin login and MFA.
- Member AI generation paths in scope for the release: missing/malformed `Idempotency-Key` rejection before provider call.
- Member AI generation paths in scope for the release: valid-key success or safe provider error with no secret/raw prompt evidence.
- Member AI generation paths in scope for the release: same-key duplicate no double debit / replay or suppression when result is available.
- Member AI generation paths in scope for the release: same-key different-body conflict.
- Billing Review Queue list/filter.
- Billing Review Detail.
- Billing Review Resolution on approved test review data only.
- Billing Reconciliation report.
- Admin Control Plane Billing Review UI.
- Admin Control Plane Billing Reconciliation UI.
- No raw payload/signature/secret/card/payment method rendering.
- No Stripe action.
- No credit mutation.

## 9. Evidence Recording

Use:

- `docs/production-readiness/EVIDENCE_TEMPLATE.md`
- `docs/production-readiness/MAIN_ONLY_RELEASE_CHECKLIST.md`
- generated readiness evidence under `docs/production-readiness/evidence/`

Acceptable evidence records names, statuses, ids when safe, timestamps, pass/fail outcomes, and redacted screenshots. Unacceptable evidence includes raw secrets, full raw webhook payloads, unredacted customer data, raw cookies, or Stripe secret/signature values.

## 10. Rollback Strategy

Prepare rollback before deploying:

- Generate `npm run release:rollback-drill` and complete the placeholders before the deployment window.
- Hide or revert the static Admin Control Plane UI if the UI breaks or renders unsafe data.
- Redeploy the previous auth Worker version if an API issue appears.
- Keep live billing flags disabled.
- Do not delete billing provider events, billing reviews, checkout records, credit ledgers, member subscriptions, or reconciliation evidence.
- Do not mutate credit ledgers as rollback.
- Do not delete `member_ai_usage_attempts` rows as rollback.
- Keep migrations additive/forward-only; do not roll back by editing production D1.
- Do not call Stripe as rollback.
- Document whether rollback was required and which artifact/version was restored.

## 11. Final Verdict

Allowed direct-main release verdicts:

- `BLOCKED`
- `MAIN DEPLOYED - EVIDENCE INCOMPLETE`
- `MAIN DEPLOYED - OPERATOR VERIFIED`
- `ROLLBACK REQUIRED`

Do not use `PRODUCTION READY` as an automatic result. Production/live billing readiness remains blocked until all production, Stripe, restore, alert, WAF/RUM, legal/accounting, and remediation evidence gates are complete and reviewed.

## Seedance 2.5 custom output-duration pricing

The existing closed browser continuation pins `22bfa3be` / `37130840933/1`: retain 315 Worker, 188 native and 258 unaffected browser passes; require 59 fresh failed Chromium/WebKit cases and complete 317-case discovery. Public availability must be present in authenticated fixtures. Exact catalog membership retains missing/duplicate/substitution controls; malformed policy still blocks. Save-retry tests await the actual rejected flush before clearing injected errors. One WebKit internal navigation error preceded music assertions: preserve the failed evidence and require fresh execution without retries or relaxed audio limits. Original candidate bytes and protected backend/frontend publication remain mandatory.

Owner decision, 2026-10-03: exact `bytedance/seedance-2.5` uses BITBI's custom
stored-output-duration rule. The four owner rates are USD 0.1028/0.4304 per second
at 480p and 0.2312/0.9676 at 720p (non-video/video input). The unmapped average is
0.4330; the duplicate default does not enter that average. Apply the approved 5%
funding factor once, the central 20% margin, configured FX/net-credit value and
final upward credit rounding. These are owner-supplied rates, not independently
verified Cloudflare metering. No paid provider acceptance was performed.

Forward migration 0099 adds six **Custom configurations**, preserves previous
rules and accepted tariff pins, and advances the pricing revision. Native fixtures
must read that revision; they must not assume a new migrated database starts at
zero. Actual validated video references determine the execution tier. Every run
shows a 30-second reservation ceiling; settlement measures the stored original,
releases unused credits and fails closed for unknown duration/format. Recovery
uses the same pinned price without another inference. Use existing area switches
to stop new work; preserve already-dispatched results and holds for reconciliation.
Do not roll back applied migrations or restore old prices over later Admin edits.

The existing Canvas/model release selection executes Seedance Worker boundaries,
member-generation/model-pricing/Canvas native suites and tagged Chromium/WebKit
controls. `test:ci-selection`, the actual shell countercheck in the runtime launcher,
`test:release-plan` and `test:static-deploy-safety` guard discovery, execution and
0099 → AI → Auth → exact frontend publication. Unchanged media and Contact stay
out of deployment. Local fixture acceptance includes 52 owned references, Auto/
fixed output settlement, queued OFF/running completion, storage recovery and MOV
playback/native audio; it does not establish provider quality or production state.

## Gemini Omni Flash: publication and owner activation

The owner-approved integration targets only `google/gemini-omni-flash` through the
existing Cloudflare binding/Gateway. Admin Lab, Generate Lab and Canvas share
`js/shared/gemini-omni-contract.mjs`: text, first/last frames, ten ordered image
references, independent video editing and audio references; 16:9/9:16 and
360p/720p/1080p/4k. These are implemented adapter inputs, not live provider
acceptance. Generated audio is requested in the instruction, separately from an
uploaded audio reference. There is no duration, seed or audio-toggle parameter;
4k is an output choice, not a native-render claim. Stateful
`previous_interaction_id` continuation is deferred. Only an explicit returned
interaction field is preserved; job/asset/Gateway IDs are never substituted.

Release AI → Auth → the tested frontend using the existing protected continuation.
No new migration, secret, resource or media deployment is needed. Default Omni
readiness in `app_settings` is off for Admin tests and every member capability/
resolution. On 2026-10-03 the owner explicitly authorized platform-wide activation
with all 20 operation/resolution tariffs at 100 credits per request. The audited
runtime setting records that exception, its previous disabled state, and that no
real provider acceptance was performed. This is configuration activation, not
verified provider quality or a known provider cost. Website-assistant public off
is independent and remains off.

In English Admin, use Model Pricing to set **final credits per request** for each
Omni operation/resolution. No factory price is guessed and no second margin is
applied. Reset removes that member tariff and blocks new admissions for it.
Provider cost remains unknown. Existing accepted quotes keep their pinned tariff,
including after edits/reset; uncertain dispatches are never regenerated blindly.
In Model Status, separately enable explicitly initiated Admin tests with a positive
platform-budget reservation. Existing platform caps/switches still apply, without
requiring a member tariff. A completed owned Admin job plus an explicit acceptance
note is required by the ordinary Admin activation API for each member input
capability and resolution; the dated owner/operator exception above did not
remove that API guard or invent acceptance jobs. Review
its actual result; successful storage alone is not quality approval. Admin API
reads and changes retain MFA/CSRF protection, revision conflicts and audit history.
Deactivation blocks fresh dispatches, including queued work checked before the
provider call; it cannot recall a provider request already dispatched. The public
Models overlay additionally requires a usable activated and priced configuration.
Guest session initialization must refresh public tariffs after clearing a prior
snapshot; Admin denial still blocks pricing. Browser-only price-client changes
use the existing model-pricing selection and both-engine pricing suite, without
repeating unchanged Worker/native suites. Added backend/shared/unknown inputs
restore the broader selection.

Private uploads/asset pickers and Canvas roles/order retain ownership and source
version checks. Generate Lab retains Omni settings/reference IDs per signed-in
owner in tab storage, without storing the instruction there. Admin and Canvas use
their existing persisted forms/nodes. Inline output is bounded to 16 MiB by BITBI's
existing receipt transport; HTTPS output uses the existing bounded downloader.
Admin inline bytes use the existing job output reference/cleanup fence. Storage
resumption and duplicate delivery must reuse the same received result.

Acceptance callers: selected Canvas/model branch in `static.yml`,
`q2-gemini-omni.spec.js`, native `--suite member-generation`, `--suite model-pricing`
and `--suite canvas`; tagged Admin/Generate Lab/Canvas cases and Model Pricing in
Chromium/WebKit. Candidate proof requires both workspace and pricing reports.
Synthetic fixtures establish these contracts, never paid/live capability success.
Local native evidence (2026-10-03 working candidate): member-generation 66,
model-pricing 10, Canvas 85 passed. Final Git/run/attempt and production receipts
belong in the task checkpoint; these local counts do not certify CI/publication.

Selection maintenance: the shared `CANVAS_RELEASE_SCOPES`/`canvasReleaseProject`
contract covers workspace and pricing engines in both real discovery and candidate
proof. Existing `test:static-deploy-safety` imports the real `test:homepage-selection`
guard through `test-pages-workflow`; discovery/candidate repairs must execute that
caller on final inputs. The guard discovers tests without running browsers. Do not
add a new coverage file/project only to workflow and proof fixtures: the omitted
discovery comparison caused `37105294832/1` to stop before candidate creation.
Such a pre-candidate failure has no reusable hosted functional acceptance; retain
valid local evidence and execute the still-required CI tail through the existing
workflow, without a duplicate Full dispatch or relabelling skipped jobs.

For the closed completion-metadata repair, `canvas-completion-v1` compares the
complete unpublished Canvas route blobs: only the owned source-version addition
is eligible, alongside its listed merge/Inspector inputs. Other route changes,
processing, billing, model or unknown files restore broader selection. The existing
static workflow executes native `--suite canvas-completion` and all four `Canvas
completion metadata` EN/DE Chromium/WebKit cases on the candidate. Discovery,
execution and candidate proof share this scope; missing/failed/skipped/retried
required cases block publication. Full and ordinary Canvas suites retain the new
regression. The unchanged processor image and previously accepted independent
manual/deletion/ownership behavior need no duplicate local run or media deployment.
Native staging/Images preparation and protected Auth → frontend continuation remain
required. A synthetic provider proves the completion contract, not paid inference.

Prepared paid acceptance proposal, **not executed or authorized by this note**:
after the owner reviews actual account costs, approve a total USD 10 ceiling and
at most three single attempts: (1) text at 360p/16:9 with requested audible content,
(2) first/last frames at 720p/9:16, (3) owned short-video editing plus an audio
reference at 360p. Stop on unknown outcome, rejection, missing retained output or
budget exhaustion; reconcile before another attempt. If verified rates do not
bound a requested attempt within the remaining ceiling, do not submit it. Other
resolutions/reference modes remain off until separately accepted. No autonomous
paid calls, top-ups, model substitution or inferred Cloudflare bill.

## Model area availability

MiniMax H3 Lite (`minimax/h3-lite`) is a separate H3-family catalog entry for
Generation Lab, Canvas and Admin Lab, with the same private-source and durable
job/callback lifecycle. Existing H3 defaults remain unchanged. Lite supports
4–15 seconds at 480P (default) or 768P; its Cloudflare catalog rates checked on
2026-11-11 are $0.025/$0.04 per output second. Existing retail conversion,
reservation and pinned settlement apply independently of H3/custom tariffs.
Text/reference modes require a concrete ratio; first/last-frame mode requires
adaptive. The shared v2 media limits apply, with BITBI retaining its conservative
twelve-file mixed-reference cap. Receipts must match the accepted job's exact
`MiniMax-H3` or `MiniMax-H3-Lite` identity. No new polling, background option,
schema, credential or public-media route is introduced. Main remains the existing
text assistant; its model help derives from the shared member catalog.
Publish changed AI before dependent Auth, then the tested frontend through the
existing protected continuation. Synthetic acceptance does not establish account
entitlement, live provider quality or paid inference. Sources:
[Cloudflare Lite](https://developers.cloudflare.com/ai/models/minimax/h3-lite/) and
[MiniMax v2](https://platform.minimax.io/docs/api-reference/video-generation-v2-create).

Admin → AI & Models → Model status (`/admin/index.html#model-status`) derives its
availability overview from the shared member and runnable Canvas registries.
Generation Lab and Canvas use independent versioned `app_settings` entries; an
absent entry preserves existing eligibility. Invalid state fails closed. Each
mutation compares its own revision, records actor/time and previous state, and
requires Admin/MFA/CSRF without a user-supplied reason. Pricing and Admin Lab remain
independent. Main controls the existing assistant durable mode; its legacy false
deployment flag is a compatibility sentinel, not a second activation veto. Main
starts off; access, terms, prices, approved budgets and real EN/DE acceptance remain
required. Main off preserves independent Admin testing.

OFF omits new-use selectors. Canvas keeps nodes, edges and retained outputs, with
the localized disabled note; downstream reuse does not invoke the source model.
Trusted route/queue context determines the area, never a client workspace header.
Admission and atomic SQL dispatch checks reject OFF before new provider exposure;
undispatched holds use the existing release lifecycle. Dispatched work and retained
output recovery finish/settle normally. Migration 0098 adds guards only: no policy
seeding or data rewrites. Recovery keeps this compatible Auth/schema active; restore
an individual switch through its current revision, never delete policy keys or
roll back to an Auth build that ignores them.

The closed `model-area-availability-v1` selection extends the existing model-status
Worker/browser callers: policy/SQL and native Admin, queue, organization billing,
plus existing Canvas/Admin boundaries; both browser engines exercise Admin, EN/DE
Generation Lab/Canvas and Main Help. `MODEL_STATUS_ASSISTANT=true` includes the
existing Main suite in discovery and execution. Candidate proof requires both
files/engines; failure/skip/missing reports block publication. Unknown billing,
session or provider siblings cannot use this scope; ordinary read-only status and
cosmetic scopes retain their narrower checks. No decorative Hero tests or paid
inference. Native/local fixtures prove enforcement, not live model quality.

### Canvas merge selection and current strands

New exports admit only completed, owned video outputs currently selected on existing
project nodes. Node/run/asset/version identities, not titles or project run history,
define membership. Both manual ordering and “Merge this chain” use the existing
versioned export service. The shared current-graph resolver also controls blue
highlighting; ambiguous/cyclic/broken strands fail explicitly. Native edit/extend
ancestry only prevents duplicated footage. New admission atomically checks the
validated node/graph snapshot; accepted keys, processor retries, saved exports and
originals keep their immutable contract.

Private-media wake acceptance, container acknowledgement, runner acquisition and
job claim are separate receipts. For an exhausted delivery, read the existing
Admin service status and the exact owned export first; preserve any saved final
asset. The existing `POST /api/admin/private-media/service` accepts a scoped
`retryDelivery` object (`jobId`, `expectedDispatchUpdatedAt`, `diagnosticRef`,
stable `requestId`, and initially `dryRun:true`) plus a bounded `reason`.
Execution needs task-specific recovery authorization and the same Admin/MFA/CSRF
guards. It records audit acceptance before preparing a bounded delivery window,
then renews only that activation's post-processing lease. Retry an interrupted
operator request with the same identity; do not reset job attempts or rotate an
unknown activation. This operation does not fix invalid trims, change a recipe,
restart AI inference or alter credits. See
[`retryPrivateMediaDelivery`](../../workers/auth/src/lib/private-media-service.js)
and the private-media entry in the regression register.

Use existing Canvas Worker/native and EN/DE Chromium/WebKit callers for this boundary.
The selection guard distinguishes graph/UI changes from processor changes: unchanged
`center-crop-v1` processing reuses its image and evidence. Do not rebuild/redeploy the
media container for selection or label edits. Publish affected Auth before the tested
frontend and verify current candidates, explicit intent and output through that UI.

### Canvas asset references and persistent sound

Asset Reference capabilities come from owned media metadata. Imported videos use
`nodeId/assetId/version`, never a fabricated run, through the same manual/current
strand export service. Image/music references stay outside video timelines;
replacement revalidates saved input roles and clears obsolete prepared frames.
Per-node original-audio settings and independent background-music fades persist
with the project. New recipe v5 / processor protocol 6 snapshots the OFF-default
Smooth joins setting and `fit-picture-v1` original-audio policy. Owner decision,
2026-10-04: automatically trim even audible overhang to each normalized picture
window, pad short/missing sound, and retain source offsets without stretching.
The old v4 overhang rejection is superseded for new requests; accepted v1–v4
jobs retain their immutable policies. A new explicit export uses a new request
identity; replay of an old request still observes that old job. One continuous
soundtrack avoids per-clip AAC priming offsets. Center-crop remains unchanged.
A 5 ms ramp applies only to a newly cut edge without a user fade; audition and
render use it once. Persisted fit metadata explains shortened audio in EN/DE.
Originals and existing exports are never edited.

Smooth joins reconstructs an eight-frame inner interval from motion anchors on
both sides, without a dissolve, time removal or whole-video interpolation. It requires
coherent motion, a boundary defect and an independently checked decoded improvement.
A pause without a compensating jump, good joins, uncertain motion, cuts and short
clips remain unchanged. The deterministic budget covers the first eight joins,
20–60 fps and up to 1920 × 1080 pixels. The result states the improved/unchanged count;
a decode/compositor failure cannot become a successful fallback. Turning the setting
OFF restores ordinary new exports; it never changes an accepted job or saved file.

Compare join explicitly renders at most three seconds using the same crop, motion
policy, absolute audio/music envelopes and source versions as the full export.
Private comparisons use the existing jobs/quota/reclamation path, do not replace the
full export head, and cannot be saved as a full export. Cache identity includes
ordered sources, versions, mode, sound and policy; durable request aliases preserve
the accepted comparison after a lost reply and later edits. Navigation and settings
changes invalidate the displayed comparison without silently starting another render.
Older exports remain playable/downloadable; changed original audio needs a newly
rendered timeline for audition, not guessed segment timing.

Forward migrations `0100_canvas_asset_audio_exports.sql` and
`0101_canvas_smooth_join_previews.sql` preserve populated jobs, export versions/heads
and quota while admitting real node subjects and private comparisons. Publish the
schema and tested processor before dependent Auth/frontend. The processor negotiates
its claim capability with the serving Auth version during this ordered rollout. Recovery preserves
this additive contract and intentionally retained exports: no downmigration,
original-media deletion or regeneration. Older processor protocols cannot claim recipes beyond their capability;
accepted failed jobs retry their immutable recipe even after graph edits.

The closed `canvas-audio-v1` policy selects native `--suite canvas-audio` (populated
migration, real asset inputs, immutable admission/retry and existing export lifecycle)
and the complete existing Canvas/Q1 Chromium/WebKit collection. Unknown provider,
billing or neighboring runtime inputs restore ordinary impact. Discovery and
candidate proof use the same scope; missing/failed cases fail publication. The
changed private-media image must include `per-clip-audio-decoded` and
`smooth-joins-decoded` evidence from its existing processor test. This checks decoded
hold/jump reduction, unchanged good/still/intentional-pause/cut controls, actual output
replacement (including a deliberately broken compositor), video timestamps, silent
versus meaningful audio overhang for legacy v4, and preview/export envelope agreement. Native D1
checks persistence, strict settings, private reads, snapshot/cache replay and schema;
EN/DE Chromium/WebKit uses the actual Worker and FFmpeg for comparison, playback,
download and Save. Required discovery rejects a removed comparison case. The existing
release-plan guard compares the declared latest migration with the actual protected
publication allowlist and rejects unknown migrations. FFmpeg/ffprobe preparation also precedes actual browser
callers in static, Full and UI-fast. No duplicate Full or unrelated platform suite
is required for this task. Native fixtures remain synthetic provider acceptance;
actual D1/R2, decoded playback/export and live readback are separate evidence.

### Canvas Inspector disclosures and media icons

The Inspector keeps merge selection/order and smooth-join settings inside one
initially closed native disclosure. Export actions, status and completed output
stay outside. A selected successful image/video/music output makes generation
configuration initially collapsible; queued/failed/cancelled first runs do not.
Session-local disclosure preferences survive Inspector rebuilds without changing
project data or render recipes. Rerun errors remain visible beside retained output.
Header SVGs use the resolved media type and 1.2em of the title font; graph anchors
and node geometry are unchanged.

`canvas-inspector-v1` selects the existing Canvas browser caller's 20 EN/DE
Chromium/WebKit cases for these UI boundaries. Source comparison of the complete
published-base range rejects neighbouring generation, graph and export changes.
Discovery/candidate checks reject missing, skipped, duplicated or failed cases.
Existing audio/processor evidence is unaffected; this scope publishes only the
frontend. Full keeps its independent Canvas coverage, whose actions now explicitly
open the new settings disclosures.
The closed `e9642235` fixture continuation retains its 14 Inspector passes plus
four corrected merge passes from `f5507cd3` and two mobile passes from `23576af2`.
The final Sound-test disclosure correction retains all 20 passes; only complete
discovery and affected verifier/build contracts execute again.
Mobile picker actions select the visible card through the existing deck tabs. It uses the candidate server's ranged
`/api/plain/canvas-preview/video.mp4` transport and explicitly opens the mobile
Graph before its keyboard action. Pin original failed report/checkpoint and reviewed
fixture hashes; unchanged product/hosting bytes and all 20 case identities remain
required. A failed original report is never relabelled as passed.

The focused `canvas-audio-fit-v1` selection covers only the closed audio-fit
correction surface. It executes `--suite canvas-audio-fit`, four EN/DE
Chromium/WebKit real Worker/FFmpeg cases, and target AMD64 decoded audio-fit plus
processor/lifecycle checks. Image proof revalidates the complete verified
base-to-candidate range; missing reports, a broader runtime change or incomplete
engine/locale discovery cannot inherit this scope. Scheduled Full retains all
Canvas coverage. No blanket replay of the previous 228 browser passes is needed.
Decoded acceptance covers audible tails, missing/short/delayed/early audio, actual
frame timestamps, mute/gain/fades, smooth off/on and preview/music agreement.
The owner-chain/live receipts remain separate from synthetic fixtures.
For the closed `d54db317` fixture correction, retain the tested AMD64 image, native
API result and two passed EN cases. The original failed report is immutable;
only the two DE music-specific button queries execute again. Existing local
continuation/candidate/import checks bind checkpoint, corrected fixture, complete
four-case discovery and image hashes, reject product/runtime drift, and require
fresh changed-verifier checks. Never re-label the failed source or omit live
owner-chain acceptance.

The fixture-only continuation for `3e6f82ed` / `37189472421/1` retains its 218
browser passes, four Linux native cases and tested processor image. The authenticated
`6ae6dfb0` / `37192908814/1` reports add five repaired passes; only the remaining
DE WebKit asset-audio case executes anew. Both failed runs remain failed. Require
all 224 identities, exact reviewed fixture hashes and all three evidence sources.
For decoded UI measurements, bring the selected player into the narrow Inspector
viewport after distant controls scroll it away; retain frame progress and every
signal/gain/mute/seek/export assertion. This does not certify offscreen Linux
WebKit behavior or claim a native decoder repair. `test-browser-fixture-repair.mjs
--canvas-audio` rejects missing setup, failed/retried/replaced cases and changed
product inputs. Media publication downloads the original authenticated image and
retains its image source SHA independently of the new activation SHA. It must run
fresh production smoke: a browser repair does not imply an older production smoke
fixture exists. Do not rebuild the unchanged image or relabel the failed run.

## Canvas workspace and connection transitions

Canvas coordinates and per-project surface dimensions are independent of view zoom
and media resolution. Migration `0102_canvas_workspace_dimensions.sql` is additive;
legacy projects start at 2400 × 1600 and out-of-bounds content expands the visible
surface without moving nodes. The Inspector/toolbar use measured unscaled card
bounds, including ports; the server fences node membership and geometry during a
resize. Width/height can shrink independently after outer nodes move or disappear.

The shared `canvas-transitions.mjs` catalog permits only bounded presets/parameters.
Its container mirror is byte-checked. Explicit effects belong to exact adjacent
exported node pairs after ancestry omission; they override smoothing only there.
Recipe 6 / processor protocol 7 retain `fit-picture-v1`, overlap picture clocks,
apply original mute/gain/fades once and use complementary linear source-audio
crossfades. Background music fits the final shorter clock. Pair preview uses the
same pipeline and only the selected pair. New settings require a new immutable
job; old exports and None/version-5 jobs retain their behavior. Changed original
sound on an already mixed transition export needs a new export for full-video
audition; the connection preview uses current settings. Music remains adjustable.

The transition selector has 160×90 first-party GIF illustrations and stills,
generated from synthetic A/B scenes with `scripts/generate-canvas-transition-examples.mjs`.
Regeneration is a development action, never a build/runtime render. Keep the
catalog/asset manifest aligned with the actual renderer semantics. The existing
`canvas-transition-examples-v1` selection verifies exact additive control wiring,
decoded assets and EN/DE Chromium/WebKit selection, motion, stale-load and failure
boundaries without provider/export requests or unchanged backend/media suites.
Reduced motion and Flash begin as stills; replay is explicit and affects no job.

No downloaded transition pack/shader is used. Effects compose stock FFmpeg 5.1.9
filters from the existing pinned GPL-enabled/x264 image. Keep its existing package
copyright/source notices; see [FFmpeg licensing](https://ffmpeg.org/legal.html) and
[the pinned filter sources](https://github.com/FFmpeg/FFmpeg/tree/n5.1.9/libavfilter).
The discarded per-pixel radial prototype was too slow; native angular samples
implement the actual radial blur instead of a radial wipe.

The closed `canvas-workspace-transitions-v1` selection runs native D1 schema,
resize-race, admission/immutability/protocol cases; all offered effects with decoded
frames, audio, short-middle and mixed cut/effect cumulative counterchecks in the
target AMD64 image. Export-only repairs select eight EN/DE Chromium/WebKit real
preview/cumulative-export/download/save and observation/recovery cases; workspace
changes retain the workspace interaction cases. Export observation reconnects after
transient read failures and browser visibility/network changes using the same request
identity. After 120 reads it slows polling; it does not abandon accepted work or
submit another render. Permanent access errors and terminal jobs stop observation. Unconfirmed
submissions retain one request identity and are reconciled through an owner-scoped
read before another new export. Previous completed artifacts remain separately
labelled. Deterministic render failures terminate once; classified transient export
faults retry at most three times. Use sanitized stage/attempt diagnostics; never infer
historical stderr, OOM or deadline from a generic error.
Discovery/candidate checks reject missing, skipped, failed or duplicate cases.
Generation/billing changes outside the reviewed route sections widen selection.
Full retains these cases independently; no additional Full dispatch is required.
Use the existing local release/evidence path. Deploy additive schema and tested
processor before dependent Auth/frontend. Recovery keeps the additive columns and
compatible processor; restore an earlier frontend or choose None for new work.
Actual release receipts and private live observations belong in the task checkpoint;
implementation or fixture success alone does not prove publication.


## Canvas production assistant

The Grok 4.7 Canvas assistant and its editable assembly contract are documented in
[Canvas production assistant](CANVAS_AGENT.md). Auth schema, AI/Auth code, private
media image and frontend must advance through the existing protected continuation.
The required schema number remains in `config/release-compat.json`. The existing
queue and scheduled recovery own execution; the browser is an observer. Normal
editing/re-export remains available without the assistant. Keep the core EN/DE
Chromium/WebKit editability regression and real measured-duration/FFmpeg controls
in their ordinary callers. Config readiness, synthetic acceptance and live account
access are separate; no paid inference is implied by publication.

Canvas autonomy uses a short brief plus a hard project credit ceiling. Omitted
length is chosen creatively; ordinary assembly controls expose Creative/Exact
mode. Preserve the immutable paid proposal before preflight, conditional model
constraints and bounded, accounted corrections. Budget amendments bind the
shown ceiling, tariff and project/run revisions; silence or stale tabs cannot
approve spend. Actual ledger charges replace settled allocation ceilings, while
unknown accepted work retains headroom. The authenticated activity observer
replays persisted events and does not own execution. The background provider
route supplies completion summaries only; never describe those as live tokens.
Creative export recipe v8 requires processor protocol v9; old recipes remain
compatible. Required schema stays in the release contract. Use the existing
processor/native/EN-DE browser callers and retain exact-source passing evidence.

For local read-only Cloudflare diagnosis, capture `wrangler auth token --json`
inside the calling process and parse its token field without printing it. The
plain command includes CLI decoration. Check the actual operation with that
credential: a frontend-token D1 denial does not establish the rights of existing
Wrangler OAuth or the protected backend token. Keep results limited to incident
state, timestamps and accounting evidence; never log credential values.
