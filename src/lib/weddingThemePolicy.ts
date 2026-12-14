import { normalizeEventTypeKey } from '@/lib/eventTypes';
import { getWeddingPreviewThemeKeys, isWeddingPreviewThemeKey } from '@/lib/eventPreviewLinks';
import {
  BASE_WEDDING_THEME,
  DEFAULT_INVITATION_THEME,
  isInvitationThemeKey,
  isLegacyWeddingThemeKey,
  isWeddingDesignAccess,
  type InvitationThemeKey,
} from '@/lib/invitationThemes';
import { buildInvitationVariants } from '@/lib/invitationVariants';
import type { InvitationPageSeed, InvitationPageVariants } from '@/types/invitationPage';

export function withWeddingThemeAvailability<T extends InvitationPageSeed>(config: T): T {
  if (normalizeEventTypeKey(config.eventType) !== 'wedding') return config;
  const defaults = buildInvitationVariants(config.slug, config.displayName);
  const variants: InvitationPageVariants = {};
  for (const theme of getWeddingPreviewThemeKeys()) {
    const variant = defaults[theme]!;
    variants[theme] = {
      ...variant,
      ...config.variants[theme],
      available: true,
      path: variant.path,
    };
  }
  return { ...config, variants };
}

export function preserveWeddingDesignAccess(config: InvitationPageSeed, storedAccess: unknown) {
  if (normalizeEventTypeKey(config.eventType) !== 'wedding') return config;
  const established = { ...config };
  // An absent marker means the event predates both restricted URL policies.
  if (isWeddingDesignAccess(storedAccess)) established.weddingDesignAccess = storedAccess;
  else delete established.weddingDesignAccess;
  return withWeddingThemeAvailability(established);
}

export function resolveInvitationCreationTheme(eventType: unknown, theme: InvitationThemeKey): InvitationThemeKey {
  return normalizeEventTypeKey(eventType) === 'wedding' ? BASE_WEDDING_THEME : theme;
}

export function resolveLegacyWeddingTheme(
  page: InvitationPageSeed | null | undefined,
  source: unknown
) {
  return page && (page.eventType ?? 'wedding') === 'wedding' &&
    page.weddingDesignAccess === undefined && isLegacyWeddingThemeKey(source)
    ? source
    : undefined;
}

export function resolveContentDefaultTheme(
  config: InvitationPageSeed,
  requested: InvitationThemeKey | undefined,
  stored: unknown
): InvitationThemeKey {
  if ((config.eventType ?? 'wedding') !== 'wedding') {
    return requested ?? (isInvitationThemeKey(stored) ? stored : DEFAULT_INVITATION_THEME);
  }
  const historical = resolveLegacyWeddingTheme(config, stored);
  // Old editors can send the visible fallback when saving unrelated fields.
  // An explicit change to simple uses the dedicated default-theme action.
  if (historical && (!isWeddingPreviewThemeKey(requested) || requested === BASE_WEDDING_THEME)) {
    return historical;
  }
  if (isWeddingPreviewThemeKey(requested)) return requested;
  return isWeddingPreviewThemeKey(stored) ? stored : BASE_WEDDING_THEME;
}

export function resolveWeddingRouteTheme(
  page: InvitationPageSeed | null | undefined,
  requestedTheme?: string | null,
  defaultTheme?: string | null
) {
  if (!page || (page.eventType ?? 'wedding') !== 'wedding') return null;
  if (requestedTheme == null) {
    return isWeddingPreviewThemeKey(defaultTheme) ? defaultTheme : BASE_WEDDING_THEME;
  }
  if (isWeddingPreviewThemeKey(requestedTheme)) return requestedTheme;
  return resolveLegacyWeddingTheme(page, requestedTheme) ? BASE_WEDDING_THEME : null;
}
