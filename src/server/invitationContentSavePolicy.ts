import { normalizePhotoLayout } from '@/contracts/weddingPhoto';
import type { InvitationPageSeed } from '@/types/invitationPage';
import { sanitizeHeartIconPlaceholdersDeep } from '@/utils/textSanitizers';
import { isRecord } from '@/lib/invitationPageNormalization';
import { preserveWeddingThemeOverrides } from '@/lib/invitationThemePageData';

function preserveSectionVisibility(next: InvitationPageSeed['pageData'], saved: InvitationPageSeed['pageData']) {
  const result: NonNullable<InvitationPageSeed['pageData']> = {};
  for (const key of ['showGroomFamily', 'showBrideFamily', 'showAccounts', 'showWreathGuide'] as const) {
    const value = next?.[key];
    const previous = saved?.[key];
    if (typeof value === 'boolean') result[key] = value;
    else if (typeof previous === 'boolean') result[key] = previous;
    else if (value !== undefined) throw new Error('표시 설정을 다시 확인해 주세요.');
  }
  return result;
}

export function buildServerTrustedMobileInvitationPageConfigForSave(
  requestedConfig: InvitationPageSeed,
  currentConfig: InvitationPageSeed
): InvitationPageSeed {
  const currentOverrides: Record<string, unknown> = isRecord(currentConfig.pageData?.themeOverrides) ? currentConfig.pageData.themeOverrides : {};
  const requestedOverrides: Record<string, unknown> = isRecord(requestedConfig.pageData?.themeOverrides) ? requestedConfig.pageData.themeOverrides : {};
  const protectedThemes = Object.keys(currentOverrides).filter((theme) => {
    const current = currentOverrides[theme];
    return isRecord(current) && current.weddingCover !== undefined;
  });
  const themes = [...new Set([...Object.keys(requestedOverrides), ...protectedThemes])];
  const themeOverrides = themes.length || isRecord(requestedConfig.pageData?.themeOverrides) ? Object.fromEntries(themes.map((theme) => {
    const current = isRecord(currentOverrides[theme]) ? currentOverrides[theme] : {};
    const requested = isRecord(requestedOverrides[theme]) ? requestedOverrides[theme] : {};
    const editableFields = Object.fromEntries(Object.entries(requested).filter(([key]) => key !== 'weddingCover' && key !== 'photoLayout'));
    return [theme, {
      ...editableFields,
      ...(current.weddingCover !== undefined ? { weddingCover: current.weddingCover } : {}),
    }];
  })) : undefined;

  const layout = (currentConfig.eventType ?? 'wedding') === 'wedding'
    ? requestedConfig.pageData?.photoLayout ?? currentConfig.pageData?.photoLayout
    : undefined;
  const trusted: InvitationPageSeed = {
    ...requestedConfig,
    weddingDesignAccess: currentConfig.weddingDesignAccess,
    slug: currentConfig.slug,
    eventType: currentConfig.eventType,
    // Omission is not an edit. Keep explicit invalid values for validation in the transaction.
    ...(requestedConfig.introPresetId === undefined && currentConfig.introPresetId !== undefined
      ? { introPresetId: currentConfig.introPresetId } : {}),
    ...(requestedConfig.introStyle === undefined && currentConfig.introStyle !== undefined
      ? { introStyle: currentConfig.introStyle } : {}),
    ...(requestedConfig.weddingIntro === undefined && currentConfig.weddingIntro !== undefined
      ? { weddingIntro: currentConfig.weddingIntro } : {}),
    pageData: requestedConfig.pageData || currentConfig.pageData
      ? {
          ...requestedConfig.pageData,
          // Older clients can omit PC-only switches. An omission must never
          // make previously hidden contact details or bank accounts public.
          ...preserveSectionVisibility(requestedConfig.pageData, currentConfig.pageData),
          weddingCover: currentConfig.pageData?.weddingCover,
          photoLayout: layout === undefined ? undefined : normalizePhotoLayout(layout, currentConfig.features?.maxGalleryImages),
          themeOverrides,
          birthdayTheme: currentConfig.pageData?.birthdayTheme,
          generalEventTheme: currentConfig.pageData?.generalEventTheme,
        }
      : undefined,
    productTier: currentConfig.productTier,
    features: currentConfig.features,
    variants: currentConfig.variants,
  };
  return sanitizeHeartIconPlaceholdersDeep(preserveWeddingThemeOverrides(trusted, currentConfig.pageData));
}
