// Single source of truth for what the release archives contain besides generated artefacts.
// Used by scripts/build.mjs, scripts/release.mjs and scripts/verify-dist.mjs, and checked by tests.

/** Legal banner prepended to the bundled plugin.js and ui.js (deterministic, no dates of build). */
export const LEGAL_BANNER = '/*! LayerCode | MIT License | Copyright (c) 2026 Vasco Faro */';

/** The eight runtime files of dist/ (sorted). dist/ contains exactly these. */
export const RUNTIME_FILES = [
  'VERSION',
  'icon.png',
  'icon.svg',
  'manifest.json',
  'plugin.js',
  'ui.css',
  'ui.html',
  'ui.js',
];

/** Repository files added next to the runtime files inside the plugin archive. */
export const PLUGIN_ZIP_EXTRA_FILES = ['LICENSE'];

/** Licence documents shipped in every documentation-style archive. */
export const LEGAL_FILES = ['LICENSE', 'GENERATED_CODE.md', 'THIRD_PARTY_NOTICES.md'];

/** Sorted entry names (relative to the archive folder) of the runtime plugin archive. */
export function pluginZipEntries(distFiles = RUNTIME_FILES) {
  return [...new Set([...distFiles, ...PLUGIN_ZIP_EXTRA_FILES])].sort();
}

/** Documents copied (flattened) into the security-review archive. */
export const SECURITY_REVIEW_DOCS = [
  'SECURITY.md',
  'docs/security-model.md',
  'docs/threat-model.md',
  'docs/dependency-policy.md',
  'docs/known-limitations.md',
  'docs/validation-results.md',
  'docs/penpot-compatibility.md',
  ...LEGAL_FILES,
  'docs/security-review-summary.md',
  'docs/license-inventory.md',
  'docs/licensing.md',
  'docs/reproducibility.md',
  'docs/offline-verification.md',
  'docs/installation.md',
  'docs/deployment.md',
];

/** Paths (files or folders) included in the deployment-docs archive. */
export const DEPLOYMENT_DOCS_PATHS = [
  'docs',
  'README.md',
  'CHANGELOG.md',
  'ROADMAP.md',
  'SECURITY.md',
  ...LEGAL_FILES,
  'deploy',
  'integration/penpot/airgap',
  'integration/penpot/docker-compose.yml',
  'integration/penpot/docker-compose.airgap.yml',
];

/** Files copied into LayerCode-Review/licenses/. */
export const REVIEW_LICENSE_FILES = [
  ...LEGAL_FILES,
  'docs/license-inventory.md',
  'docs/licensing.md',
  'scripts/license-evidence.json',
];

/** Files copied to the top level of LayerCode-Review/. */
export const REVIEW_TOP_LEVEL_FILES = ['LICENSE', 'GENERATED_CODE.md'];
