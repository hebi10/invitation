import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const core = [
  'test-mobile-play-update',
  'test-mobile-account-intro',
  'test-invitation-intro-2b-parity',
  'test-mobile-editor-save-policy',
  'test-mobile-wedding-photo',
  'test-mobile-photo-controls',
  'test-mobile-wedding-inputs',
  'test-mobile-editor-improvements',
  'test-mobile-live-draft-preview',
  'test-mobile-draft-rendering',
  'test-mobile-native-editor-media',
  'test-mobile-editor-delimited-rows',
  'test-mobile-invitation-visibility',
  'test-mobile-purchase-summary',
  'test-wedding-url-themes',
  'test-mobile-wedding-design-access',
  'test-mobile-ui-tokens',
  'test-mobile-clipboard',
  'test-mobile-stage2-design',
  'test-mobile-stage3-design',
  'test-owner-guestbook',
  'test-mobile-stage4-editor-design',
  'test-mobile-stage5-modal-design',
  'test-mobile-stage6-system-design',
  'test-mobile-stage7-final-qa',
  'test-mobile-stage8-input-ux',
  'test-mobile-stage9-account-reliability',
  'test-mobile-stage10-auth-transitions',
  'test-mobile-stage11-single-price',
  'test-mobile-single-creation-no-renewal',
  'test-mobile-stage13-layout-density',
  'test-background-music-playback',
  'test-wedding-public-stage1',
  'test-wedding-public-stage2',
  'test-wedding-public-stage3',
  'test-wedding-public-stage4',
  'test-wedding-public-stage5',
  'test-wedding-public-map-security',
  'test-wedding-map-providers',
  'test-wedding-music-recovery',
  'test-gift-info-copy',
  'test-music-editor',
  'test-wedding-intro-settings',
  'test-wedding-intro-policy',
  'test-invitation-intro-catalog',
  'test-invitation-intro-02b-pc',
  'test-invitation-intro-02c-android',
  'test-invitation-intro-02d-public',
  'test-invitation-intro-03d',
  'test-quiet-invitation-tokens',
  'validate-theme-extension',
  'test-admin-created-event-ownership',
  'test-admin-customer-selection',
  'test-admin-comment-pending-ui',
  'test-admin-manager-recovery',
  'test-admin-data-mutations',
  'test-admin-query-recovery',
  'test-admin-customer-account-assignment-filters',
  'test-admin-event-deletion-policy',
  'test-admin-event-deletion-ui-contracts',
  'test-admin-event-preview-links',
  'test-admin-event-workspace-model',
  'test-admin-default-theme',
  'test-admin-visibility-isolation',
  'test-admin-navigation-context',
  'test-customer-followup-flows',
  'test-wizard-preview-startup',
  'test-non-wedding-content-read',
  'test-admin-invitation-summary',
  'test-admin-ownership-invite-status',
  'test-birthday-event-rendering',
  'test-wedding-design-catalog',
  'test-customer-page-wizard-save-route',
  'test-customer-handoff-completion',
  'test-customer-private-preview',
  'test-customer-guestbook-management',
  'test-media-asset-management',
  'test-media-migration-preflight',
  'test-admin-media-library',
  'test-mobile-upload-cleanup',
  'test-wizard-stable-media',
  'test-customer-account-ui-contracts',
  'test-customer-event-presentation',
  'test-customer-event-self-claim',
  'test-customer-wallet-compensation',
  'test-demo-experience-core',
  'test-demo-experience-admin-gateway',
  'test-demo-experience-customer',
  'test-demo-experience-preview',
  'test-demo-experience-seeds',
  'test-demo-experience-wizard',
  'test-dummy-event-seeds',
  'test-event-ownership-invite-policy',
  'test-sales-invitation',
  'test-sales-invitation-ui',
  'test-event-slug-index',
  'test-first-birthday-page-rendering',
  'test-wedding-hanji',
  'test-gallery-carousel-rendering',
  'test-wedding-compact-sections-rendering',
  'test-wedding-calendar',
  'test-simple-wedding-rendering',
  'test-wedding-photo-free-rendering',
  'test-wedding-cover-rendering',
  'test-wedding-simple-p1-and-sample-p0',
  'test-wedding-frames-music',
  'test-wedding-editorial-botanical',
  'test-wedding-ui07-a06',
  'test-wedding-ui07-a07',
  'test-wedding-ui07-a09',
  'test-wedding-ui07-c',
  'test-wedding-ui07-d',
  'test-wedding-ui07-e',
  'test-wedding-ui07-f',
  'test-wedding-ui08-02',
  'test-wedding-ui08-03',
  'test-wedding-ui08-04',
  'test-wedding-ui09-01',
  'test-wedding-ui09-02',
  'test-wedding-ui09-03',
  'test-wedding-ui09-04',
  'test-wedding-cover-settings',
  'test-wedding-cover-editor',
  'test-image-upload-optimization',
  'test-invitation-metadata',
  'test-memory-dynamic-metadata',
  'test-wizard-image-upload-state',
  'test-guestbook-pagination',
  'test-guestbook-query-states',
  'test-invitation-product-policy',
  'test-homepage-ui-contracts',
  'test-kakao-share-url-policy',
  'test-opening-event-rendering',
  'test-page-wizard-event-type-lock',
  'test-page-wizard-workspace',
  'test-wizard-reload-safety',
  'test-wizard-image-library',
  'test-customer-link-recovery',
  'test-wizard-form-actions',
  'test-wizard-editor-disclosures',
  'test-wizard-sharing-preview',
  'test-page-wizard-schedule-time',
  'test-public-invitation-behavior',
  'test-public-invitation-visual-world',
  'test-wedding-postcard-photo-sequence',
  'test-sample-invitation-fallback',
  'test-wedding-theme-accessibility',
  'test-wedding-theme-performance',
  'test-wedding-theme-style-contracts',
];

const security = [
  'test-mobile-release-automation',
  'test-mobile-play-publish',
  'test-mobile-kakao-share',
  'test-customer-ownership-confirmed-account',
  'test-mobile-private-preview',
  'test-mobile-create-validation',
  'test-mobile-account-return',
  'test-mobile-ticket-extension',
  'test-mobile-real-billing-client',
  'test-mobile-real-billing-server',
  'test-refund-access-policy',
  'test-mobile-billing-atomic-fulfillment',
  'test-mobile-pending-billing',
  'test-password-recovery',
  'test-customer-auth-return',
  'test-admin-api-auth',
  'test-admin-owner-image-upload-routing',
  'test-customer-api-auth',
  'test-customer-auth-route-policy',
  'test-customer-verified-editing',
  'test-demo-experience-session',
  'test-demo-experience-api-policy',
  'test-demo-experience-cleanup-policy',
  'test-editable-image-upload-validation',
  'test-event-ownership-invite-routes',
  'test-admin-owner-assignment-concurrency',
  'test-kakao-address-search-error-policy',
  'test-kakao-map-infowindow-sanitization',
  'test-mobile-customer-auth-policy',
  'test-mobile-production-api-origin',
  'test-mobile-device-id-and-billing-policy',
  'test-mobile-save-entitlement-policy',
  'test-mobile-session-security-policy',
  'test-public-access-block-reasons',
  'test-rate-limit-policy',
  'test-event-security-boundary',
  'test-event-summary-write-isolation',
  'test-invitation-content-concurrency',
  'test-public-event-summary',
  'test-mobile-async-session',
  'test-mobile-auth-recovery',
  'test-security-hardening',
];

const architecture = [
  'test-api-repository-boundary',
  'test-demo-experience-boundary',
  'test-demo-experience-routes',
  'test-event-write-paths',
  'test-project-guardrails',
  'test-route-docs-consistency',
  'test-service-repository-boundary',
];

const emulator = [
  'test-admin-event-deletion-emulator',
  'test-billing-fulfillment-lock',
  'test-invitation-content-concurrency-emulator',
  'test-demo-experience-repository-emulator',
  'test-event-ownership-invite-emulator',
  'test-sales-invitation-emulator',
  'test-firestore-rules-emulator',
  'test-storage-rules-emulator',
  'test-invitation-media-pilot-emulator',
];

const unique = (testIds) => [...new Set(testIds)];
const suites = {
  core,
  security,
  architecture,
  emulator,
  fast: unique([...core, ...security, ...architecture]),
};
const allTestIds = unique(Object.values(suites).flat());
const scriptsDirectory = path.resolve(process.cwd(), 'scripts');

function resolveNpxCliPath() {
  const nodeDirectory = path.dirname(process.execPath);
  const candidates = [
    process.env.npm_execpath
      ? path.join(path.dirname(process.env.npm_execpath), 'npx-cli.js')
      : null,
    path.join(nodeDirectory, 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.resolve(nodeDirectory, '..', 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js'),
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate)) ?? null;
}

const npxCliPath = resolveNpxCliPath();

function testFilePath(testId) {
  return path.join(scriptsDirectory, `${testId}.mts`);
}

function validateRegistry() {
  for (const [suiteName, testIds] of Object.entries(suites)) {
    if (unique(testIds).length !== testIds.length) {
      throw new Error(`테스트 묶음에 중복 항목이 있습니다: ${suiteName}`);
    }
  }

  const missingFiles = allTestIds.filter((testId) => !existsSync(testFilePath(testId)));
  if (missingFiles.length > 0) {
    throw new Error(`테스트 파일을 찾을 수 없습니다: ${missingFiles.join(', ')}`);
  }
  if (!npxCliPath) {
    throw new Error('npm 실행 파일(npx-cli.js)을 찾을 수 없습니다.');
  }
}

function printRegistry() {
  console.log('사용 가능한 테스트 묶음:');
  for (const [suiteName, testIds] of Object.entries(suites)) {
    console.log(`- ${suiteName} (${testIds.length})`);
  }
  console.log('\n사용 가능한 개별 테스트:');
  for (const testId of allTestIds) {
    console.log(`- ${testId}`);
  }
}

function resolveTests(target) {
  if (suites[target]) {
    return suites[target];
  }
  if (allTestIds.includes(target)) {
    return [target];
  }
  return null;
}

validateRegistry();

const target = process.argv[2] ?? 'fast';
if (target === '--list') {
  printRegistry();
  process.exit(0);
}

const selectedTests = resolveTests(target);
if (!selectedTests) {
  console.error(`알 수 없는 테스트 묶음 또는 테스트 ID입니다: ${target}\n`);
  printRegistry();
  process.exit(1);
}

// Hook-based components need React's client server-rendering entrypoint.
const clientRenderingTests = new Set([
  'test-sales-invitation-ui',
  ...core.filter(testId => testId.startsWith('test-wedding-ui0')),
  'validate-theme-extension',
  'test-admin-navigation-context',
  'test-customer-followup-flows',
  'test-admin-query-recovery',
  'test-customer-private-preview',
  'test-wizard-sharing-preview',
  'test-customer-handoff-completion',
  'test-homepage-ui-contracts',
  'test-guestbook-query-states',
  'test-wizard-editor-disclosures',
  'test-wedding-intro-policy',
  'test-invitation-intro-catalog',
  'test-invitation-intro-02b-pc',
  'test-mobile-draft-rendering',
  'test-simple-wedding-rendering',
  'test-wedding-photo-free-rendering',
  'test-wedding-cover-rendering',
  'test-wedding-cover-editor',
  'test-gallery-carousel-rendering',
  'test-wedding-compact-sections-rendering',
]);
const cssRenderingTests = new Set([
  ...clientRenderingTests,
  'test-public-invitation-visual-world',
]);
const cssModuleRegisterPath = path.join(scriptsDirectory, 'test-css-module-register.cjs').replaceAll('\\', '/');

// Keep all checks independent: report every broken contract in one CI run.
// A non-empty failure list always exits nonzero, so aggregation cannot mask a failed test.
const failedTests = [];
for (const testId of selectedTests) {
  console.log(`\n[test-suite] ${testId}`);
  const result = spawnSync(
    process.execPath,
    [npxCliPath, '--yes', 'tsx',
      ...(clientRenderingTests.has(testId) ? [] : ['--conditions', 'react-server']),
      testFilePath(testId)],
    {
      cwd: process.cwd(),
      // NODE_OPTIONS also reaches the registry rendering subprocess.
      env: cssRenderingTests.has(testId)
        ? { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require "${cssModuleRegisterPath}"`.trim() }
        : process.env,
      shell: false,
      stdio: 'inherit',
    }
  );

  if (result.error) {
    console.error(result.error.message);
    failedTests.push({ testId, reason: result.error.message });
    continue;
  }
  if (result.status !== 0) {
    failedTests.push({ testId, reason: `exit ${result.status ?? 'unknown'}` });
  }
}

if (failedTests.length > 0) {
  console.error(`\n[test-suite] FAILED ${failedTests.length}/${selectedTests.length} checks:`);
  for (const failure of failedTests) {
    console.error(` - ${failure.testId}: ${failure.reason}`);
  }
  process.exitCode = 1;
} else {
  console.log(`\n[test-suite] PASSED ${selectedTests.length} checks`);
}
