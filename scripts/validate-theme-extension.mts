import fs from 'node:fs/promises';
import { register } from 'node:module';
import './test-css-module-register.cjs';
import path from 'node:path';

import {
  DEFAULT_INVITATION_THEME,
  WEDDING_INVITATION_THEME_KEYS,
  INVITATION_THEME_KEYS,
  getInvitationThemeLabel,
  getInvitationThemeSalesPolicy,
  getPurchasableInvitationThemeKeys,
  getSelectableInvitationThemeKeys,
} from '../src/lib/invitationThemes';
import { designThemes, guideSamplePages } from '../apps/mobile/src/constants/content';
import { resolveAppDeepLink } from '../apps/mobile/src/lib/appDeepLink';
import {
  buildLinkedInvitationCardFromPageSummary,
  getLinkedInvitationThemeKeys,
  getLinkedInvitationThemePreviewUrl,
  mergeLinkedInvitationCard,
  sanitizeLinkedInvitationCards,
} from '../apps/mobile/src/lib/linkedInvitationCardsModel';
import {
  getSelectedTargetThemeState,
} from '../apps/mobile/src/features/manage/ticketThemeValidation';

const projectRoot = process.cwd();
const sourceFiles = {
  themeStep: path.join(projectRoot, 'src/app/page-wizard/steps/ThemeStep.tsx'),
  ticketModal: path.join(
    projectRoot,
    'apps/mobile/src/features/manage/components/PeriodExtensionModal.tsx'
  ),
};

function parseExpectedThemeCount() {
  const argument = process.argv.find((item) =>
    item.startsWith('--expected-theme-count=')
  );

  if (!argument) {
    return INVITATION_THEME_KEYS.length;
  }

  const parsed = Number(argument.split('=')[1]);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error('Invalid --expected-theme-count value.');
  }

  return parsed;
}

function pushFailure(failures: string[], condition: boolean, message: string) {
  if (!condition) {
    failures.push(message);
  }
}

async function readSource(filePath: string) {
  return fs.readFile(filePath, 'utf8');
}

async function main() {
  const failures: string[] = [];
  const expectedThemeCount = parseExpectedThemeCount();
  const themeKeys = [...WEDDING_INVITATION_THEME_KEYS];
  const expectedDesigns = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'];
  pushFailure(failures,
    JSON.stringify(themeKeys) === JSON.stringify(expectedDesigns) && DEFAULT_INVITATION_THEME === 'simple',
    'The six wedding designs must start with the default simple theme in the agreed order.'
  );

  pushFailure(
    failures,
    INVITATION_THEME_KEYS.length >= expectedThemeCount,
    `Expected at least ${expectedThemeCount} registered themes, but found ${INVITATION_THEME_KEYS.length}.`
  );
  pushFailure(
    failures,
    new Set(INVITATION_THEME_KEYS).size === INVITATION_THEME_KEYS.length,
    'Theme keys must be unique.'
  );

  const defaultThemeCount = INVITATION_THEME_KEYS.filter(
    (themeKey) => getInvitationThemeSalesPolicy(themeKey).isDefault
  ).length;
  pushFailure(
    failures,
    defaultThemeCount === 1,
    `Exactly one theme must be marked as default, but found ${defaultThemeCount}.`
  );

  const selectableThemes = getSelectableInvitationThemeKeys();
  const purchasableThemes = getPurchasableInvitationThemeKeys();
  pushFailure(
    failures,
    purchasableThemes.length === 1 && purchasableThemes[0] === 'simple',
    'New purchases must offer only the base wedding theme.'
  );

  pushFailure(
    failures,
    selectableThemes.length === 1 && selectableThemes[0] === 'simple' && designThemes.length === selectableThemes.length,
    'Mobile create theme list must match selectable theme policies.'
  );
  selectableThemes.forEach((themeKey) => {
    pushFailure(
      failures,
      designThemes.some((theme) => theme.key === themeKey),
      `Selectable theme "${themeKey}" is missing from mobile create designThemes.`
    );
  });

  pushFailure(
    failures,
    guideSamplePages.length === themeKeys.length,
    'Mobile guide samples must cover all six wedding designs.'
  );
  themeKeys.forEach((themeKey) => {
    pushFailure(
      failures,
      guideSamplePages.some((page) => page.themeKey === themeKey),
      `Guide sample pages do not contain theme "${themeKey}".`
    );
  });

  register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
  const [themeStepSource, ticketModalSource, registry] = await Promise.all([
    readSource(sourceFiles.themeStep),
    readSource(sourceFiles.ticketModal),
    import('../src/app/_components/themeRenderers/registry.ts'),
  ]);

  pushFailure(
    failures,
    themeStepSource.includes('getSelectableThemeKeysForEventType(') &&
      themeStepSource.includes('selectableThemeKeys.map'),
    'Web wizard must render theme options from event-type selectable theme helpers.'
  );
  // Linked theme persistence and preview URLs are exercised below through the
  // public model functions, independently of which screen or hook calls them.
  pushFailure(
    failures,
    !ticketModalSource.includes('onApplyThemeChange') &&
      !ticketModalSource.includes('onPurchaseTargetTheme') &&
      !ticketModalSource.includes('onPurchase') &&
      ticketModalSource.includes('onRecover') &&
      ticketModalSource.includes('이전 결제 복구') &&
      !ticketModalSource.includes('5,000원 결제로 6개월 연장'),
    'The legacy recovery modal must not sell extensions or ticket packs.'
  );

  const renderers = registry.WEDDING_THEME_RENDERER_REGISTRY;
  pushFailure(failures, JSON.stringify(renderers.map(entry => entry.key)) === JSON.stringify(expectedDesigns),
    'The public renderer registry must expose exactly the six active designs.');
  themeKeys.forEach((themeKey) => {
    pushFailure(
      failures,
      typeof registry.getWeddingThemeRenderer(themeKey) === 'function',
      `Web wedding renderer registry is missing selectable theme "${themeKey}".`
    );
  });

  const primaryTheme = themeKeys[0];
  const secondaryTheme = themeKeys[1] ?? primaryTheme;
  const tertiaryTheme = themeKeys[2] ?? null;
  const previewUrlMap = Object.fromEntries(
    themeKeys.map((themeKey) => [
      themeKey,
      `https://example.com/theme-extension/${themeKey}/`,
    ])
  ) as Record<string, string>;

  const pageSummary = {
    slug: 'theme-extension-test',
    displayName: 'Theme Extension Test',
    published: true,
    productTier: 'premium' as const,
    defaultTheme: primaryTheme,
    features: {
      maxGalleryImages: 18,
      shareMode: 'card' as const,
      showMusic: true,
      showCountdown: true,
      showGuestbook: true,
    },
    ticketCount: 3,
    displayPeriod: {
      enabled: true,
      startDate: '2026-04-20',
      endDate: '2026-10-20',
    },
  };

  const config = {
    slug: pageSummary.slug,
    displayName: pageSummary.displayName,
    description: 'Theme extension validation',
    date: '2026-11-22',
    venue: 'Validation Hall',
    groomName: 'Groom',
    brideName: 'Bride',
    couple: {
      groom: { name: 'Groom' },
      bride: { name: 'Bride' },
    },
    variants: Object.fromEntries(
      themeKeys.map((themeKey) => [
        themeKey,
        {
          available: true,
          path: `/${pageSummary.slug}/${themeKey}`,
          displayName: `${pageSummary.displayName} (${getInvitationThemeLabel(themeKey)})`,
        },
      ])
    ),
  };

  const baseLinks = {
    publicUrl: previewUrlMap[primaryTheme],
    previewUrls: {
      default: previewUrlMap[primaryTheme],
      ...previewUrlMap,
    },
  };

  const linkedCard = buildLinkedInvitationCardFromPageSummary(pageSummary, {
    publicUrl: baseLinks.publicUrl,
    links: baseLinks,
    config,
    ticketCount: pageSummary.ticketCount,
  });

  pushFailure(
    failures,
    JSON.stringify(getLinkedInvitationThemeKeys(linkedCard)) === JSON.stringify(themeKeys),
    'Linked invitation card must preserve every registered theme key.'
  );

  const restoredCards = sanitizeLinkedInvitationCards([
    {
      ...linkedCard,
      session: null,
    },
  ]);

  pushFailure(
    failures,
    restoredCards.length === 1 &&
      JSON.stringify(getLinkedInvitationThemeKeys(restoredCards[0]!)) ===
        JSON.stringify(themeKeys),
    'Stored linked invitation cards must restore the full linked theme list.'
  );

  const changedLinks = {
    ...baseLinks,
    publicUrl: previewUrlMap[secondaryTheme],
    previewUrls: {
      ...baseLinks.previewUrls,
      default: previewUrlMap[secondaryTheme],
    },
  };
  const changedCard = buildLinkedInvitationCardFromPageSummary(
    {
      ...pageSummary,
      defaultTheme: secondaryTheme,
    },
    {
      publicUrl: changedLinks.publicUrl,
      links: changedLinks,
      config,
      ticketCount: pageSummary.ticketCount,
    }
  );
  const mergedCard = mergeLinkedInvitationCard(linkedCard, changedCard);

  pushFailure(
    failures,
    getLinkedInvitationThemePreviewUrl(mergedCard, secondaryTheme) ===
      previewUrlMap[secondaryTheme],
    'Preview URL for the new default theme must stay valid after a default theme change.'
  );
  if (tertiaryTheme) {
    pushFailure(
      failures,
      getLinkedInvitationThemePreviewUrl(mergedCard, tertiaryTheme) ===
        previewUrlMap[tertiaryTheme],
      'Preview URL for additional themes must stay valid after a default theme change.'
    );
  }

  if (tertiaryTheme) {
    const ticketTargetState = getSelectedTargetThemeState({
      currentTheme: primaryTheme,
      selectedTargetTheme: tertiaryTheme,
      availableThemes: [primaryTheme, secondaryTheme],
    });

    pushFailure(
      failures,
      !purchasableThemes.includes(tertiaryTheme) && ticketTargetState.canPurchaseTargetTheme,
      'The legacy ticket state remains readable while new purchases exclude legacy wedding themes.'
    );

    const appSchemeResolution = resolveAppDeepLink(
      `mobileinvitation://create?ticketIntent=extra-variant&targetTheme=${tertiaryTheme}`
    );
    pushFailure(
      failures,
      appSchemeResolution.type === 'route' &&
        typeof appSchemeResolution.href !== 'string' &&
        appSchemeResolution.href.pathname === '/create' &&
        appSchemeResolution.href.params?.targetTheme === tertiaryTheme,
      'App-scheme deep link must preserve the new theme key.'
    );

    const webLinkResolution = resolveAppDeepLink(
      `https://msgnote.kr/app/create?ticketIntent=extra-variant&targetTheme=${tertiaryTheme}`
    );
    pushFailure(
      failures,
      webLinkResolution.type === 'route' &&
        typeof webLinkResolution.href !== 'string' &&
        webLinkResolution.href.pathname === '/create' &&
        webLinkResolution.href.params?.targetTheme === tertiaryTheme,
      'Web deep link must preserve the new theme key.'
    );
  }

  if (failures.length > 0) {
    console.error('Theme extension validation failed:');
    failures.forEach((failure, index) => {
      console.error(`${index + 1}. ${failure}`);
    });
    process.exitCode = 1;
    return;
  }

  console.log(
    `Theme extension validation passed for ${themeKeys.length} wedding designs and ${INVITATION_THEME_KEYS.length} registered themes.`
  );
  console.log(
    'For a new theme rollout, run this script with the updated registered theme count and follow docs/theme-extension-test-plan.md.'
  );
}

await main();
