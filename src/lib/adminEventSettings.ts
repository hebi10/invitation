import type { InvitationPageSummary } from '@/services/invitationPageService';

// Milliseconds preserve the exact limits of existing paid or scheduled invitations.
type Period = { enabled: boolean; startAt: number | null; endAt: number | null };
export type AdminEventSettings = {
  expected: Period & { published: boolean };
  period: Period | null; // No period change when only the publication radio was changed.
};

export function getAdminSettingsSnapshot(page: InvitationPageSummary): AdminEventSettings['expected'] {
  return {
    published: page.published,
    enabled: page.displayPeriodEnabled,
    startAt: page.displayPeriodStart?.getTime() ?? null,
    endAt: page.displayPeriodEnd?.getTime() ?? null,
  };
}

function isTimestamp(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) &&
    value >= -62135596800000 && value <= 253402300799999);
}

function isPeriod(value: unknown): value is Period {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    'enabled' in value && typeof value.enabled === 'boolean' &&
    'startAt' in value && isTimestamp(value.startAt) &&
    'endAt' in value && isTimestamp(value.endAt);
}

export function isAdminEventSettings(value: unknown): value is AdminEventSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !('expected' in value) || !isPeriod(value.expected) ||
      !('published' in value.expected) || typeof value.expected.published !== 'boolean' ||
      !('period' in value)) return false;
  const period = value.period;
  if (period === null) return true;
  if (!isPeriod(period)) return false;
  return period.enabled
    ? period.startAt !== null && period.endAt !== null && period.startAt <= period.endAt
    : period.startAt === null && period.endAt === null;
}
