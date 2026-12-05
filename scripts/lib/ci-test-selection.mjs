import {EXPORT_DELIVERY_POLICY,EXPORT_DELIVERY_FILES,EXPORT_DELIVERY_UNPUBLISHED_FILES,exportDeliverySources,isExportDeliverySource} from './canvas-export-release.mjs';
import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { isMemberModelFastDeployPath } from "./fast-deploy-paths.mjs";
import {isCanvasInspectorChange,isCanvasTransitionExampleChange} from './canvas-inspector-selection.mjs';
import {isCanvasVoiceScope} from './canvas-voice-selection.mjs';

const DOCUMENTATION_FILENAMES = new Set([
  "AGENTS.md",
  "CLAUDE.md",
  "CONTRIBUTING.md",
  "LICENSE",
  "README.md",
]);

export const CURSOR_ENVIRONMENT_FILE = '.cursor/environment.json';
const CURSOR_INSTALL = 'if [ -f .nvmrc ]; then . "$HOME/.nvm/nvm.sh" && nvm install; fi && npm ci';

// A development-only setup is not a product/runtime change. Keep this exact
// reviewed shape closed: unknown hooks, commands and neighboring files stay broad.
export function isCursorDependencySetup(sources) {
  const reviewed = text => {
    if (typeof text !== 'string' || text.length > 2048) return false;
    try {
      const value = JSON.parse(text);
      return value?.name === 'bitbi' && value.install === CURSOR_INSTALL
        && Object.keys(value).sort().join(',') === 'install,name';
    } catch { return false; }
  };
  return !!sources && (sources.before === null || reviewed(sources.before)) && reviewed(sources.after);
}

export function cursorEnvironmentSources(base, head, cwd = process.cwd()) {
  try {
    const git = args => execFileSync('git', args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
    const read = ref => {
      const entry = git(['ls-tree', ref, '--', CURSOR_ENVIRONMENT_FILE]);
      if (!entry) return null;
      if (!entry.startsWith('100644 blob ')) throw new Error('Unsupported development setup file mode');
      return git(['show', `${ref}:${CURSOR_ENVIRONMENT_FILE}`]);
    };
    if (base) {
      const candidate = git(['rev-parse', '--verify', `${head || 'HEAD'}^{commit}`]);
      return {before: read(git(['merge-base', base, candidate])), after: read(candidate)};
    }
    const target = path.join(cwd, CURSOR_ENVIRONMENT_FILE);
    const info = fs.lstatSync(target);
    if (!info.isFile() || (info.mode & 0o111)) return null;
    return {before: read('HEAD'), after: fs.readFileSync(target, 'utf8')};
  } catch { return null; }
}

const ROOT_STATIC_FILES = new Set([
  "404.html",
  "_worker.js",
  "index.html",
  "pricing.html",
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
  "llms-full.txt",
]);

const STATIC_BUILD_RELATED_FILES = new Set([
  "scripts/build-static-site.mjs",
  "scripts/lib/asset-version.mjs",
  "scripts/test-asset-version.mjs",
  "scripts/validate-asset-version.mjs",
]);

// Keep this aligned with the shared Worker impact map in release-plan.mjs.
const SHARED_WORKER_FILE_MAP = new Map([
  ['config/website-assistant.json', ['auth']],
  ['js/shared/consumer-contract.mjs', ['auth']],
  ['workers/shared/website-assistant-knowledge.mjs', ['auth']],
  ['workers/shared/website-assistant-content.mjs', ['auth']],
  ['workers/shared/website-assistant-version.mjs', ['auth']],
  ['workers/shared/website-assistant-contract-version.mjs', ['auth']],
  ['js/shared/website-assistant-context.mjs', ['auth']],
  ['js/shared/canvas-export.mjs', ['auth']],
  ['js/shared/canvas-audio.mjs', ['auth']],
  ['js/shared/canvas-audio-fit.mjs', ['auth']],
  ['js/shared/canvas-transitions.mjs', ['auth']],
  ['services/homepage-ffmpeg-processor/canvas-diagnostics.mjs', ['auth']],
  ['js/shared/canvas-workspace.mjs', ['auth']],
  ['js/shared/canvas-smooth-joins.mjs', ['auth']],
  ["js/shared/appearance-contract.js", ["auth"]],
  ["js/shared/model-pricing-catalog.mjs", ["auth"]],
  ["js/shared/model-tariff.mjs", ["auth", "ai"]],
  ["js/shared/seedance-25-contract.mjs", ["auth", "ai"]],
  ["js/shared/seedance-25-pricing.mjs", ["auth"]],
  ["js/shared/gemini-omni-contract.mjs", ["auth", "ai"]],
  ["js/shared/gemini-omni-pricing.mjs", ["auth"]],
  ["workers/shared/ai-caller-policy.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent-plan.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent-metering.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-assistant-fable.mjs", ["auth", "ai"]],
  ["js/shared/canvas-assistant-models.mjs", ["auth", "ai"]],
  ["js/shared/canvas-conversation-decision-intent.mjs", ["auth"]],
  ["js/shared/canvas-notification-contract.mjs", ["auth"]],
  ["js/shared/canvas-grok-admission.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent-dialogue.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent-actions.mjs", ["auth", "ai"]],
  ["js/shared/canvas-agent-control-intent.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/legacy/creative-briefing-v1.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/core.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/manifest.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/creative-briefing.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/conversation-actions.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/project-explanations.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/incident-explanation.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/terminal-transition.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/story-and-continuity.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/model-selection.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/canvas-editing.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/generation-and-recovery.mjs", ["auth", "ai"]],
  ["workers/shared/canvas-agent/skills/review-and-export.mjs", ["auth", "ai"]],
  ["workers/shared/fable-chat-contract.mjs", ["auth", "ai"]],
  ["workers/shared/fable-chat-memory-contract.mjs", ["auth", "ai"]],
  ["js/shared/admin-ai-contract.mjs", ["auth", "ai"]],
  ["js/shared/ai-image-models.mjs", ["auth"]],
  ["js/shared/flux-2-max-identity.mjs", ["auth"]],
  ["js/shared/generation-model-order.mjs", ["auth"]],
  ["js/shared/image-dimensions.mjs", ["auth", "ai"]],
  ["js/shared/durable-rate-limit-do.mjs", ["auth", "contact"]],
  ["js/shared/generation-timeout.mjs", ["auth", "ai"]],
  ["js/shared/public-media-contract.mjs", ["auth"]],
  ["js/shared/remote-media-policy.mjs", ["auth"]],
  ["js/shared/request-body.mjs", ["auth", "ai", "contact"]],
  ["js/shared/worker-observability.mjs", ["auth", "ai", "contact"]],
]);

const WEBSITE_ASSISTANT_FILES = new Set([
  'config/website-assistant.json', 'config/website-assistant-sources.json',
  'workers/shared/website-assistant-knowledge.mjs', 'workers/shared/website-assistant-version.mjs',
  'workers/shared/website-assistant-content.mjs',
  'workers/shared/website-assistant-contract-version.mjs', 'js/shared/website-assistant-context.mjs',
  'js/shared/website-assistant.js', 'css/components/website-assistant.css', 'tests/website-assistant.spec.js',
  'workers/auth/src/routes/website-assistant.js', 'workers/auth/src/lib/website-assistant-policy.js',
  'workers/auth/src/lib/website-assistant-provider.js', 'workers/auth/src/lib/website-assistant-budget.js',
  'workers/auth/src/lib/website-assistant-control.js', 'tests/website-assistant-control.test.mjs',
  'js/pages/admin/website-assistant.js', 'css/admin/website-assistant.css', 'tests/admin-website-assistant.spec.js',
  'tests/website-assistant-budget.test.mjs', 'tests/website-assistant-knowledge.test.mjs',
  'tests/website-assistant-build.test.mjs',
  'tests/website-assistant-provider.test.mjs', 'tests/website-assistant-route.test.mjs',
  'tests/website-assistant-runtime.mjs', 'tests/helpers/website-assistant-control.mjs',
  'tests/helpers/website-assistant-fixture.mjs', 'tests/helpers/website-assistant-policy.mjs',
  'tests/helpers/website-assistant-http-fixture.mjs',
  'tests/fixtures/website-assistant/questions.json', 'scripts/check-website-assistant-knowledge.mjs',
  'scripts/check-website-assistant-contract.mjs',
]);

const STATIC_PREFIXES = [
  "account/",
  "admin/",
  "assets/",
  "canvas/",
  "css/",
  "de/",
  "fonts/",
  "generate-lab/",
  "js/",
  "legal/",
];

const AUTH_FRONTEND_PREFIXES = [
  "account/",
  "admin/",
  "css/account/",
  "css/admin/",
  "de/account/",
  "js/pages/account/",
  "js/pages/admin/",
  "js/pages/pricing/",
];

const AUTH_FRONTEND_FILES = new Set([
  "js/pages/index/video-create.js", "js/pages/index/soundlab-create.js", "js/pages/index/studio.js",
  "js/shared/member-generation-client.js", "js/shared/member-generation-status.js",

  "css/pages/pricing.css",
  "de/pricing.html",
  "pricing.html",
]);

// These exact member-workspace files own smoke/locale and authenticated save
// behavior, not the decorative homepage media or its native decoder matrix.
// Registry, shared runtime and unknown neighboring files retain ordinary impact.
const GENERATE_LAB_UI_FILES = new Set([
  "generate-lab/index.html", "de/generate-lab/index.html",
  "css/pages/generate-lab.css", "js/pages/generate-lab/main.js",
  "js/pages/generate-lab/model-help.js",
]);

const CANVAS_UI_FILES = new Set([
  "canvas/index.html", "de/canvas/index.html",
  "js/pages/canvas/agent.js", "js/pages/canvas/agent-copy.js",
  "css/pages/canvas.css", "js/pages/canvas/main.js", "js/pages/canvas/api.js",
  "js/pages/canvas/full-video.js", "js/pages/canvas/workflow.js", "js/pages/canvas/video-frame.js", "js/pages/canvas/video-input.js",
]);

// Closed Canvas generation/provider/storage integration scope. Unknown runtime/billing inputs
// continue through ordinary impact selection; chat and native D1 are exercised.
const CANVAS_TEXT_FILES = new Set([
  'js/pages/admin/video-input-controls.js', 'tests/fixtures/model-availability.json',
  'tests/helpers/model-pricing-control.mjs', 'workers/auth/src/lib/model-provider-prices.js',
  // Seedance 2.5 uses the existing durable generation / Canvas acceptance.
  'js/shared/seedance-25-contract.mjs', 'js/shared/seedance-25-pricing.mjs',
  'js/shared/seedance-25-controls.js', 'workers/auth/src/lib/seedance-25-output.js',
  'workers/auth/migrations/0099_seedance_25_custom_tariffs.sql',
  'tests/q2-seedance-25.spec.js', 'tests/helpers/seedance25-model-controls.cjs',
  'tests/fixtures/media/seedance-output.mov',

  'js/shared/model-pricing-catalog.mjs', 'js/shared/model-pricing-client.js',
  'js/shared/models-overlay.js', 'workers/auth/src/routes/ai.js',
  'workers/shared/website-assistant-content.mjs', 'tests/website-assistant-knowledge.test.mjs',
  'workers/shared/website-assistant-version.mjs',
  // Omni shares the existing Canvas/Admin/member generation and pricing callers.
  'js/shared/gemini-omni-contract.mjs', 'js/shared/gemini-omni-pricing.mjs',
  'js/shared/omni-reference-upload.js', 'js/pages/admin/gemini-omni-controls.js', 'js/pages/admin/gemini-omni-lab.js',
  'js/pages/admin/model-pricing.js', 'js/pages/admin/model-status.js',
  'workers/auth/src/lib/gemini-omni-readiness.js', 'workers/auth/src/lib/gemini-omni-media.js',
  'workers/auth/src/routes/ai/reference-video-upload.js', 'workers/auth/src/routes/model-pricing.js',
  'tests/q2-gemini-omni.spec.js', 'tests/helpers/omni-model-controls.cjs',
  'tests/model-pricing-runtime.mjs', 'tests/oma2-q3-model-pricing.spec.js',
  'tests/appearance-runtime.mjs', 'tests/admin-model-status-runtime.mjs',

  // Member music uses the existing Canvas/member native and dual-engine jobs.
  // No media-container or decorative homepage inputs change in this slice.
  'js/shared/member-music-contract.mjs', 'js/shared/member-music-controls.js',
  'js/shared/model-tariff.mjs', 'workers/auth/src/lib/model-tariffs.js',
  'workers/auth/src/lib/request.js', 'workers/ai/src/routes/music.js',
  'workers/auth/src/lib/canvas-contributors.js', 'js/pages/canvas/graph.js', 'css/pages/canvas.css',
  'js/pages/assets-manager/main.js', 'tests/q2-member-music.spec.js', 'tests/model-pricing.spec.js',
  'tests/helpers/elevenlabs-member-control.mjs', 'tests/helpers/canvas-contributors-control.mjs',
  'tests/fixtures/media/member-music.mp3', 'tests/fixtures/media/member-music.opus',
  'tests/helpers/homepage-media-server.mjs',
  'tests/q4-stream-receipts.spec.js', 'tests/q4-stream-selection.spec.js', 'tests/helpers/q4-video-jobs.js',
  'tests/rel01/routes/workers.spec.js', 'tests/helpers/release-transition-legacy-contract.cjs',
  'services/homepage-ffmpeg-processor/canvas-full-video.mjs',
  'services/homepage-ffmpeg-processor/canvas-full-video.test.mjs',
  'js/shared/canvas-export.mjs', 'workers/auth/src/lib/canvas-export-recipes.js',
  'workers/auth/migrations/0096_canvas_export_versions.sql',
  'workers/auth/migrations/0097_canvas_preview_base.sql', 'workers/auth/src/lib/canvas-preview-base.js',
  'js/pages/canvas/music-preview.js', 'js/pages/canvas/music-preview-worklet.js',
  'tests/helpers/canvas-music-preview.cjs', 'tests/fixtures/media/canvas-preview.mp4',
  'tests/fixtures/media/canvas-audition-native-input.json',
  'tests/fixtures/media/canvas-preview.webm', 'tests/fixtures/media/canvas-preview-loud.wav',
  'workers/auth/src/routes/ai/asset-details.js',
  // Shared generation controls + typed owner assets reuse BOTH existing
  // acceptance jobs; no decorative carousel/provider execution is changed.
  'js/shared/generation-model-order.mjs', 'js/shared/image-dimensions.mjs',
  'js/shared/asset-type-view.js', 'js/shared/saved-assets-browser.js',
  'js/shared/studio-deck.js', 'css/account/assets-manager.css',
  'js/pages/index/studio.js', 'tests/assets-manager-focused.spec.js',
  'generate-lab/index.html', 'de/generate-lab/index.html',
  'tests/helpers/generation-selectors.cjs', 'tests/oma2-q3-model-pricing.spec.js',
  'tests/helpers/gpt-image25-ui.cjs',
  'workers/auth/src/lib/flux-schnell-provider.js', 'workers/auth/src/routes/ai/helpers.js',
  'tests/member-generation.cases.js',
  'scripts/check-route-policies.mjs','scripts/test-homepage-ffmpeg-processor.mjs',
  'services/homepage-ffmpeg-processor/Dockerfile','workers/auth/src/lib/asset-storage-quota.js',

  'workers/auth/src/lib/private-video-references.js', 'workers/auth/src/routes/private-video-references.js',
  'workers/auth/migrations/0093_add_private_video_references.sql',
  'services/homepage-ffmpeg-processor/video-reference.mjs','services/homepage-ffmpeg-processor/video-reference.test.mjs',
  'tests/fixtures/media/h3-overrun.mp4','tests/fixtures/media/h3-prepared.mp4',

  'tests/helpers/h3-model-controls.cjs',
  'tests/fixtures/media/h3-reference.mp4', 'tests/fixtures/media/h3-frame.png',
  'tests/helpers/q2-runtime/linux-hosted.mjs',
  // H3 reuses Canvas/member durable jobs, central pricing and owned media inputs.
  'js/shared/minimax-h3.mjs', 'js/shared/h3-reference-controls.js',
  'js/shared/member-generation-client.js', 'js/shared/locale.js',
  'workers/auth/src/lib/ai-usage-policy.js',
  'workers/auth/src/lib/h3-reference-metadata.js',
  'workers/auth/src/lib/minimax-h3-callback.js',
  'workers/auth/src/lib/h3-provider-result.js', 'workers/auth/src/lib/canvas-video-jobs.js',
  'workers/ai/src/routes/video-task.js',
  'workers/auth/src/lib/grok-video-output.js',
  'workers/auth/wrangler.jsonc',
  'tests/helpers/q2-runtime/control.mjs',
  'workers/auth/src/index.js',
  'workers/ai/src/lib/invoke-ai-video.js',
  'workers/auth/src/lib/ai-video-jobs.js',
  'workers/auth/migrations/0092_pin_video_source_inputs.sql',
  'js/pages/generate-lab/grok-video-controls.js',
  'js/pages/generate-lab/model-help.js',
  'js/shared/grok-imagine-video-15-preview-pricing.mjs',
  'js/shared/grok-imagine-video-pricing.mjs',
  'js/shared/member-model-exposure.mjs',
  'js/shared/canvas-video-input.mjs',
  'js/pages/canvas/video-input.js',

  // Generate Lab role accounting and existing thumbnail/preview consumers; native
  // Canvas/member tests cover the shared D1/R2 leases and deletion boundaries.
  'admin/index.html',
  'js/pages/admin/private-media-service.js',
  'js/shared/auth-api.js',
  'workers/auth/src/routes/ai/quota.js',
  'workers/auth/src/routes/ai/music-generate.js',
  'workers/auth/src/routes/ai/video-generate.js',
  'workers/auth/src/routes/private-media-service.js',
  'workers/auth/src/routes/homepage-hero-videos.js',
  'workers/auth/src/routes/canvas-video-processing.js',
  'workers/auth/src/lib/media-preview-jobs.js',
  'workers/auth/src/lib/memvid-stream-preview-dispatch.js',
  'workers/auth/src/lib/memvid-stream-preview-jobs.js',
  'workers/auth/src/lib/memvid-stream-upload-receipts.js',
  'workers/auth/src/lib/member-generation-posters.js',
  'workers/auth/src/lib/private-media-service.js',
  'workers/auth/src/lib/private-media-smoke.js',
  'workers/auth/src/lib/canvas-video-processing.js',
  'workers/auth/src/lib/canvas-merge-selection.js',
  'js/pages/canvas/merge-clips.js',
  'workers/auth/migrations/0091_separate_thumbnail_processing.sql',
  'workers/media/src/index.js',
  'workers/media/wrangler.jsonc',
  'services/homepage-ffmpeg-processor/processor.mjs',
  'services/homepage-ffmpeg-processor/private-media-runner.mjs',
  'services/homepage-ffmpeg-processor/private-media-runner.test.mjs',
  'tests/helpers/private-media-control.mjs',
  'tests/helpers/member-generation-control.mjs',
  'tests/member-generation-runtime.mjs',
  'js/pages/canvas/api.js',
  'js/pages/canvas/full-video.js',
  'js/pages/canvas/workflow.js',
  'js/pages/admin/ai-lab.js',
  'js/pages/generate-lab/main.js',
  'js/pages/generate-lab/model-registry.js',
  'js/shared/ai-image-models.mjs',
  'js/shared/ai-model-pricing.mjs',
  'js/shared/grok-imagine-image-2-pricing.mjs',
  'workers/ai/src/lib/invoke-ai.js',
  'workers/auth/src/lib/admin-ai-image-credit-pricing.js',
  'workers/auth/src/lib/admin-ai-video-sources.js',
  'workers/auth/src/lib/ai-text-assets.js',
  'workers/auth/src/lib/canvas-media-storage.js',
  'workers/auth/src/lib/canvas-video-input.js',
  'workers/auth/src/lib/canvas-video-output.js',
  'workers/auth/src/lib/ai-cost-operations.js', 'scripts/test-ai-cost-policy.mjs', 'scripts/test-ai-cost-operations.mjs',
  'workers/auth/src/lib/member-generation-jobs.js',
  'workers/auth/src/lib/member-generation-storage.js',
  'workers/auth/src/lib/r2-cleanup.js',
  'workers/auth/src/routes/ai/assets-read.js',
  'workers/auth/src/routes/ai/folders-read.js',
  'workers/auth/src/routes/ai/images-write.js',
  'workers/auth/src/routes/ai/lifecycle.js',
  'workers/auth/migrations/0090_add_canvas_private_outputs.sql',
  'workers/auth/src/app/route-policy.js',
  'config/release-compat.json',
  'workers/auth/src/routes/admin.js',
  'tests/helpers/auth-worker-harness.js',
  'tests/helpers/canvas-processing-control.mjs', 'tests/helpers/canvas-video-control.mjs', 'tests/helpers/canvas-music-control.mjs',
  'tests/helpers/canvas-completion-control.mjs', 'tests/helpers/canvas-completion-ui.cjs',
  'tests/q2-lifecycle.spec.js',
  'tests/auth-admin.spec.js',
  'tests/helpers/private-media-ui.js', 'tests/helpers/grok-image-controls.cjs',
  'tests/smoke.spec.js',
  'playwright.config.js',
  'js/pages/canvas/main.js', 'js/shared/canvas-model-contract.mjs', 'js/shared/help-menu.js',
  'js/shared/grok-text-contract.mjs', 'js/shared/admin-ai-contract.mjs',
  'workers/shared/grok-chat-contract.mjs', 'workers/shared/chat-model-contract.mjs',
  'workers/ai/src/lib/grok-chat.js', 'workers/ai/src/routes/text.js',
  'workers/auth/src/routes/canvas.js', 'workers/auth/src/routes/ai/text-generate.js',
  'workers/auth/src/routes/admin-ai.js', 'tests/workers.spec.js',
  'tests/grok-chat-workers.spec.js', 'tests/canvas.spec.js', 'tests/oma2-q1-canvas.spec.js',
  'tests/helpers/q2-runtime/canvas.mjs', 'tests/helpers/q2-runtime/environment.mjs', 'scripts/test-q2-runtime-launcher.mjs',

  'tests/q4-runtime-stream.mjs',
  'tests/helpers/q2-runtime/linux-hosted.mjs',
  'tests/helpers/q2-runtime/linux-runtime-child.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py',
  'tests/helpers/q2-runtime/runner.mjs',
]);

// Closed pricing-control integration: quote/admission/settlement, Admin editor
// and the existing cross-surface calculators. Security/ledger/provider changes
// outside this list keep ordinary wider acceptance, including forced Full.
const MODEL_PRICING_FILES = new Set([
  'admin/index.html',
  'css/admin/model-pricing.css',
  'js/pages/admin/model-pricing.js',
  'js/pages/admin/main.js',
  'js/pages/admin/router.js',
  'js/pages/admin/nav.js',
  'js/pages/admin/ai-lab.js',
  'js/pages/canvas/main.js',
  'js/pages/canvas/api.js',
  'js/pages/generate-lab/main.js',
  'js/pages/index/studio.js',
  'js/pages/index/video-create.js',
  'js/pages/index/soundlab-create.js',
  'js/shared/auth-api.js',
  'js/shared/model-pricing-client.js',
  'js/shared/model-pricing-catalog.mjs',
  'js/shared/model-tariff.mjs',
  'js/shared/ai-model-pricing.mjs',
  'js/shared/canvas-model-contract.mjs',
  'js/shared/gpt-image-2-pricing.mjs',
  'js/shared/grok-imagine-image-2-pricing.mjs',
  'js/shared/grok-imagine-image-pricing.mjs',
  'js/shared/grok-imagine-video-15-preview-pricing.mjs',
  'js/shared/grok-imagine-video-pricing.mjs',
  'js/shared/happyhorse-t2v-pricing.mjs',
  'js/shared/minimax-h3.mjs',
  'js/shared/music-2-6-pricing.mjs',
  'js/shared/pixverse-v6-pricing.mjs',
  'js/shared/seedance-2-pricing.mjs',
  'workers/auth/src/app/route-policy.js',
  'workers/auth/src/index.js',
  'workers/auth/src/routes/admin-ai.js',
  'workers/auth/src/routes/admin.js',
  'workers/auth/src/routes/ai/images-write.js',
  'workers/auth/src/routes/ai/text-generate.js',
  'workers/auth/src/routes/ai/video-generate.js',
  'workers/auth/src/routes/model-pricing.js',
  'workers/auth/src/lib/model-tariffs.js',
  'workers/auth/src/lib/model-provider-prices.js',
  'workers/auth/src/lib/ai-usage-attempts.js',
  'workers/auth/src/lib/member-ai-usage-attempts.js',
  'workers/auth/src/lib/admin-ai-idempotency.js',
  'workers/auth/src/lib/ai-usage-policy.js',
  'workers/auth/src/lib/ai-video-jobs.js',
  'workers/auth/migrations/0094_model_pricing.sql',
  'config/release-compat.json',
  'tests/model-pricing.spec.js',
  'tests/model-pricing-runtime.mjs',
  'tests/oma2-q3-model-pricing.spec.js',
  'tests/helpers/model-pricing-control.mjs',
  'tests/helpers/auth-worker-harness.js',
  'tests/helpers/q2-runtime/control.mjs',
  'tests/helpers/q2-runtime/environment.mjs',
  'tests/helpers/q2-runtime/runner.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py',
  'tests/helpers/q2-runtime/linux-runtime-child.mjs',
  'tests/helpers/q2-runtime/linux-hosted.mjs',
  'playwright.config.js',
  'playwright.workers.config.js',
  'playwright.model-pricing.config.js',
  'scripts/test-q2-runtime-launcher.mjs',
]);

// Image adapters share the pricing admission/storage paths, not video processors.
// Only this explicit integration set can add image acceptance to pricing.
const IMAGE_MODEL_FILES = new Set([
  'css/admin/admin.css','css/pages/generate-lab.css',
  'js/shared/gpt-image-25-contract.mjs','js/shared/gpt-image-25-pricing.mjs',
  'js/shared/admin-ai-contract.mjs','js/shared/ai-image-models.mjs',
  'js/pages/generate-lab/model-registry.js','js/pages/canvas/asset-picker.js',
  'js/pages/admin/gpt-image25-controls.js','js/pages/index/category-ghost-models.js',
  'js/pages/canvas/image-references.js','js/pages/canvas/workflow.js',
  'workers/shared/gpt-image-25.mjs','workers/ai/src/index.js',
  'workers/ai/src/lib/invoke-ai.js','workers/ai/src/lib/responses.js',
  'workers/ai/src/lib/validate.js','workers/ai/src/routes/image.js',
  'workers/auth/src/lib/gpt-image-25-sources.js','workers/auth/src/lib/image-delivery-recovery.js','workers/auth/migrations/0095_retained_image_delivery.sql',
  'js/shared/member-generation-status.js','js/shared/locale.js',
  'workers/auth/src/lib/ai-dispatch-state.js','workers/auth/src/lib/member-generation-jobs.js',
  'workers/auth/src/lib/ai-image-credit-pricing.js',
  'workers/auth/src/lib/admin-ai-image-credit-pricing.js',
  'workers/auth/src/routes/canvas.js',
  'workers/auth/src/routes/ai/generated-image-save-reference.js',
  'tests/q2-gpt-image-25.spec.js','tests/helpers/q2-runtime/canvas.mjs',
  'tests/helpers/q2-runtime/image25-ai-binding.mjs',
  'tests/auth-admin.spec.js','tests/smoke.spec.js','tests/canvas.spec.js',
  'tests/helpers/gpt-image25-ui.cjs',
]);

// Cross-segment appearance is not an Admin-reader scope. All five hosted
// surfaces, shared overlays and the guarded D1 settings route run in the
// existing browser/Worker jobs. Unknown or generation/security inputs stay broad.
const APPEARANCE_FILES = new Set([
  'account/assets-manager.html',
  'account/credits.html',
  'account/forgot-password.html',
  'account/organization.html',
  'account/profile-settings.html',
  'account/profile.html',
  'account/reset-password.html',
  'account/verify-email.html',
  'admin/index.html',
  'canvas/index.html',
  'de/account/assets-manager.html',
  'de/account/credits.html',
  'de/account/forgot-password.html',
  'de/account/organization.html',
  'de/account/profile-settings.html',
  'de/account/profile.html',
  'de/account/reset-password.html',
  'de/account/verify-email.html',
  'de/canvas/index.html',
  'de/generate-lab/index.html',
  'de/index.html',
  'de/legal/datenschutz.html',
  'de/legal/imprint.html',
  'de/legal/privacy.html',
  'de/legal/terms.html',
  'de/pricing.html',
  'generate-lab/index.html',
  'index.html',
  'legal/datenschutz.html',
  'legal/imprint.html',
  'legal/privacy.html',
  'legal/terms.html',
  'pricing.html',
  'css/base/tokens.css',
  'css/base/appearance.css',
  'css/admin/appearance.css',
  'js/shared/appearance-contract.js',
  'js/shared/appearance.js',
  'js/shared/auth-api.js',
  'js/pages/admin/appearance.js',
  'js/pages/admin/main.js',
  'js/pages/admin/router.js',
  'js/pages/admin/nav.js',
  'workers/auth/src/lib/appearance-settings.js',
  'workers/auth/src/routes/appearance.js',
  'workers/auth/src/index.js',
  'workers/auth/src/app/route-policy.js',
  'config/release-compat.json',
  'tests/appearance.spec.js',
  'tests/appearance-runtime.mjs',
  'tests/oma2-q3-appearance.spec.js',
  'tests/helpers/appearance.js',
  'tests/auth-admin.spec.js',
  'playwright.config.js',
  'playwright.workers.config.js',
  'scripts/test-q2-runtime-launcher.mjs',
  'tests/helpers/q2-runtime/runner.mjs',
  'tests/helpers/q2-runtime/linux-hosted.mjs',
  'tests/helpers/q2-runtime/linux-runtime-child.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py',
]);

// Reviewed settings/composer/shared-preview path. Use the union of the existing
// appearance and Assets acceptances, never let the first branch drop the other.
// Session, pricing, provider, graph, dependency and unknown inputs stay broad.
const WORKSPACE_PRESENTATION_FILES = new Set([
  'account/wallet.html', 'de/account/wallet.html', 'css/account/assets-manager.css', 'css/base/appearance.css',
  'js/pages/admin/appearance.js', 'js/pages/generate-lab/main.js', 'js/pages/profile/main.js',
  'js/shared/appearance-contract.js', 'js/shared/appearance.js', 'js/shared/auth-api.js', 'js/shared/help-menu.js',
  'js/shared/member-generation-status.js', 'js/shared/asset-preview-details.js',
  'js/shared/mobile-media-grid-overlay.js', 'js/shared/saved-assets-browser.js', 'js/shared/studio-deck.js',
  'js/shared/wallet/wallet-controller.js', 'js/shared/wallet/wallet-ui.js', 'js/shared/wallet/wallet-workspace.js',
  'js/shared/wallet/wallet-visibility.js', 'workers/auth/src/lib/appearance-settings.js',
  'workers/auth/src/lib/asset-preview-details.js', 'workers/auth/src/routes/ai/asset-details.js',
  'workers/auth/src/routes/ai.js', 'workers/auth/src/routes/ai/images-write.js',
  'tests/appearance-runtime.mjs', 'tests/appearance.spec.js', 'tests/oma2-q3-appearance.spec.js',
  'tests/helpers/appearance.js', 'tests/assets-manager-focused.spec.js', 'tests/asset-preview-details-runtime.mjs',
  'tests/member-generation-runtime.mjs', 'tests/oma2-q1-member.spec.js', 'playwright.assets.config.js',
  'tests/member-generation.cases.js', 'tests/helpers/auth-worker-harness.js',
  'tests/helpers/q2-runtime/linux-hosted.mjs', 'scripts/test-q2-runtime-launcher.mjs',
]);

const AUTH_SHARED_PATTERNS = [
  /(?:^|\/)auth(?:-|\/|\.)/,
  /(?:^|\/)session(?:-|\/|\.)/,
  /(?:^|\/)wallet(?:-|\/|\.)/,
];

const HOMEPAGE_CORE_TEST_FILES = new Set([
  "tests/helpers/canvas-voice-browser.cjs",
  "tests/helpers/canvas-media-policy-ui.cjs", "tests/helpers/canvas-workspace-ux-ui.cjs",
  "tests/helpers/canvas-notifications-ui.cjs", "tests/helpers/canvas-export-lifecycle-ui.cjs", "tests/helpers/canvas-inspector-ui.cjs",
  "tests/helpers/canvas-completion-ui.cjs", "tests/helpers/canvas-smooth-ui.cjs", "tests/helpers/canvas-workspace-transitions-ui.cjs",
  "tests/helpers/canvas-audio-ui.cjs", "tests/helpers/canvas-transition-examples-ui.cjs",
  "tests/helpers/canvas-music-preview.cjs",
  "tests/helpers/canvas-agent-ui.cjs", "tests/helpers/canvas-agent-model-recovery-ui.cjs", "tests/helpers/canvas-agent-autonomy-ui.cjs", "tests/helpers/canvas-assembly-editing-ui.cjs",
  "tests/helpers/canvas-conversation-budget-ui.cjs",
  "tests/helpers/canvas-conversation-persisted-ui.cjs", "tests/helpers/canvas-conversation-observer-ui.cjs", "tests/helpers/canvas-conversation-natural-ui.cjs",
  "tests/audio-player.spec.js",
  "tests/canvas.spec.js",
  "tests/oma2-q1-canvas.spec.js",
  "tests/locale.spec.js",
  "tests/smoke.spec.js",
]);

// These homepage-only consumers do not own shared Auth/Admin behavior.
// Functional coverage runs in Linux Chromium/WebKit.
const HOMEPAGE_FUNCTIONAL_FILES = new Set([
  'tests/helpers/model-help-contract.cjs',
  'tests/helpers/generate-lab-session.cjs',
  'css/components/news-pulse.css', 'js/shared/news-pulse.js',
  'tests/homepage-carousel-focused.spec.js', 'tests/homepage-creation-stream-anchor.spec.js',
  'tests/homepage-media-loading.spec.js', 'playwright.homepage.config.js',
]);

const CAROUSEL_FILES = new Set([
  "css/pages/index.css",
  "de/index.html",
  "index.html",
  "js/pages/index/category-carousel.js",
  "js/pages/index/category-ghost-models.js",
  "js/pages/index/explore-order.js",
  "js/pages/index/gallery.js",
  "js/pages/index/main.js",
  "js/pages/index/public-media-wall.js",
  "js/pages/index/soundlab.js",
  "js/pages/index/video-gallery.js",
  "playwright.carousel.config.js",
  "playwright.homepage-performance.config.js",
  "tests/homepage-performance-contract.spec.js",
]);

const ASSETS_MANAGER_PAGE_FILES = new Set([
  "account/assets-manager.html",
  "css/account/assets-manager.css",
  "de/account/assets-manager.html",
  "js/pages/assets-manager/main.js",
]);

const ASSETS_MANAGER_SHARED_FILES = new Set([
  "js/shared/auth-api.js", "js/shared/locale.js",
  "js/shared/member-generation-client.js", "js/shared/member-generation-status.js",

  "js/shared/help-menu.js",
  "js/shared/saved-assets-browser.js",
  "js/shared/storage-format.js",
]);

const AUTH_TEST_FILES = new Set([
  "tests/oma2-q3-appearance.spec.js",
  "tests/oma2-q3-model-pricing.spec.js",
  "tests/oma2-q1-member.spec.js",
  "tests/oma2-q3-newsfeed.spec.js",
  "tests/oma2-q3-model-status.spec.js",
  "tests/auth-admin.spec.js",
  "tests/wallet-nav.spec.js",
  "tests/oma2-q3-shell.spec.js",
  "tests/oma2-q3-workflows.spec.js",
  "tests/oma2-q3-context.spec.js",
  "tests/oma2-q3-media.spec.js",
  "tests/oma2-q3-ai.spec.js",
  "tests/oma2-q3-ai-compare-view.spec.js",
  "tests/oma2-q3-registration.spec.js",
  "tests/oma2-q3-auth-lifecycle.spec.js",
]);

// Both execute through the existing **/workers.spec.js discovery: one directly,
// the other via tests/release-transition/workers.spec.js. Keep these identities
// exact; an unreviewed neighboring fixture must retain full selection.
const EXACT_WORKER_TEST_FILES = new Set([
  'tests/q2-canvas-voice-contract.spec.js', 'tests/q2-canvas-voice-conversation.spec.js',
  'tests/helpers/canvas-voice-conversation-control.mjs', 'tests/helpers/canvas-voice-settings-control.mjs',
  'tests/helpers/canvas-voice-text-control.mjs', 'tests/helpers/canvas-voice-route-control.mjs',
  'tests/helpers/canvas-voice-tools-control.mjs',
  'tests/q2-canvas-voice-accounting.spec.js','tests/helpers/canvas-voice-accounting-control.mjs',
  'tests/helpers/canvas-voice-allowance-control.mjs','tests/helpers/canvas-voice-owner-control.mjs','tests/helpers/canvas-voice-resumption-control.mjs',
  'tests/canvas-voice-settings.test.mjs', 'tests/canvas-voice-audio.test.mjs',
  'tests/canvas-voice-provider.test.mjs', 'tests/canvas-voice-relay.test.mjs',
  'tests/q2-billing-pack.spec.js',
  'tests/q2-canvas-media-policy.spec.js', 'tests/helpers/canvas-agent-media-policy-control.mjs',
  'tests/q2-canvas-media-action-policy.spec.js', 'tests/helpers/canvas-agent-media-action-policy-control.mjs',
  'tests/q2-canvas-reliability.spec.js', 'tests/helpers/canvas-notifications-control.mjs',
  'tests/helpers/canvas-project-lifecycle-control.mjs', 'tests/helpers/canvas-agent-explanation-control.mjs',
  'tests/helpers/canvas-incident-control.mjs',
  'tests/helpers/canvas-agent-plan-interpretation-control.mjs',
  'tests/helpers/canvas-agent-plan-correction-review-control.mjs',
  'tests/rel01/routes/workers.spec.js',
  'tests/helpers/release-transition-legacy-contract.cjs',
  'tests/q2-canvas-agent-readiness.spec.js',
  'tests/helpers/canvas-agent-readiness-control.mjs',
  // Contact mail header policy. Exact path only; unreviewed neighbors stay full.
  'tests/contact-mail.spec.js',
]);

const WORKER_TEST_PREFIXES = [
  "tests/q2-canvas-media-completion.spec.js", "tests/helpers/canvas-agent-media-completion-control.mjs",
  "tests/grok-chat-workers.spec.js",
  "tests/q2-canvas-agent-provider.spec.js", "tests/q2-canvas-agent.spec.js", "tests/q2-processor-capability.spec.js", "tests/canvas-assembly.test.mjs",
  "tests/q2-canvas-agent-preflight.spec.js", "tests/helpers/canvas-agent-preflight-control.mjs",
  "tests/q2-canvas-agent-autonomy.spec.js", "tests/helpers/canvas-agent-autonomy-control.mjs",
  "tests/q2-canvas-agent-model-operation.spec.js", "tests/helpers/canvas-agent-model-operation-cases.mjs",
  "tests/q2-canvas-agent-conversation.spec.js", "tests/helpers/canvas-agent-conversation-control.mjs",
  "tests/helpers/canvas-agent-conversation-recovery-control.mjs",
  "tests/helpers/canvas-agent-natural-control.mjs",
  "tests/helpers/canvas-agent-action-recovery-control.mjs",
  "tests/q2-canvas-agent-action-recovery.spec.js",
  "tests/q2-canvas-agent-dialogue-provider.spec.js",
  "tests/helpers/canvas-agent-settlement-review-control.mjs", "tests/q2-canvas-agent-settlement-review.spec.js",
  "tests/q2-canvas-settlement-operator.spec.js",
  "tests/q2-canvas-h3-operator.spec.js", "tests/q2-canvas-agent-h3-recovery.spec.js", "tests/helpers/canvas-agent-h3-recovery-control.mjs",
  "tests/q2-canvas-assistant-migration.spec.js", "tests/helpers/canvas-assistant-migration-control.mjs", "tests/helpers/canvas-assistant-model-control.mjs",
  "tests/q2-canvas-conversation-decisions.spec.js", "tests/helpers/canvas-conversation-decisions-control.mjs",
  "tests/q2-canvas-image-scheduling.spec.js", "tests/helpers/canvas-image-scheduling-control.mjs", "tests/helpers/image-capacity-mock.js",
  "tests/appearance.spec.js", "tests/appearance-runtime.mjs",
  "tests/model-pricing.spec.js", "tests/model-pricing-runtime.mjs", "tests/helpers/model-pricing-control.mjs",
  "tests/helpers/q2-runtime/",
  "tests/member-generation.cases.js",
  "tests/member-generation-runtime.mjs",
  "tests/fixtures/media/member-video-poster.webp",
  "tests/fixtures/media/member-image.png",
  "tests/helpers/member-generation-control.mjs",
  "tests/helpers/canvas-video-control.mjs", "tests/helpers/canvas-processing-control.mjs",
  "tests/q4-",
  "tests/helpers/q4-",
  "tests/fable-chat-",
  "tests/helpers/auth-worker-harness.js",
  "tests/helpers/sqlite-d1.js",
  "tests/workers.spec.js",
  "tests/admin-ai-save-operations.spec.js",
  "tests/admin-model-status.spec.js", "tests/admin-model-status-runtime.mjs",
];

// These exact release-only inputs are exercised by the always-required release
// contract tests and native static-host runtime check. Unknown automation is broad.
const RELEASE_TOOLING_FILES = new Set([
  'scripts/lib/canvas-agent-release.mjs',
  'scripts/lib/doc-currentness.mjs', 'scripts/test-doc-currentness.mjs',
  'scripts/test-canvas-agent-release.mjs',
  'config/release-validation.yml', 'scripts/local-release.mjs', 'scripts/local-release.Dockerfile', 'scripts/release-preflight.mjs',
  'scripts/lib/local-release-plan.mjs', 'scripts/lib/local-release-environment.mjs',
  'scripts/lib/local-release-workspace.mjs', 'scripts/test-local-release-workspace.mjs',
  'scripts/lib/local-release-evidence.mjs', 'scripts/lib/local-release-transport.mjs',
  'scripts/lib/local-release-browser.mjs',
  'scripts/lib/release-validation-source.mjs', 'scripts/test-local-release.mjs',
  'scripts/lib/quality-gates.mjs', 'scripts/lib/release-compat.mjs',
  '.github/workflows/static.yml', '.github/workflows/ui-fast-deploy.yml',
  'scripts/lib/ci-test-selection.mjs', 'scripts/select-ci-tests.mjs',
  'scripts/test-ci-test-selection.mjs', 'scripts/test-release-compat.mjs', 'scripts/pages-candidate.mjs',
  'scripts/lib/release-plan.mjs', 'scripts/lib/worker-tooling-impact.mjs', 'scripts/test-release-plan.mjs',
  'scripts/check-static-deploy-safety.mjs', 'scripts/release-apply.mjs', 'scripts/frontend-release.mjs',
  'scripts/lib/media-repair-source.mjs', 'scripts/lib/frontend-receipts.mjs', 'scripts/private-media-image.mjs',
  'scripts/lib/contact-publication.mjs', 'scripts/test-contact-publication.mjs', 'scripts/test-contact-release.mjs',
  'scripts/lib/backend-continuation.mjs', 'scripts/lib/backend-publication.mjs', 'scripts/lib/image-delivery-acceptance.mjs', 'scripts/lib/media-publication.mjs',
  'scripts/lib/media-activation-reuse.mjs', 'scripts/test-media-activation-reuse.mjs',
  'scripts/lib/completed-media-continuation.mjs', 'scripts/test-completed-media-continuation.mjs',
  'scripts/lib/canvas-export-readiness.mjs',
  'scripts/test-pages-candidate.mjs', 'scripts/test-pages-workflow.mjs', 'scripts/test-static-deploy-safety.mjs',
  'scripts/validate-site-references.mjs',
  'scripts/lib/frontend-hosting.mjs', 'scripts/lib/frontend-source.mjs', 'scripts/test-frontend-hosting.mjs',
  'scripts/test-frontend-review.mjs', 'scripts/lib/fast-deploy-paths.mjs',
  'scripts/lib/homepage-test-selection.mjs', 'scripts/check-homepage-selection.mjs', 'scripts/test-homepage-selection.mjs',
]);

// Reviewed Admin-reader production surface and its release-only follow-up.
// This is a closed path set, not a generic scripts/workflow exemption. Any
// additional runtime, dependency, security or unknown input uses normal impact.
const ADMIN_READER_PRODUCTION = new Set([
  'admin/index.html', 'css/admin/newsfeed.css', 'js/pages/admin/main.js',
  'js/pages/admin/newsfeed.js', 'js/pages/admin/router.js',
]);
const ADMIN_READER_VALIDATION = new Set([
  '.github/workflows/static.yml', 'playwright.config.js', 'playwright.carousel.config.js',
  'playwright.admin-release.config.js', 'scripts/lib/ci-test-selection.mjs',
  'scripts/select-ci-tests.mjs', 'scripts/pages-candidate.mjs',
  'scripts/test-ci-test-selection.mjs', 'scripts/test-pages-candidate.mjs',
  'scripts/test-pages-workflow.mjs', 'scripts/lib/release-plan.mjs',
  'scripts/test-release-plan.mjs', 'tests/oma2-q3-newsfeed.spec.js',
  'tests/helpers/homepage-media-server.mjs',
]);

// Member storage/card domain: real route security + durable queue tests and the
// shared card/picker browser path. Unknown inputs still use ordinary impact.
const MEMBER_ASSET_PRODUCTION = new Set([
  'js/pages/canvas/asset-picker.js', 'css/components/assets-picker.css',
  'account/assets-manager.html', 'de/account/assets-manager.html',
  'css/account/assets-manager.css', 'js/shared/saved-assets-browser.js',
  'workers/auth/src/lib/asset-names.js', 'workers/auth/src/lib/ai-text-assets.js',
  'workers/auth/src/lib/member-generation-jobs.js',
  'workers/auth/src/routes/ai/files-read.js', 'workers/auth/src/routes/ai/images-write.js',
  'workers/auth/src/routes/ai/video-generate.js', 'workers/auth/src/routes/ai/music-generate.js',
]);
const MEMBER_ASSET_VALIDATION = new Set([
  // Shared picker presentation/call sites: both Canvas suites execute in the
  // existing assets browser job. API, graph/workflow and model contracts are
  // deliberately excluded from this closed frontend set.
  'canvas/index.html', 'de/canvas/index.html', 'css/pages/canvas.css', 'js/pages/canvas/main.js',
  'generate-lab/index.html', 'de/generate-lab/index.html', 'css/pages/generate-lab.css',
  'tests/canvas.spec.js', 'tests/oma2-q1-canvas.spec.js',
  'js/shared/mobile-media-grid-overlay.js', // existing detail export consumed by shared audio cards

  'playwright.assets.config.js', 'tests/assets-manager-focused.spec.js',
  'tests/auth-admin.spec.js', 'tests/locale.spec.js', // existing targeted Assets neighbors in this domain
  'tests/member-generation.cases.js', 'tests/member-generation-runtime.mjs',
  'tests/helpers/member-generation-control.mjs', 'tests/helpers/auth-worker-harness.js', 'scripts/lib/release-plan.mjs',
  'scripts/test-q2-runtime.mjs', 'scripts/test-q2-runtime-launcher.mjs',
  'tests/helpers/q2-runtime/runner.mjs', 'tests/helpers/q2-runtime/linux-hosted.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py', 'tests/helpers/q2-runtime/linux-runtime-child.mjs',
]);

// The shared public detail window has its own bounded browser/HTTP contract.
// This does not classify homepage controllers or arbitrary shared files as narrow.
const PUBLIC_MEDIA_DETAIL_FILES = new Set([
  'js/pages/index/public-media-detail-panel.js', 'js/pages/index/video-gallery.js',
  'css/pages/index.css', 'js/shared/locale.js',
  'tests/public-media-dialog.spec.js', 'playwright.public-media.config.js',
  'tests/fixtures/media/detail-original.mp4', 'tests/workers.spec.js', 'tests/smoke.spec.js',
  'scripts/lib/release-plan.mjs', 'config/release-compat.json',
]);

// Informational workspace/help changes have a bounded, build-bound browser check.
// Model contracts, pricing, shared runtime and unknown files remain outside it.
const WORKSPACE_HELP_FILES = new Set([
  'generate-lab/index.html', 'de/generate-lab/index.html', 'css/pages/generate-lab.css',
  'js/pages/generate-lab/main.js', 'js/pages/generate-lab/model-help.js',
  'js/shared/help-menu.js', 'js/shared/locale.js', 'tests/smoke.spec.js', 'tests/locale.spec.js',
  'playwright.workspace.config.js', 'scripts/lib/release-plan.mjs',
]);

function normalizeFile(value) {
  return String(value || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
}

function normalizeFiles(files) {
  return [...new Set((files || []).map(normalizeFile).filter(Boolean))].sort();
}

function hasPrefix(file, prefixes) {
  return prefixes.some((prefix) => file === prefix.slice(0, -1) || file.startsWith(prefix));
}

function isDocumentation(file) {
  const basename = path.posix.basename(file);
  return file.startsWith("docs/")
    || file.startsWith("github-actions-stuck-evidence/")
    || file.startsWith(".github/ISSUE_TEMPLATE/")
    || file.startsWith(".github/PULL_REQUEST_TEMPLATE/")
    || DOCUMENTATION_FILENAMES.has(basename)
    || file.endsWith(".md");
}

function isStaticSource(file) {
  return ROOT_STATIC_FILES.has(file) || hasPrefix(file, STATIC_PREFIXES);
}

function isWorkerTest(file) {
  if (EXACT_WORKER_TEST_FILES.has(file)) return true;
  if (['scripts/test-q2-runtime.mjs', 'scripts/test-q2-runtime-launcher.mjs',
    'scripts/setup-media-tools.sh', 'scripts/check-media-tools.mjs'].includes(file)) return true;
  return WORKER_TEST_PREFIXES.some((entry) => (
    entry.endsWith("/") ? file.startsWith(entry) : file === entry || file.startsWith(entry)
  ));
}

function addReason(selection, suite, file, reason) {
  selection[suite] = true;
  selection.reasons[suite].push(`${file}: ${reason}`);
}

function selectFullRegression(selection, file, reason) {
  selection.full = true;
  selection.reasons.full.push(`${file || "<no changed files>"}: ${reason}`);
}

// Read-only Admin observations: real guarded route/native SQL plus both UI engines.
// Unknown/shared generation, billing, identity or registry inputs cannot use this scope.
const ADMIN_STATUS_FILES = new Set([
  'admin/index.html','css/admin/model-status.css','js/pages/admin/model-status.js',
  'js/pages/admin/main.js','js/pages/admin/router.js','js/shared/auth-api.js',
  'workers/auth/src/lib/admin-model-status.js','workers/auth/src/routes/admin-ai.js',
  'workers/auth/src/app/route-policy.js','tests/admin-model-status.spec.js',
  'tests/oma2-q3-model-status.spec.js','tests/admin-model-status-runtime.mjs',
  'playwright.model-status.config.js','playwright.config.js','playwright.workers.config.js',
  'scripts/lib/release-plan.mjs', 'config/release-compat.json',
  'tests/helpers/q2-runtime/runner.mjs','tests/helpers/q2-runtime/linux-hosted.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py','scripts/test-q2-runtime-launcher.mjs',
  'tests/helpers/q2-runtime/linux-runtime-child.mjs','tests/helpers/q2-runtime/test_linux_bootstrap.py',
]);

// Independent area admission, existing billing/queue boundaries, Admin and member UI.
const MODEL_AREA_FILES = new Set([
  "scripts/test-q2-runtime-launcher.mjs",
  "workers/auth/src/routes/admin.js",
  "config/release-compat.json",
  "css/admin/model-status.css",
  "js/pages/admin/model-availability.js",
  "js/pages/admin/model-status.js",
  "js/pages/canvas/graph.js",
  "js/pages/canvas/main.js",
  "js/pages/canvas/workflow.js",
  "js/pages/generate-lab/main.js",
  "js/pages/generate-lab/model-registry.js",
  "js/shared/auth-api.js",
  "js/shared/model-area-contract.mjs",
  "js/shared/model-availability.js",
  "js/shared/model-pricing-client.js",
  "js/shared/models-overlay.js",
  "js/shared/website-assistant.js",
  "playwright.model-status.config.js",
  "tests/admin-model-status-runtime.mjs",
  "tests/admin-model-status.spec.js",
  "tests/canvas.spec.js",
  "tests/fixtures/model-availability.json",
  "tests/helpers/appearance.js",
  "tests/helpers/auth-worker-harness.js",
  "tests/helpers/member-generation-control.mjs",
  "tests/helpers/model-pricing-control.mjs",
  "tests/helpers/omni-model-controls.cjs",
  "tests/helpers/q2-runtime/control.mjs",
  "tests/helpers/q2-runtime/environment.mjs",
  "tests/oma2-q1-canvas.spec.js",
  "tests/oma2-q3-auth-lifecycle.spec.js",
  "tests/oma2-q3-media.spec.js",
  "tests/oma2-q3-model-pricing.spec.js",
  "tests/oma2-q3-model-status.spec.js",
  "tests/oma2-q3-workflows.spec.js",
  "tests/smoke.spec.js",
  "tests/website-assistant-provider.test.mjs",
  "tests/website-assistant-route.test.mjs",
  "workers/auth/migrations/0098_model_area_availability.sql",
  "workers/auth/src/app/route-policy.js",
  "workers/auth/src/lib/admin-ai-idempotency.js",
  "workers/auth/src/lib/ai-dispatch-state.js",
  "workers/auth/src/lib/ai-usage-attempts.js",
  "workers/auth/src/lib/ai-usage-policy.js",
  "workers/auth/src/lib/member-ai-usage-attempts.js",
  "workers/auth/src/lib/member-generation-jobs.js",
  "workers/auth/src/lib/model-availability.js",
  "workers/auth/src/lib/website-assistant-policy.js",
  "workers/auth/src/routes/admin-ai.js",
  "workers/auth/src/routes/canvas.js",
  "workers/auth/src/routes/model-pricing.js",
  "workers/auth/src/routes/website-assistant.js",
  "workers/shared/website-assistant-contract-version.mjs"
]);

// This multipurpose spec also contains checkout/organization tests outside the
// Assets caller's filter. Admit only body edits to its existing durable image
// case, with every shared fixture and neighboring case byte-identical. Missing
// source context, changed boundaries or extra test declarations fail closed.
const MEMBER_SPEC = 'tests/oma2-q1-member.spec.js';
export function isFluxReviewTestChange(sources) {
  const start='// FLUX review acceptance begin (both engines in the Canvas/model caller).\n';
  const end='// FLUX review acceptance end.\n';
  const outside=source=>{
    if(typeof source!=='string')return null;
    const from=source.indexOf(start),to=source.indexOf(end);
    if(from<0 && to<0)return source;
    if(from<0 || to<from || source.indexOf(start,from+1)>=0 || source.indexOf(end,to+1)>=0)return null;
    const block=source.slice(from,to);
    if((block.match(/\btest\(/g)||[]).length!==1 || !block.includes('test(`@canvas-model-ui durable generation FLUX review'))return null;
    return source.slice(0,from)+source.slice(to+end.length);
  };
  const before=outside(sources?.before),after=outside(sources?.after);
  return before!==null && before===after && sources.before!==sources.after;
}
export function isDurableImageTestChange(sources) {
  const start = '  test(`durable generation ${language}: accepted image is already saved without a browser save request`, async ({page}) => {';
  const end = '\n  test(`durable generation ${language}: restored jobs, preview pending and failed status stay read-only`';
  const outside = source => {
    if (typeof source !== 'string') return null;
    const from = source.indexOf(start), to = source.indexOf(end);
    if (from < 0 || to <= from || source.indexOf(start, from + 1) >= 0 || source.indexOf(end, to + 1) >= 0) return null;
    if ((source.slice(from, to).match(/\btest\b/g) || []).length !== 1) return null;
    return [source.slice(0, from + start.length), source.slice(to)];
  };
  const before = outside(sources?.before), after = outside(sources?.after);
  return !!before && !!after && sources.before !== sources.after
    && before.every((part, i) => part === after[i]);
}

export function memberSpecSources(base, head, cwd = process.cwd()) {
  try {
    const git = args => execFileSync('git', args, {cwd, encoding:'utf8', stdio:['ignore','pipe','pipe']});
    const ancestor = git(['merge-base', base, head]).trim();
    return {before:git(['show', `${ancestor}:${MEMBER_SPEC}`]), after:git(['show', `${head}:${MEMBER_SPEC}`])};
  } catch { return null; }
}

export function canvasCompletionRouteSources(base, head, cwd = process.cwd()) {
  try {
    const git = args => execFileSync('git', args, {cwd, encoding:'utf8', stdio:['ignore','pipe','pipe']});
    const ancestor = git(['merge-base', base, head]).trim(), file = 'workers/auth/src/routes/canvas.js';
    return {before:git(['show', `${ancestor}:${file}`]), after:git(['show', `${head}:${file}`])};
  } catch { return null; }
}

export function isCanvasCompletionRouteChange(sources) {
  if (!sources?.before || !sources.after || sources.before === sources.after) return false;
  // This narrow repair may add only owned version metadata. Any other route
  // change restores the existing broader Canvas/accounting acceptance.
  return sources.after.replace('applyCanvasVideoInput, ownedCanvasVideo }', 'applyCanvasVideoInput }')
    .replace(/      \/\/ The browser-attach path must carry the same owned original version as\n      \/\/ queue completion\. Never take this identity from provider\/client metadata\.\n      if \(model\.capability === 'video'\) output\.sourceVersion = \(await ownedCanvasVideo\(ctx\.env, userId, output\.asset\.id, null, 80_000_000\)\)\.version;\n/, '') === sources.before;
}

// Canvas media controls reuse the existing native and browser callers. Model,
// provider, pricing, billing and unknown neighboring changes retain broader coverage.
const CANVAS_TRANSITION_FILES=new Set(["services/homepage-ffmpeg-processor/video-reference.test.mjs","js/pages/canvas/api.js","js/pages/canvas/export-observer.js","js/pages/canvas/export-request.js","services/homepage-ffmpeg-processor/canvas-diagnostics.mjs","tests/helpers/canvas-export-lifecycle-ui.cjs","tests/helpers/canvas-inspector-ui.cjs","scripts/setup-media-tools.sh","config/release-compat.json", "css/pages/canvas.css", "js/pages/canvas/main.js", "js/pages/canvas/graph.js", "js/pages/canvas/full-video.js", "js/pages/canvas/workspace-view.js", "js/pages/canvas/transition-controls.js", "js/shared/canvas-workspace.mjs", "js/shared/canvas-transitions.mjs", "js/shared/canvas-smooth-joins.mjs", "services/homepage-ffmpeg-processor/Dockerfile", "services/homepage-ffmpeg-processor/canvas-full-video.mjs", "services/homepage-ffmpeg-processor/canvas-seams.mjs", "services/homepage-ffmpeg-processor/canvas-transitions.mjs", "services/homepage-ffmpeg-processor/canvas-transition-contract.mjs", "services/homepage-ffmpeg-processor/canvas-full-video.test.mjs", "services/homepage-ffmpeg-processor/canvas-transitions.test.mjs", "workers/auth/migrations/0102_canvas_workspace_dimensions.sql", "workers/auth/src/lib/canvas-workspace.js", "workers/auth/src/lib/canvas-export-recipes.js", "workers/auth/src/lib/canvas-merge-selection.js", "workers/auth/src/lib/canvas-video-processing.js", "workers/auth/src/lib/canvas-preview-base.js", "workers/auth/src/routes/canvas.js", "workers/auth/src/routes/canvas-video-processing.js", "tests/canvas.spec.js", "tests/canvas-workspace-transitions.test.mjs", "tests/helpers/canvas-workspace-transition-control.mjs", "tests/helpers/canvas-workspace-transitions-ui.cjs", "tests/helpers/q2-runtime/canvas.mjs", "tests/helpers/q2-runtime/control.mjs", "tests/helpers/q2-runtime/environment.mjs", "tests/helpers/q2-runtime/runner.mjs", "tests/helpers/q2-runtime/linux-hosted.mjs", "tests/helpers/q2-runtime/linux-runtime-child.mjs", "tests/helpers/q2-runtime/linux-bootstrap.py", "scripts/test-q2-runtime-launcher.mjs"]);
export function isCanvasWorkspaceRouteChange(sources){
  if(!sources?.before||!sources?.after)return false;
  const normalize=s=>s.replace(/^import \{ updateWorkspace \} from '[^']+';\n/m,'').replace(/^(?:async )?function (?:projectRecord|requireProject|listProjects|createProject|updateProject)\([^\n]*\)[\s\S]*?^}\n/gm,'');
  return normalize(sources.before)===normalize(sources.after);
}

const CANVAS_AUDIO_FIT_FILES = new Set([
  'workers/auth/src/lib/canvas-preview-base.js',
  'js/shared/canvas-audio-fit.mjs',
  'js/pages/canvas/full-video.js',
  'js/pages/canvas/smooth-joins.js',
  'js/pages/canvas/music-preview-worklet.js',
  'services/homepage-ffmpeg-processor/canvas-audio-fit.mjs',
  'services/homepage-ffmpeg-processor/canvas-audio-fit.test.mjs',
  'services/homepage-ffmpeg-processor/canvas-full-video.mjs',
  'services/homepage-ffmpeg-processor/canvas-full-video.test.mjs',
  'services/homepage-ffmpeg-processor/Dockerfile',
  'workers/auth/src/lib/canvas-export-recipes.js',
  'workers/auth/src/lib/canvas-video-processing.js',
  'workers/auth/src/routes/canvas-video-processing.js',
  'tests/canvas.spec.js',
  'tests/helpers/canvas-audio-control.mjs',
  'tests/helpers/canvas-processing-control.mjs',
  'tests/helpers/canvas-smooth-control.mjs',
  'tests/helpers/canvas-smooth-ui.cjs',
  'tests/helpers/q2-runtime/canvas.mjs',
  'tests/helpers/q2-runtime/runner.mjs',
  'tests/helpers/q2-runtime/environment.mjs',
  'tests/helpers/q2-runtime/linux-hosted.mjs',
  'tests/helpers/q2-runtime/linux-runtime-child.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py',
  'scripts/test-q2-runtime-launcher.mjs',
]);

const CANVAS_AUDIO_FILES = new Set([
  'js/shared/canvas-smooth-joins.mjs', 'js/pages/canvas/smooth-joins.js',
  'services/homepage-ffmpeg-processor/canvas-seams.mjs',
  'services/homepage-ffmpeg-processor/canvas-seams.test.mjs',
  'services/homepage-ffmpeg-processor/Dockerfile',
  'workers/auth/migrations/0101_canvas_smooth_join_previews.sql',
  'tests/helpers/canvas-smooth-control.mjs', 'tests/helpers/canvas-smooth-ui.cjs',
  'scripts/private-media-image.mjs',
  'js/shared/omni-reference-upload.js',
  'config/release-compat.json',
  'config/website-assistant-sources.json',
  'workers/shared/website-assistant-content.mjs',
  'workers/shared/website-assistant-version.mjs',
  'workers/shared/website-assistant-contract-version.mjs',
  '.github/workflows/full-regression.yml',
  'css/pages/canvas.css',
  'js/pages/canvas/api.js',
  'js/pages/canvas/audio-controls.js',
  'js/pages/canvas/full-video.js',
  'js/pages/canvas/graph.js',
  'js/pages/canvas/main.js',
  'js/pages/canvas/merge-clips.js',
  'js/pages/canvas/music-preview-worklet.js',
  'js/pages/canvas/music-preview.js',
  'js/pages/canvas/workflow.js',
  'js/shared/canvas-audio.mjs',
  'js/shared/canvas-export.mjs',
  'js/shared/canvas-video-input.mjs',
  'services/homepage-ffmpeg-processor/canvas-full-video.mjs',
  'services/homepage-ffmpeg-processor/canvas-full-video.test.mjs',
  'tests/canvas.spec.js',
  'tests/oma2-q1-canvas.spec.js',
  'tests/website-assistant-knowledge.test.mjs',
  'tests/helpers/canvas-audio-control.mjs',
  'tests/helpers/canvas-audio-ui.cjs',
  'tests/helpers/canvas-completion-control.mjs',
  'tests/helpers/canvas-processing-control.mjs',
  'tests/helpers/canvas-music-preview.cjs',
  'tests/helpers/auth-worker-harness.js',
  'tests/q2-mock-lifecycle.spec.js',
  'scripts/test-q2-runtime-launcher.mjs',
  'tests/helpers/q2-runtime/canvas.mjs',
  'tests/helpers/q2-runtime/control.mjs',
  'tests/helpers/q2-runtime/environment.mjs',
  'tests/helpers/q2-runtime/linux-bootstrap.py',
  'tests/helpers/q2-runtime/linux-hosted.mjs',
  'tests/helpers/q2-runtime/linux-runtime-child.mjs',
  'tests/helpers/q2-runtime/runner.mjs',
  'workers/auth/migrations/0100_canvas_asset_audio_exports.sql',
  'workers/auth/src/app/route-policy.js',
  'workers/auth/src/lib/canvas-export-recipes.js',
  'workers/auth/src/lib/canvas-merge-selection.js',
  'workers/auth/src/lib/canvas-preview-base.js',
  'workers/auth/src/lib/canvas-video-input.js',
  'workers/auth/src/lib/canvas-video-processing.js',
  'workers/auth/src/routes/canvas-video-processing.js',
  'workers/auth/src/routes/canvas.js',
]);

const CANVAS_COMPLETION_FILES = new Set([
  'scripts/test-q2-runtime-launcher.mjs',
  'workers/auth/src/routes/canvas.js', 'workers/auth/src/lib/canvas-merge-selection.js',
  'js/shared/canvas-export.mjs', 'js/pages/canvas/merge-clips.js', 'js/pages/canvas/full-video.js',
  'tests/canvas.spec.js', 'tests/helpers/canvas-completion-control.mjs', 'tests/helpers/canvas-completion-ui.cjs',
  'tests/helpers/q2-runtime/canvas.mjs', 'tests/helpers/q2-runtime/control.mjs', 'tests/helpers/q2-runtime/runner.mjs',
  'tests/helpers/q2-runtime/linux-hosted.mjs', 'tests/helpers/q2-runtime/linux-runtime-child.mjs', 'tests/helpers/q2-runtime/linux-bootstrap.py',
  'tests/helpers/q2-runtime/environment.mjs',
]);

export function selectCiTests(files, { forceFull = false, forceReason = "explicit full regression", memberTestSources = null, canvasRouteSources = null, inspectorSources = null, exportSources = undefined, cursorSources = null, canvasCostSources = null } = {}) {
  const changedFiles = normalizeFiles(files);
  const selection = {
    files: changedFiles,
    policy: "impact-v1",
    adminRelease: false,
    docsOnly: false,
    homepage: false,
    memberModels: false,
    carousel: false,
    assets: false,
    workers: false,
    auth: false,
    dependencies: false,
    workerDependencies: false,
    static: false,
    full: false,
    runtime: false,
    reasons: {
      homepage: [],
      memberModels: [],
      carousel: [],
      assets: [],
      workers: [],
      auth: [],
      dependencies: [],
      workerDependencies: [],
      static: [],
      full: [],
    },
  };

  if (forceFull) selectFullRegression(selection, "<forced>", forceReason);
  if (changedFiles.length === 0) {
    selectFullRegression(selection, "", "empty or unresolved diff fails closed");
  }

  if (!forceFull && isCanvasVoiceScope(changedFiles, isDocumentation, RELEASE_TOOLING_FILES, canvasCostSources)) {
    selection.policy = 'canvas-voice-v1'; selection.canvasVoice = true;
    selection.workers = selection.auth = selection.static = selection.runtime = true;
    selection.reasons.workers.push('Voice contracts, shared decisions/actions, Canvas route controls, native owner/D1 and compact spoken-to-film outcome; unchanged billing/provider transports retain their guarded callers');
    selection.reasons.auth.push('Voice capture/playback, EN/DE conversation, current start/budget controls, editable film and AI workspace in Chromium/WebKit; no homepage or unrelated account changes');
    selection.reasons.static.push('Exact source/build, security/dependency gates and protected Auth-before-frontend publication');
    return selection;
  }

  if (!forceFull && changedFiles.includes('workers/media/src/index.js') && changedFiles.includes('js/pages/canvas/export-observer.js')
      && changedFiles.every(file=>isDocumentation(file)||EXPORT_DELIVERY_UNPUBLISHED_FILES.includes(file))
      && isExportDeliverySource(exportSources===undefined?exportDeliverySources():exportSources)) {
    selection.policy=EXPORT_DELIVERY_POLICY;selection.canvasText=true;
    selection.workers=selection.auth=selection.static=selection.runtime=true;
    selection.reasons.workers.push('Private service/SDK delivery, native claims/recovery/receipt/ownership, Seedance graph duration and all three changed AMD64 image groups');
    selection.reasons.auth.push('Export lifecycle and real editable mixed-film acceptance in EN/DE Chromium/WebKit; status retries cannot create another render');
    return selection;
  }

  if (!forceFull && changedFiles.some(file => ['js/shared/asset-preview-details.js','js/shared/wallet/wallet-visibility.js'].includes(file))
      && (!changedFiles.includes(MEMBER_SPEC) || isFluxReviewTestChange(memberTestSources))
      && changedFiles.every(file => isDocumentation(file) || WORKSPACE_PRESENTATION_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'workspace-presentation-v1';
    selection.appearance = selection.memberAssets = true;
    selection.workers = selection.auth = selection.assets = selection.static = selection.runtime = true;
    selection.reasons.auth.push('Cross-segment wallet visibility and settings, EN/DE Chromium/WebKit, current composer versus durable history and late identity responses');
    selection.reasons.assets.push('Both engines: actual shared image/video/music preview callers, owner actions, Canvas and durable member jobs');
    selection.reasons.workers.push('Existing guarded settings/native D1 plus affected image/video/music save routes and native queue/R2/private detail provenance; no provider dispatch changes');
    return selection;
  }

  if (!forceFull && changedFiles.some(file => ['js/shared/appearance.js','js/shared/appearance-contract.js','js/pages/admin/appearance.js','workers/auth/src/lib/appearance-settings.js','tests/appearance.spec.js','tests/oma2-q3-appearance.spec.js'].includes(file))
      && changedFiles.every(file => isDocumentation(file) || APPEARANCE_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'appearance-v1'; selection.appearance = true;
    selection.workers = selection.auth = selection.static = selection.runtime = true;
    selection.reasons.workers.push('Versioned appearance settings, role/MFA/CSRF, concurrent edits, audit rollback and native D1 persistence; personal preference writes remain disabled');
    selection.reasons.auth.push('All five segments, EN/DE, both themes, Chromium/WebKit, shared overlay inheritance, propagation, reload/state preservation and Admin navigation on the same candidate build');
    selection.reasons.static.push('Full unpublished appearance scope, shared palettes, protected Auth-to-frontend continuation and exact tested artifact');
    return selection;
  }

  if (!forceFull && changedFiles.some(file => ['workers/shared/gpt-image-25.mjs','workers/auth/src/lib/image-delivery-recovery.js','workers/auth/src/lib/model-tariffs.js','js/shared/model-tariff.mjs','js/shared/model-pricing-client.js','js/pages/admin/model-pricing.js','tests/model-pricing.spec.js','tests/oma2-q3-model-pricing.spec.js'].includes(file))
      && changedFiles.every(file => isDocumentation(file) || MODEL_PRICING_FILES.has(file) || IMAGE_MODEL_FILES.has(file) || APPEARANCE_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'model-pricing-v1'; selection.modelPricing = true;
    selection.imageModels = changedFiles.some(file => IMAGE_MODEL_FILES.has(file));
    selection.appearance = changedFiles.some(file => ['css/base/tokens.css','css/base/appearance.css','js/shared/appearance.js','js/shared/appearance-contract.js','workers/auth/src/lib/appearance-settings.js','tests/oma2-q3-appearance.spec.js'].includes(file));
    if (selection.imageModels) selection.reasons.workers.push('Image adapter payloads/errors, owned references, native Canvas D1/R2 persistence and unchanged GPT Image 2 accounting');
    if (selection.appearance) selection.reasons.auth.push('Unpublished appearance bytes retain all cross-segment Chromium/WebKit cases and native settings acceptance');
    const clientOnly = changedFiles.includes('js/shared/model-pricing-client.js') && changedFiles.every(file => isDocumentation(file)
      || ['js/shared/model-pricing-client.js','tests/oma2-q3-model-pricing.spec.js','scripts/lib/ci-test-selection.mjs','scripts/test-ci-test-selection.mjs'].includes(file));
    selection.auth = selection.static = selection.runtime = true;
    selection.workers = !clientOnly;
    if (!clientOnly) selection.reasons.workers.push('Real member/organization/Admin billing callers, tariff/rounding/replay regressions and native D1 admission/settlement/edit-conflict checks');
    selection.reasons.auth.push('Admin pricing editor, authorization denial and all four shared pricing surfaces in Chromium/WebKit against the candidate artifact');
    selection.reasons.static.push(clientOnly
      ? 'Public pricing/session refresh, exact candidate/build and frontend routing checks; unchanged backend inputs'
      : 'Schema 0094, protected backend continuation, exact candidate/build and frontend routing checks');
    return selection;
  }

  if (!forceFull && changedFiles.some(file => ADMIN_READER_PRODUCTION.has(file))
      && changedFiles.every(file => isDocumentation(file) || ADMIN_READER_PRODUCTION.has(file) || ADMIN_READER_VALIDATION.has(file))) {
    selection.policy = 'admin-reader-v1';
    selection.adminRelease = true;
    selection.auth = true;
    selection.static = true;
    selection.runtime = true;
    selection.reasons.auth.push('Reviewed Admin-reader scope: both engines, News/navigation/session/MFA and short homepage smoke; release orchestration checks remain mandatory');
    selection.reasons.static.push('Complete unpublished Admin production inputs; same tested artifact must be published');
    return selection;
  }

  if (!forceFull && changedFiles.some(file => MEMBER_ASSET_PRODUCTION.has(file))
      && changedFiles.every(file => isDocumentation(file) || MEMBER_ASSET_PRODUCTION.has(file)
        || MEMBER_ASSET_VALIDATION.has(file) || RELEASE_TOOLING_FILES.has(file)
        || (file === MEMBER_SPEC && isDurableImageTestChange(memberTestSources)))) {
    selection.policy = 'member-assets-v1';
    selection.memberAssets = true;
    selection.assets = selection.static = selection.runtime = true;
    selection.workers = changedFiles.some(file => file.startsWith('workers/') || file.includes('member-generation') || file.includes('q2-runtime') || file === 'tests/helpers/auth-worker-harness.js');
    selection.reasons.assets.push('Shared cards, owner actions/picker and durable client in Chromium/WebKit; same candidate build');
    if (changedFiles.includes(MEMBER_SPEC)) selection.reasons.assets.push('Only the executed durable-image test body changed; shared fixtures and all other member/credit cases are unchanged');
    if (selection.workers) selection.reasons.workers.push('Affected image/video/music/storage routes including access/credit failures, durable jobs and native member-generation suite; no unrelated Auth/Admin or Q4 suite');
    return selection;
  }

  if (!forceFull && changedFiles.includes('js/pages/index/public-media-detail-panel.js')
      && changedFiles.every(file => isDocumentation(file) || PUBLIC_MEDIA_DETAIL_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'public-media-detail-v1';
    selection.publicMedia = true;
    selection.auth = selection.static = selection.runtime = true;
    selection.reasons.auth.push('Public detail window: Chromium/WebKit original download, metadata, controls/comments and targeted file authorization; no generation or decorative hero changes');
    return selection;
  }

  if (!forceFull && changedFiles.includes('js/pages/generate-lab/model-help.js')
      && changedFiles.every(file => isDocumentation(file) || WORKSPACE_HELP_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'workspace-help-v1';
    selection.workspaceHelp = true;
    selection.auth = selection.static = selection.runtime = true;
    selection.reasons.auth.push('Workspace model/form/credit guidance, session recovery, Help keyboard/touch and EN/DE registry parity in Chromium/WebKit; no provider or pricing changes');
    return selection;
  }

  if (!forceFull && changedFiles.some(file=>['js/shared/model-area-contract.mjs','workers/auth/src/lib/model-availability.js','js/pages/admin/model-availability.js'].includes(file))
      && changedFiles.every(file=>isDocumentation(file)||MODEL_AREA_FILES.has(file)||RELEASE_TOOLING_FILES.has(file))) {
    selection.policy='model-area-availability-v1';selection.modelAreas=selection.modelStatus=true;
    selection.auth=selection.workers=selection.static=selection.runtime=true;
    selection.reasons.workers.push('Area policy, admission/dispatch races, native Admin/MFA/D1 and durable queue/output/credit checks; existing Canvas and Admin accounting boundaries');
    selection.reasons.auth.push('Admin persistence/conflicts, EN/DE Generation Lab/Canvas and Main Help in Chromium/WebKit; no decorative video acceptance');
    return selection;
  }

  if (!forceFull && changedFiles.some(file=>['workers/auth/src/lib/admin-model-status.js','js/pages/admin/model-status.js','css/admin/model-status.css','tests/oma2-q3-model-status.spec.js','tests/admin-model-status.spec.js'].includes(file))
      && changedFiles.every(file => isDocumentation(file) || ADMIN_STATUS_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'admin-model-status-v1';
    selection.modelStatus = true;
    selection.auth = selection.static = selection.runtime = true;
    selection.workers = changedFiles.some(file=>file.startsWith('workers/') || file.includes('q2-runtime') || file==='tests/admin-model-status.spec.js' || file==='tests/admin-model-status-runtime.mjs' || file==='playwright.workers.config.js');
    selection.reasons.auth.push('Read-only Admin model status: Chromium/WebKit, EN/DE, navigation/session denial, stale data, cleanup and build identity');
    if(selection.workers) selection.reasons.workers.push('Model status catalog/evidence/query tests and native guarded Admin/MFA/D1 route; no inference, generation or accounting changes');
    return selection;
  }

  if (!forceFull && changedFiles.some(file=>file==='js/pages/canvas/transition-example.js'||file.startsWith('assets/canvas/transition-examples/'))
      && isCanvasTransitionExampleChange(inspectorSources)
      && changedFiles.every(file=>isDocumentation(file)||RELEASE_TOOLING_FILES.has(file)||/^assets\/canvas\/transition-examples\/[a-z-]+\.(?:gif|png|json)$/.test(file)||[
        'scripts/lib/canvas-inspector-selection.mjs','scripts/generate-canvas-transition-examples.mjs',
        'js/pages/canvas/transition-controls.js','js/pages/canvas/transition-example.js','css/pages/canvas.css',
        'tests/canvas.spec.js','tests/helpers/canvas-transition-examples-ui.cjs','tests/canvas-transition-examples.test.mjs',
      ].includes(file))) {
    selection.policy='canvas-transition-examples-v1';selection.canvasText=selection.canvasExamples=true;
    selection.auth=selection.static=selection.runtime=true;
    selection.reasons.auth.push('Static GIF membership/decoding and EN/DE Chromium/WebKit examples, motion controls, races and zero render requests; existing transition actions remain source-checked');
    return selection;
  }

  if (!forceFull && changedFiles.some(file=>['js/pages/canvas/inspector-disclosure.js','js/pages/canvas/media-icon.js'].includes(file))
      && isCanvasInspectorChange(inspectorSources)
      && changedFiles.every(file=>isDocumentation(file)||RELEASE_TOOLING_FILES.has(file)||[
        'scripts/lib/canvas-inspector-selection.mjs',
        'js/pages/canvas/main.js','js/pages/canvas/full-video.js','js/pages/canvas/graph.js','css/pages/canvas.css',
        'js/pages/canvas/inspector-disclosure.js','js/pages/canvas/media-icon.js','tests/canvas.spec.js',
        'tests/helpers/canvas-inspector-ui.cjs','tests/helpers/canvas-inspector-actions.cjs',
        'tests/helpers/canvas-completion-ui.cjs','tests/helpers/canvas-audio-ui.cjs','tests/helpers/canvas-smooth-ui.cjs',
      ].includes(file))) {
    selection.policy='canvas-inspector-v1';selection.canvasText=selection.canvasInspector=true;
    selection.auth=selection.static=selection.runtime=true;
    selection.reasons.auth.push('EN/DE Chromium/WebKit Inspector lifecycle, merge/export controls and typed icon geometry; unchanged generation/audio/backend inputs remain source-checked');
    return selection;
  }

  if(!forceFull && changedFiles.some(file=>['js/shared/canvas-transitions.mjs','services/homepage-ffmpeg-processor/canvas-transitions.mjs','js/pages/canvas/export-observer.js'].includes(file))
      && (!changedFiles.includes('workers/auth/src/routes/canvas.js')||isCanvasWorkspaceRouteChange(canvasRouteSources))
      && changedFiles.every(file=>isDocumentation(file)||CANVAS_TRANSITION_FILES.has(file)||RELEASE_TOOLING_FILES.has(file))) {
    selection.policy='canvas-workspace-transitions-v1';selection.canvasText=selection.canvasTransitions=true;
    selection.canvasExportRepair=!changedFiles.some(file=>['js/shared/canvas-workspace.mjs','js/pages/canvas/workspace-view.js','js/pages/canvas/graph.js','js/pages/canvas/main.js','workers/auth/src/routes/canvas.js'].includes(file));
    selection.workers=selection.auth=selection.static=selection.runtime=true;
    selection.reasons.workers.push('Native D1 workspace bounds, immutable transition admission/protocol and target AMD64 decoded effects/audio; unchanged provider, billing and generation code');
    selection.reasons.auth.push('EN/DE Chromium/WebKit real Worker/media cumulative preview-export-download-save and export observation/recovery; workspace checks selected when affected');
    return selection;
  }

  if (!forceFull && changedFiles.includes('js/shared/canvas-audio-fit.mjs')
      && changedFiles.every(file=>isDocumentation(file)||CANVAS_AUDIO_FIT_FILES.has(file)||RELEASE_TOOLING_FILES.has(file))) {
    selection.policy='canvas-audio-fit-v1';selection.canvasText=selection.canvasAudioFit=true;
    selection.workers=selection.auth=selection.static=selection.runtime=true;
    selection.reasons.workers.push('Original-audio fit: target AMD64 decoded timing/offsets/envelopes and native immutable recipe, claims, private completion/replay; no schema or provider change');
    selection.reasons.auth.push('Four required EN/DE Chromium/WebKit real Worker/FFmpeg fit comparison, export/download/save cases; retain unchanged Canvas evidence');
    return selection;
  }

  if (!forceFull && changedFiles.some(file=>['js/shared/canvas-audio.mjs','js/shared/canvas-smooth-joins.mjs','js/pages/canvas/audio-controls.js','tests/helpers/canvas-audio-control.mjs'].includes(file))
      && changedFiles.every(file=>isDocumentation(file)||CANVAS_AUDIO_FILES.has(file)||RELEASE_TOOLING_FILES.has(file))) {
    selection.policy='canvas-audio-v1';selection.canvasText=selection.canvasAudio=true;
    selection.workers=selection.auth=selection.static=selection.runtime=true;
    selection.reasons.workers.push('Native Canvas asset/audio admission, populated migration and existing export/recovery/ownership lifecycle; actual Linux FFmpeg image with decoded audio controls, video-clock timing and conservative seam reconstruction');
    selection.reasons.auth.push('Existing Canvas suites in Chromium/WebKit, including real Worker/media integration, typed references, persistence and measured audio; no unrelated Admin/pricing or paid generation');
    return selection;
  }

  if (!forceFull && changedFiles.includes('workers/auth/src/routes/canvas.js')
      && isCanvasCompletionRouteChange(canvasRouteSources)
      && changedFiles.every(file => isDocumentation(file) || CANVAS_COMPLETION_FILES.has(file) || RELEASE_TOOLING_FILES.has(file))) {
    selection.policy = 'canvas-completion-v1'; selection.canvasText = selection.canvasCompletion = true;
    selection.workers = selection.auth = selection.static = selection.runtime = true;
    selection.reasons.workers.push('Actual Canvas completion/queue/owned R2 version and eight-to-nine clip export admission, native runtime; provider synthetic, no processor rebuild');
    selection.reasons.auth.push('EN/DE Chromium/WebKit completion-to-Inspector, missing-version recovery and replaced/deleted endpoint countercontrols on final candidate');
    return selection;
  }

  // Exact actor/SDK lifecycle inputs. Processor, Auth, bindings, dependencies
  // and unknown Worker paths keep their existing broader integration coverage.
  const mediaLifecycleFiles = new Set(['workers/media/src/index.js','scripts/test-private-media-lifecycle.mjs']);
  if (!forceFull && changedFiles.some(file=>mediaLifecycleFiles.has(file))
      && changedFiles.every(file=>isDocumentation(file)||mediaLifecycleFiles.has(file)||RELEASE_TOOLING_FILES.has(file))) {
    selection.mediaLifecycle = true;
    selection.workers = selection.static = selection.runtime = true;
    selection.reasons.workers.push('Pinned container SDK lifecycle, busy/queued work protection and tested Linux processor image; no changed Auth or browser inputs');
    selection.reasons.static.push('Release/build contracts and native frontend routing; exact candidate identity remains required');
    return selection;
  }

  if (!forceFull && (changedFiles.some(f=>['js/shared/generation-model-order.mjs','js/shared/image-dimensions.mjs','js/shared/asset-type-view.js','workers/auth/src/lib/flux-schnell-provider.js','js/shared/grok-text-contract.mjs','workers/ai/src/routes/text.js','js/shared/canvas-video-input.mjs','workers/auth/src/lib/private-video-references.js','workers/auth/src/lib/h3-provider-result.js'].includes(f))
      || changedFiles.includes('workers/auth/src/routes/canvas.js') || changedFiles.includes('workers/auth/src/lib/canvas-preview-base.js')
      || changedFiles.includes('workers/auth/src/routes/canvas-video-processing.js')
      || ['js/pages/generate-lab/main.js','workers/auth/src/routes/ai/quota.js','workers/auth/src/lib/member-generation-jobs.js'].every(f=>changedFiles.includes(f)))
      && changedFiles.every(f=>isDocumentation(f)||CANVAS_TEXT_FILES.has(f)||RELEASE_TOOLING_FILES.has(f)||(f===MEMBER_SPEC && isFluxReviewTestChange(memberTestSources)))) {
    selection.canvasText = true;
    selection.workers = selection.auth = selection.static = selection.runtime = true;
    if (changedFiles.some(file => ['js/shared/asset-type-view.js', 'js/shared/saved-assets-browser.js', 'js/shared/studio-deck.js', 'css/account/assets-manager.css', 'tests/assets-manager-focused.spec.js','workers/auth/src/routes/ai/assets-read.js','workers/auth/src/routes/ai/folders-read.js','workers/auth/src/routes/ai/asset-details.js'].includes(file))) {
      selection.assets = true;
      selection.reasons.assets.push('Independent typed pagination, default cards, picker/owner actions and mobile decks in both engines; native Canvas suite covers real D1 cursors');
    }
    selection.reasons.workers.push('Canvas/Generate Lab provider and role accounting, Grok/chat compatibility, billing and replay; native D1/R2 storage, thumbnail/backend leases and Stream receipts, plus the tested Linux FFmpeg image');
    selection.reasons.auth.push('Both Canvas suites and tagged Admin/Generate Lab model controls on tested build in Chromium/WebKit; persisted inputs, estimates, output and explicit saving');
    selection.reasons.static.push('Exact candidate, release contracts, native frontend routing and security checks');
    return selection;
  }

  let documentationCount = 0;
  for (const file of changedFiles) {
    if(file==='scripts/canvas-h3-recovery.mjs'){
      addReason(selection,'workers',file,'H3 recovery service and actual operator CLI boundaries execute in q2-canvas-agent-h3-recovery and q2-canvas-h3-operator');continue;
    }
    if (['scripts/canvas-planning-settlement-review.mjs','scripts/lib/canvas-settlement-operator.mjs'].includes(file)) {
      addReason(selection,'workers',file,'audited operator safety, dry-run and ambiguous-mutation cases execute in tests/q2-canvas-settlement-operator.spec.js');
      continue;
    }
    if (['frontend/index.mjs','frontend/wrangler.jsonc'].includes(file) || RELEASE_TOOLING_FILES.has(file)) {
      addReason(selection,'static',file,'covered by release contracts, build and native frontend HTTP/routing/privacy checks');
      continue;
    }
    if (file === 'config/static-hosting.json') {
      addReason(selection,'static',file,'changes frontend hosting runtime or authority');
      selectFullRegression(selection,file,'changes frontend hosting and requires native routing plus full candidate acceptance');
      continue;
    }
    if (['tests/privacy-ai-recipients.test.mjs','config/privacy-provider-routes.json'].includes(file)) {
      addReason(selection,'static',file,'executes the provider inventory guard through test:asset-version in protected local validation');
      continue;
    }
    if (file==='tests/helpers/consumer-contract-ui.cjs') {
      addReason(selection,'homepage',file,'executes EN/DE withdrawal and cancellation through smoke.spec.js in Chromium and WebKit');
      addReason(selection,'auth',file,'retains authenticated checkout and account behavior');
      continue;
    }
    if (isDocumentation(file)) {
      documentationCount += 1;
      continue;
    }

    if (file === "package.json" || file === "package-lock.json") {
      addReason(selection, "dependencies", file, "changes the root dependency or toolchain contract");
      continue;
    }

    if (file === CURSOR_ENVIRONMENT_FILE && isCursorDependencySetup(cursorSources)) {
      addReason(selection, 'dependencies', file, 'reviews development setup using the existing Node pin and root npm ci; no deployment input');
      continue;
    }

    const workerPackageMatch = file.match(/^workers\/(auth|contact|ai)\/package(?:-lock)?\.json$/);
    if (workerPackageMatch) {
      addReason(selection, "dependencies", file, "changes a Worker dependency graph");
      addReason(selection, "workerDependencies", file, "requires Worker-local dependency verification");
      addReason(selection, "workers", file, "changes the Worker toolchain used for validation and deploys");
      if (workerPackageMatch[1] === "auth") {
        addReason(selection, "auth", file, "changes the auth Worker toolchain");
      }
      continue;
    }

    if (file === ".nvmrc" || file === ".node-version") {
      addReason(selection, "dependencies", file, "changes the Node toolchain contract");
      continue;
    }

    if (STATIC_BUILD_RELATED_FILES.has(file)) {
      addReason(selection, "static", file, "changes the static build or asset-version pipeline");
      selectFullRegression(selection, file, "changes the generated Pages artifact");
      continue;
    }

    if(file==='scripts/check-worker-dependency-audits.mjs'||/^workers\/media\/package(?:-lock)?\.json$/.test(file)) {
      addReason(selection,'workerDependencies',file,'changes isolated Worker package audit/installation');
      addReason(selection,'workers',file,'requires Worker integration and installed dependency validation');
      continue;
    }
    if (['scripts/private-media-image.mjs','services/homepage-ffmpeg-processor/Dockerfile','services/homepage-ffmpeg-processor/container-server.mjs','services/homepage-ffmpeg-processor/private-media-runner.mjs','services/homepage-ffmpeg-processor/private-media-runner.test.mjs','tests/helpers/private-media-control.mjs','scripts/check-route-policies.mjs','services/homepage-ffmpeg-processor/canvas-full-video.mjs','services/homepage-ffmpeg-processor/canvas-full-video.test.mjs','services/homepage-ffmpeg-processor/canvas-assembly-contract.mjs','services/homepage-ffmpeg-processor/canvas-assembly.test.mjs','services/homepage-ffmpeg-processor/canvas-creative-trim.test.mjs','.github/workflows/memvid-stream-preview-processor.yml','services/homepage-ffmpeg-processor/processor.mjs','scripts/test-homepage-ffmpeg-processor.mjs','config/release-compat.json'].includes(file)) {
      addReason(selection,'workers',file,'changes Auth/processor runtime or its required deployment contract');
      addReason(selection,'auth',file,'requires affected media/auth integration; release and processor checks are mandatory');
      continue;
    }
    if (file.startsWith(".github/workflows/")) {
      selectFullRegression(selection, file, "changes CI orchestration or its fail-closed selector");
      continue;
    }

    const sharedWorkerIds = SHARED_WORKER_FILE_MAP.get(file);
    if (sharedWorkerIds) {
      addReason(selection, "workers", file, `changes shared Worker code used by ${sharedWorkerIds.join(", ")}`);
      if (sharedWorkerIds.includes("auth")) {
        addReason(selection, "auth", file, "changes a shared auth Worker contract");
      }
    }

    if (WEBSITE_ASSISTANT_FILES.has(file)) {
      addReason(selection, 'homepage', file, 'executes public assistant UI through the existing homepage core command');
      if (!['js/shared/website-assistant.js', 'css/components/website-assistant.css', 'tests/website-assistant.spec.js',
        'js/pages/admin/website-assistant.js', 'css/admin/website-assistant.css', 'tests/admin-website-assistant.spec.js'].includes(file)) {
        addReason(selection, 'workers', file, 'executes assistant admission, knowledge and native durable limits through the existing Worker chain');
      }
      if (isStaticSource(file)) addReason(selection, 'static', file, 'public assistant source');
      continue;
    }

    if (isMemberModelFastDeployPath(file)) {
      addReason(selection, "homepage", file, "executes model parity through the existing homepage core command");
      addReason(selection, "memberModels", file, "changes the member model exposure contract, overlay, or its focused parity coverage");
      addReason(selection, "static", file, "changes a GitHub Pages member model exposure surface");
      continue;
    }

    if (HOMEPAGE_FUNCTIONAL_FILES.has(file)) {
      addReason(selection, 'homepage', file, 'homepage functional and core coverage; no unrelated Auth/Admin ownership');
      if (isStaticSource(file)) addReason(selection, 'static', file, 'homepage source');
      continue;
    }
    if (CAROUSEL_FILES.has(file)) {
      addReason(selection, "homepage", file, "changes the public homepage surface or its regression coverage");
      addReason(selection, "carousel", file, "changes the staged carousel, its panels, or its browser matrix");
      if (isStaticSource(file)) {
        addReason(selection, "static", file, "changes a GitHub Pages carousel source");
      }
      continue;
    }
    if (file === "playwright.workers.config.js") {
      addReason(selection, "workers", file, "changes Worker test execution");
      continue;
    }
    if (file === "playwright.q3-integration.config.js") {
      addReason(selection, "workers", file, "changes the native Admin save import check");
      addReason(selection, "auth", file, "changes the Admin MFA and save integration matrix");
      continue;
    }
    if (file === "playwright.config.js") {
      addReason(selection, "homepage", file, "changes frontend browser test execution");
      addReason(selection, "assets", file, "changes Assets Manager browser test execution");
      addReason(selection, "auth", file, "changes auth/admin browser test execution");
      continue;
    }

    if (file === "tests/assets-manager-focused.spec.js" || file === "playwright.assets.config.js") {
      addReason(selection, "assets", file, "changes focused Assets Manager regression coverage");
      continue;
    }
    if (file === 'tests/helpers/canvas-assembly-control.mjs') {
      addReason(selection,'workers',file,'shared assembly/inspection/retention fixture executes through the ordinary Worker suite and native Q2 Canvas control');
      continue;
    }
    if (['tests/helpers/canvas-agent-model-operation-control.mjs', 'tests/helpers/canvas-agent-control.mjs', 'tests/helpers/canvas-agent-conversation-control.mjs'].includes(file)) {
      addReason(selection,'workers',file,'shared Canvas fixture executes signed provider, real persistence and native D1 callers');
      addReason(selection,'homepage',file,'shared fixture also executes rendered Canvas recovery and editable-film callers in both engines');
      continue;
    }
    if (HOMEPAGE_CORE_TEST_FILES.has(file)) {
      addReason(selection, "homepage", file, "changes homepage/frontend core regression coverage");
      continue;
    }
    if (isWorkerTest(file)) {
      addReason(selection,'workers',file,'changes Worker regression coverage or its isolated harness');
      if(file.includes('auth') || file==='tests/workers.spec.js') addReason(selection,'auth',file,'covers authenticated Worker behavior');
      continue;
    }
    if (file === "tests/fixtures/media/canvas-end-frame.mp4") {
      addReason(selection, "homepage", file, "executes Canvas native frame export in the existing core browser caller");
      addReason(selection, "workers", file, "executes Canvas owned-video and native runtime integration");
      continue;
    }
    if (file.startsWith("tests/fixtures/media/")) {
      addReason(selection, "homepage", file, "changes homepage media fixtures");
      addReason(selection, "carousel", file, "changes media fixtures used by the carousel matrix");
      continue;
    }
    if (AUTH_TEST_FILES.has(file)) {
      addReason(selection, "auth", file, "changes auth/admin regression coverage");
      continue;
    }
    if (file.startsWith("workers/")) {
      addReason(selection, "workers", file, "changes Worker runtime, configuration, migration, or shared code");
      if (file.startsWith("workers/auth/")) {
        addReason(selection, "auth", file, "changes auth/admin backend behavior");
      }
      continue;
    }

    if (file.startsWith("config/") || file.startsWith("scripts/")) {
      selectFullRegression(selection, file, "changes release, validation, or repository automation");
      continue;
    }

    if (ASSETS_MANAGER_PAGE_FILES.has(file)) {
      addReason(selection, "assets", file, "changes the Assets Manager page");
      addReason(selection, "static", file, "changes a GitHub Pages Assets Manager source");
      if (file === "js/pages/assets-manager/main.js") {
        addReason(selection, "auth", file, "changes authenticated Assets Manager behavior");
      }
      continue;
    }

    if (ASSETS_MANAGER_SHARED_FILES.has(file)) {
      addReason(selection, "assets", file, "changes shared Assets Manager behavior or guidance");
      addReason(selection, "auth", file, "changes member/admin frontend behavior");
      addReason(selection, "static", file, "changes a GitHub Pages shared frontend source");
      if (file === "js/shared/help-menu.js") {
        addReason(selection, "homepage", file, "changes shared Help Menu and locale-facing guidance");
      }
      continue;
    }

    if (["js/shared/canvas-model-contract.mjs", "js/shared/canvas-video-input.mjs"].includes(file)) {
      addReason(selection, "homepage", file, "executes Canvas model/inspector coverage through homepage core");
      addReason(selection, "auth", file, "changes authenticated model and credit contracts");
      addReason(selection, "workers", file, "is imported by Auth Canvas and member text generation");
      addReason(selection, "static", file, "changes the Canvas frontend model contract");
      continue;
    }

    if (CANVAS_UI_FILES.has(file)) {
      if (file === "js/pages/canvas/api.js") addReason(selection, "auth", file, "changes the authenticated Canvas API client; Canvas core exercises its effects");
      addReason(selection, "homepage", file, "executes Canvas workspace and save coordination coverage in the existing homepage core command");
      addReason(selection, "static", file, "changes a Canvas frontend source");
      continue;
    }

    if (GENERATE_LAB_UI_FILES.has(file)) {
      addReason(selection, "homepage", file, "executes Generate Lab model, reference, layout and locale coverage in the existing homepage core command");
      addReason(selection, "auth", file, "executes Generate Lab pricing, save identity and Assets handoff coverage in the existing auth command");
      addReason(selection, "static", file, "changes a Generate Lab frontend source");
      continue;
    }

    if (isStaticSource(file)) {
      addReason(selection, "static", file, "changes a GitHub Pages source or asset");
      if (AUTH_FRONTEND_FILES.has(file)
        || hasPrefix(file, AUTH_FRONTEND_PREFIXES)
        || AUTH_SHARED_PATTERNS.some((pattern) => pattern.test(file))) {
        addReason(selection, "auth", file, "changes an auth/admin/member frontend surface");
      } else {
        addReason(selection, "homepage", file, "changes a homepage or shared frontend surface");
      }

      if (["css/pages/pricing.css", "de/pricing.html", "pricing.html"].includes(file) || file.startsWith("js/pages/pricing/")) {
        addReason(selection, "homepage", file, "changes public Pricing behavior or locale parity");
      }

      if (file.startsWith("css/base/")
        || file.startsWith("css/components/")
        || file.startsWith("js/shared/")) {
        addReason(selection, "homepage", file, "changes shared frontend behavior");
        addReason(selection, "auth", file, "changes shared auth/admin frontend behavior");
      }
      continue;
    }

    selectFullRegression(selection, file, "has no narrow test mapping");
  }

  selection.docsOnly = changedFiles.length > 0
    && documentationCount === changedFiles.length
    && !forceFull;

  if (selection.full) {
    selection.homepage = true;
    selection.carousel = true;
    selection.assets = true;
    selection.workers = true;
    selection.auth = true;
    selection.dependencies = true;
    selection.workerDependencies = true;
    selection.docsOnly = false;
  }
  selection.runtime = selection.homepage
    || selection.memberModels
    || selection.carousel
    || selection.assets
    || selection.workers
    || selection.auth;

  for (const key of Object.keys(selection.reasons)) {
    selection.reasons[key] = [...new Set(selection.reasons[key])].sort();
  }
  return selection;
}

export function formatCiTestSelection(selection) {
  const suites = ["homepage", "memberModels", "carousel", "assets", "workers", "auth", "dependencies"]
    .filter((suite) => selection[suite]);
  return [
    `Changed files: ${selection.files.length}`,
    `Selected suites: ${suites.length > 0 ? suites.join(", ") : "none"}`,
    `Docs only: ${selection.docsOnly ? "yes" : "no"}`,
    `Static deploy input: ${selection.static ? "yes" : "no"}`,
    `Full regression: ${selection.full ? "yes" : "no"}`,
    `Acceptance policy: ${selection.policy}`,
  ].join("\n");
}

// Existing Worker job also tests the exact deployable Linux image when any of
// its inputs change. Unrelated worker-only releases do not build a container.
export function requiresPrivateMediaImage(files) {
  return files.some(f=>f.startsWith('workers/media/')||f.startsWith('services/homepage-ffmpeg-processor/')||f==='scripts/private-media-image.mjs'||f==='scripts/lib/local-media-test-process.mjs');
}
