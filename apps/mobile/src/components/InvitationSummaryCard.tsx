import { Image } from 'expo-image';
import { useEffect, useState, type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AppPalette } from '../constants/theme';
import { AppText } from './AppText';
import { ProtectedEditorImage } from './ProtectedEditorImage';
import { isStableNativeMediaReference } from '../lib/nativeEditorMedia';

export type InvitationSummaryTone = 'success' | 'notice' | 'neutral';

type InvitationSummaryCardProps = PropsWithChildren<{
  palette: AppPalette;
  name: string;
  contextLabel: string;
  imageUrl?: string | null;
  dateLabel?: string | null;
  statusLabel: string;
  statusTone?: InvitationSummaryTone;
  periodLabel?: string | null;
  selected?: boolean;
  compact?: boolean;
}>;

export function InvitationSummaryCard({
  palette,
  name,
  contextLabel,
  imageUrl,
  dateLabel,
  statusLabel,
  statusTone = 'neutral',
  periodLabel,
  selected = false,
  compact = false,
  children,
}: InvitationSummaryCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [imageUrl]);

  const validImageUrl = imageUrl?.trim();
  const protectedCover = Boolean(validImageUrl && isStableNativeMediaReference(validImageUrl));
  const showsActualCover = Boolean(
    validImageUrl && !protectedCover && /^https?:\/\//i.test(validImageUrl) && !imageFailed
  );
  const coverStyles = [styles.cover, compact ? styles.coverCompact : null, { backgroundColor: palette.surfaceMuted }];
  const statusBackgroundColor =
    statusTone === 'success' ? palette.successSoft
      : statusTone === 'notice' ? palette.noticeSoft : palette.surfaceMuted;
  const statusTextColor =
    statusTone === 'success' ? palette.success
      : statusTone === 'notice' ? palette.notice : palette.textMuted;

  return (
    <View
      style={[
        styles.card,
        compact ? styles.cardCompact : null,
        {
          backgroundColor: palette.surface,
          borderColor: selected ? palette.accent : palette.cardBorder,
        },
      ]}
    >
      <View style={[styles.overview, compact ? styles.overviewCompact : null]}>
        {selected && protectedCover && validImageUrl ? (
          <ProtectedEditorImage uri={validImageUrl} alt={`${name} 실제 대표 사진`} style={coverStyles} />
        ) : showsActualCover && validImageUrl ? (
          <Image
            source={{ uri: validImageUrl }}
            style={coverStyles}
            contentFit="cover"
            contentPosition="top"
            alt={`${name} 실제 대표 사진`}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={[coverStyles, styles.coverPlaceholder]}>
            <AppText variant="caption" color={palette.textMuted}>
              {validImageUrl ? '미리보기 없음' : '사진 없음'}
            </AppText>
          </View>
        )}
        <View style={[styles.details, compact ? styles.detailsCompact : null]}>
          <View style={styles.headingRow}>
            <AppText variant="cardTitle" style={styles.name}>{name}</AppText>
            <View style={[styles.status, { backgroundColor: statusBackgroundColor }]}>
              <AppText variant="caption" color={statusTextColor}>
                {statusLabel}
              </AppText>
            </View>
          </View>
          <AppText variant="caption" color={palette.textMuted}>
            {contextLabel}
          </AppText>
          {dateLabel ? (
            <AppText variant="caption" color={palette.textMuted}>
              {dateLabel}
            </AppText>
          ) : null}
          {periodLabel ? (
            <AppText variant="caption" color={palette.textMuted}>
              {periodLabel}
            </AppText>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 0,
    padding: 14,
    gap: 14,
  },
  cardCompact: { padding: 10, gap: 8 },
  overviewCompact: { gap: 10 },
  coverCompact: { width: 64, height: 84 },
  detailsCompact: { gap: 3 },
  overview: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  cover: {
    width: 82,
    height: 112,
  },
  coverPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  details: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  headingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flexShrink: 1,
    minWidth: 88,
  },
  status: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
});
