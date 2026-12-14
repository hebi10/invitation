import { normalizeEventTypeKey } from '@/lib/eventTypes';
import { getWeddingPreviewThemeKeys, isWeddingPreviewThemeKey } from '@/lib/eventPreviewLinks';
import { BASE_WEDDING_THEME, buildInvitationThemeRoutePath, DEFAULT_INVITATION_THEME, type InvitationThemeKey } from '@/lib/invitationThemes';
import { buildInvitationVariants } from '@/lib/invitationVariants';
import type { InvitationPageSeed } from '@/types/invitationPage';

// New invitations have a single design. Legacy flags can predate the six-design
// offer, so existing invitations keep every registered wedding URL.
export function withWeddingThemeAvailability<T extends InvitationPageSeed>(config: T): T {
  if (normalizeEventTypeKey(config.eventType) !== 'wedding') return config;
  const defaults = buildInvitationVariants(config.slug, config.displayName);
  const variants = config.weddingDesignAccess === 'base-only' ? { ...defaults } : { ...config.variants };
  for (const theme of getWeddingPreviewThemeKeys()) {
    variants[theme] = {
      ...defaults[theme]!,
      ...config.variants[theme],
      available: config.weddingDesignAccess !== 'base-only' || theme === BASE_WEDDING_THEME,
      path: buildInvitationThemeRoutePath(config.slug, theme),
    };
  }
  return { ...config, variants };
}

export function preserveWeddingDesignAccess(config: InvitationPageSeed, storedAccess: unknown) {
  if (storedAccess === 'base-only') {
    return withWeddingThemeAvailability({ ...config, weddingDesignAccess: storedAccess });
  }
  if (!config.weddingDesignAccess) return config;
  const established = { ...config };
  delete established.weddingDesignAccess;
  return withWeddingThemeAvailability(established);
}

export function resolveInvitationCreationTheme(eventType: unknown, theme: InvitationThemeKey): InvitationThemeKey {
  return normalizeEventTypeKey(eventType) === 'wedding' ? BASE_WEDDING_THEME : theme;
}

export function resolveWeddingRouteTheme(
  page: InvitationPageSeed | null | undefined,
  requestedTheme?: string | null,
  defaultTheme?: string | null
) {
  if (!page) return null;
  if (page.weddingDesignAccess === 'base-only') {
    return requestedTheme == null || requestedTheme === BASE_WEDDING_THEME ? BASE_WEDDING_THEME : null;
  }
  if (requestedTheme != null) {
    return isWeddingPreviewThemeKey(requestedTheme) ? requestedTheme : null;
  }
  return isWeddingPreviewThemeKey(defaultTheme) ? defaultTheme : DEFAULT_INVITATION_THEME;
}
