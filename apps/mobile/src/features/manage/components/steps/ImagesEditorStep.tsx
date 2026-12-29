import { Ionicons } from '@expo/vector-icons';
import { memo, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ActionButton } from '../../../../components/ActionButton';
import { EditorScrollContext } from '../../../../components/manage/InvitationEditorWorkspace';
import { Disclosure } from '../../../../components/Disclosure';
import { AppText } from '../../../../components/AppText';
import { SectionCard } from '../../../../components/SectionCard';
import { APP_CONTROL_MIN_HEIGHT, APP_SPACING } from '../../../../constants/uiTokens';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { getInvitationThemeLabel } from '../../../../lib/invitationThemes';
import { isWeddingIntroDesign, resolveWeddingOpening, WEDDING_INTRO_DESIGNS } from '../../../../lib/weddingIntro';
import { resolvePhotoCrop, type PhotoCrop, type PhotoDesign, type PhotoSettings, type WeddingPhotoLayout } from '../../../../lib/weddingPhoto';
import { getWeddingSchedulePreview } from '../../editorWeddingDateTime';
import type { ImageUploadFailure, ImageUploadProgressState } from '../../hooks/useImageUpload';
import {
  isTemporaryImagePreviewUrl, type EditableImageAssetKind, type ManageFormState, type ManageGalleryPreviewItem,
} from '../../shared';
import { manageStyles } from '../../manageStyles';
import { fitPhotoWidth, getPhotoGuides, resolvePhotoGuide, type PhotoGuide } from '../../photoGuides';
import { InvitationThemeActionList } from '../InvitationThemeActionList';
import { GalleryOrderDialog } from './GalleryOrderDialog';
import { PhotoAdjustDialog } from './PhotoAdjustDialog';
import { PhotoFrame, PreviewImage, type CoverTextPosition } from './PhotoFrame';

type ImagesEditorStepProps = {
  openSharing?: boolean;
  coverPreviewUrl: string;
  sharePreviewUrl: string;
  kakaoCardPreviewUrl: string;
  galleryPreviewItems: ManageGalleryPreviewItem[];
  maxGalleryImageCount: number;
  uploadingImageKind: EditableImageAssetKind | null;
  uploadProgress: ImageUploadProgressState | null;
  onUploadImage: (assetKind: EditableImageAssetKind) => void | Promise<void>;
  onRemoveSingleImage: (assetKind: 'cover' | 'share-preview' | 'kakao-card') => void;
  onMoveGalleryImage: (index: number, direction: 'up' | 'down') => void;
  onRemoveGalleryImage: (index: number) => void;
  form?: ManageFormState;
  design?: PhotoDesign;
  availableDesigns?: readonly PhotoDesign[];
  onChangeDesign?: (design: PhotoDesign) => void;
  onChangeLayout?: (layout: WeddingPhotoLayout) => void;
  coverFallback?: PhotoCrop;
  coverTextPosition?: CoverTextPosition;
  failedUploads?: readonly ImageUploadFailure[];
  onRetryUpload?: (kind: EditableImageAssetKind) => Promise<void>;
  onDismissUpload?: (kind: EditableImageAssetKind) => void;
  onReorderGallery?: (from: number, to: number) => void;
};

type OpenPhoto = (index: number | null, mode: 'view' | 'adjust') => void;
type GalleryPreviewCardProps = Pick<ImagesEditorStepProps, 'onMoveGalleryImage' | 'onRemoveGalleryImage'> & {
  image: ManageGalleryPreviewItem;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  disabled: boolean;
  design?: PhotoDesign;
  guide?: PhotoGuide;
  settings?: PhotoSettings | null;
  onOpen?: OpenPhoto;
};

type SingleImageCardProps = Pick<ImagesEditorStepProps, 'uploadingImageKind' | 'onUploadImage' | 'onRemoveSingleImage'> & {
  title: string;
  description: string;
  previewUrl: string;
  assetKind: 'cover' | 'share-preview' | 'kakao-card';
  header?: ReactNode;
  preview?: ReactNode;
  status: ReactNode;
  pending: boolean;
};

function PhotoPress({ label, disabled, onOpen, children }: {
  label: string; disabled: boolean; onOpen: (mode: 'view' | 'adjust') => void; children: ReactNode;
}) {
  // Native Pressable cancels the pending long press on drag or scroll takeover.
  return (
    <Pressable style={styles.photoPress} accessibilityRole="button" accessibilityLabel={`${label} 크게 보기`}
      accessibilityHint="길게 누르면 사진의 비율과 구도를 조절합니다."
      disabled={disabled} delayLongPress={500} onLongPress={() => onOpen('adjust')}
      onPress={() => onOpen('view')}>
      {children}
    </Pressable>
  );
}

function CoverNote({ form, design, textPosition, customRatio }: {
  form: ManageFormState; design: PhotoDesign; textPosition?: CoverTextPosition; customRatio: boolean;
}) {
  const position = customRatio ? 'below' : !textPosition || textPosition === 'theme'
    ? design === 'magazine' ? 'bottom' : 'below' : textPosition;
  const opening = form.weddingIntro?.enabled
    ? resolveWeddingOpening(design, form.weddingIntro.byDesign[design]) : null;
  const usesPhoto = opening && ['magazine', 'garden', 'envelope'].includes(opening.kind);
  const schedule = getWeddingSchedulePreview(form)?.label || form.legacyWeddingDateTimeLabel;
  return (
    <View style={styles.caption}>
      {position === 'below' && (
        <AppText variant="cardTitle" style={styles.center}>
          {form.groom.name.trim() || '신랑'} · {form.bride.name.trim() || '신부'}
        </AppText>
      )}
      {(position === 'below' || design !== 'magazine') && !!schedule && (
        <AppText variant="muted" style={styles.center}>{schedule}</AppText>
      )}
      {position !== 'below' && (
        <AppText variant="muted">사진 {position === 'top' ? '위' : '아래'}에 글자가 겹쳐요. 얼굴이 가려지지 않는지 확인하세요.</AppText>
      )}
      {!customRatio && design === 'postcard' && <AppText variant="muted">오른쪽 위와 왼쪽 아래에 소인이 찍혀요.</AppText>}
      {usesPhoto && (
        <AppText variant="muted">
          첫 화면의 ‘{opening.label}’에도 이 사진을 써요. 보이는 영역은 편집본 미리보기에서 확인하세요.
        </AppText>
      )}
    </View>
  );
}

function getUploadProgressLabel(assetKind: EditableImageAssetKind) {
  switch (assetKind) {
    case 'cover':
      return '대표 이미지 업로드 중';
    case 'share-preview':
      return '공유 미리보기 이미지 업로드 중';
    case 'kakao-card':
      return '카카오 카드 이미지 업로드 중';
    case 'gallery':
    default:
      return '갤러리 이미지 업로드 중';
  }
}

function SingleImageCard({
  title,
  description,
  previewUrl,
  assetKind,
  uploadingImageKind,
  onUploadImage,
  onRemoveSingleImage,
  header, preview, pending, status,
}: SingleImageCardProps) {
  const { palette } = useVisualPreferences();

  const [more, setMore] = useState(false);
  const disabled = !!uploadingImageKind || pending;
  const upload = (
    <ActionButton
      variant={!previewUrl && assetKind === 'cover' ? 'primary' : 'secondary'}
      accessibilityLabel={previewUrl ? title + ' 교체' : assetKind === 'cover' ? '대표 사진 등록' : title + ' 등록'}
      onPress={() => void onUploadImage(assetKind)}
      loading={uploadingImageKind === assetKind}
      disabled={disabled}
      fullWidth
    >
      {previewUrl ? '사진 교체' : assetKind === 'cover' ? '대표 사진 등록' : '사진 등록'}
    </ActionButton>
  );
  if (!previewUrl && assetKind === 'cover') {
    return <View style={styles.caption}>{status}{upload}</View>;
  }
  return (
    <SectionCard compact title={title} description={description}>
      {header}
      {previewUrl ? preview ?? (
        <View
          style={[
            manageStyles.previewFrame,
            assetKind === 'cover' ? manageStyles.coverPreviewFrame : manageStyles.sharePreviewFrame,
            {
              backgroundColor: palette.surface,
              borderColor: palette.cardBorder,
            },
          ]}
        >
          <PreviewImage
            uri={previewUrl}
            alt={`${title} 미리보기`}
            style={manageStyles.coverPreviewImage}
            fit="contain"
          />
        </View>
      ) : null}
      {status}
      {upload}
      {!!previewUrl && (
        <Disclosure title={title + ' 추가 메뉴'} expanded={more} onExpandedChange={setMore}>
          <ActionButton variant="danger" fullWidth disabled={disabled}
            accessibilityLabel={title + ' 제거'}
            onPress={() => { setMore(false); onRemoveSingleImage(assetKind); }}>
            이미지 제거
          </ActionButton>
        </Disclosure>
      )}
    </SectionCard>
  );
}

const GalleryPreviewCard = memo(function GalleryPreviewCard({
  image,
  index,
  isFirst,
  isLast,
  disabled, design, guide, settings, onOpen,
  onMoveGalleryImage,
  onRemoveGalleryImage,
}: GalleryPreviewCardProps) {
  const { palette } = useVisualPreferences();
  const crop = design && resolvePhotoCrop(settings, design);
  const previewGuide = guide && crop && resolvePhotoGuide(guide, crop);

  return (
    <View style={[manageStyles.galleryCard, {
      backgroundColor: palette.surface,
      borderColor: palette.cardBorder,
    }]}>
      {onOpen && design && previewGuide && crop ? (
        <View style={styles.thumb}>
          <PhotoPress label={`갤러리 사진 ${index + 1}`} disabled={disabled} onOpen={mode => onOpen(index, mode)}>
            <PhotoFrame thumbnail uri={image.previewUrl} alt={`사진 ${index + 1}`} design={design}
              guide={previewGuide} crop={crop} />
          </PhotoPress>
        </View>
      ) : <View style={[
        manageStyles.previewFrame,
        manageStyles.galleryPreviewFrame,
        { backgroundColor: palette.surfaceMuted, borderColor: palette.cardBorder },
      ]}>
        <PreviewImage
          uri={image.previewUrl}
          alt={`갤러리 이미지 ${index + 1}번 미리보기`}
          style={manageStyles.galleryPreviewImage}
          fit="contain"
        />
      </View>}
      <View style={manageStyles.galleryCardBody}>
        <View style={manageStyles.galleryCardCopy}>
          <AppText style={manageStyles.galleryCardTitle}>사진 {index + 1}</AppText>
          {previewGuide && <AppText variant="caption" color={palette.textMuted}>{previewGuide.label}</AppText>}
          {design && !!settings?.byDesign?.[design] && (
            <AppText variant="caption" color={palette.textMuted}>이 디자인만 맞춤</AppText>
          )}
        </View>
        {!!onOpen && <ActionButton variant="secondary" disabled={disabled} onPress={() => onOpen(index, 'adjust')}
          accessibilityLabel={`갤러리 사진 ${index + 1} 맞추기`}>사진 맞추기</ActionButton>}
        <View style={manageStyles.galleryCardActions}>
          <ActionButton variant="secondary" onPress={() => onMoveGalleryImage(index, 'up')}
            disabled={isFirst || disabled} style={manageStyles.galleryAction}>앞으로</ActionButton>
          <ActionButton variant="secondary" onPress={() => onMoveGalleryImage(index, 'down')}
            disabled={isLast || disabled} style={manageStyles.galleryAction}>뒤로</ActionButton>
          <ActionButton variant="danger" onPress={() => onRemoveGalleryImage(index)}
            disabled={disabled} style={manageStyles.galleryAction}>제거</ActionButton>
        </View>
      </View>
    </View>
  );
});

export function ImagesEditorStep({
  openSharing, coverPreviewUrl, sharePreviewUrl, kakaoCardPreviewUrl, galleryPreviewItems, maxGalleryImageCount,
  uploadingImageKind, uploadProgress, onUploadImage, onRemoveSingleImage, onMoveGalleryImage,
  onRemoveGalleryImage, form, design = 'simple', availableDesigns = WEDDING_INTRO_DESIGNS,
  onChangeDesign, onChangeLayout, coverFallback, coverTextPosition, failedUploads = [],
  onRetryUpload, onDismissUpload, onReorderGallery,
}: ImagesEditorStepProps) {
  const { palette } = useVisualPreferences();
  const { width, height } = useWindowDimensions();
  const shareSection = useRef<View>(null);
  const reveal = useContext(EditorScrollContext);
  useEffect(() => {
    if (!openSharing) return;
    const frame = requestAnimationFrame(() => {
      if (shareSection.current) reveal?.(shareSection.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [openSharing, reveal]);
  const [choosingDesign, setChoosingDesign] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [editing, setEditing] = useState<{
    index: number | null; mode: 'view' | 'adjust'; original: string; uri: string;
  } | null>(null);
  const enabled = !!form && !!onChangeLayout;
  const guides = form && enabled ? getPhotoGuides(design, form, width) : undefined;
  const coverCrop = resolvePhotoCrop(form?.photoLayout?.cover, design, coverFallback);
  const coverGuide = guides && resolvePhotoGuide(guides.cover, coverCrop);
  const selectedGuide = editing && (editing.index === null ? guides?.cover : guides?.gallery[editing.index]);
  const busy = uploadingImageKind !== null;
  const openPhoto: OpenPhoto = (index, mode) => {
    if (!form || busy) return;
    const original = index === null ? form.coverImageUrl : form.galleryImages[index];
    const preview = index === null ? coverPreviewUrl : galleryPreviewItems[index].previewUrl;
    setEditing({ index, mode, original, uri: isTemporaryImagePreviewUrl(preview) ? preview : original || preview });
  };
  const selected = editing && (editing.index === null ? form?.coverImageUrl : form?.galleryImages[editing.index]);
  const apply = (settings: PhotoSettings) => {
    if (!form || !editing || editing.original !== selected) return;
    const index = editing.index;
    const layout = form.photoLayout;
    if (index === null) onChangeLayout?.({ ...layout, cover: settings });
    else onChangeLayout?.({
      ...layout,
      gallery: form.galleryImages.map((_, i) => i === index ? settings : layout?.gallery?.[i] ?? null),
    });
    setEditing(null);
  };

  function uploadStatus(kind: EditableImageAssetKind) {
    if (uploadProgress?.assetKind === kind) {
      const { completedCount, totalCount, currentIndex, failedCount = 0 } = uploadProgress;
      return (
        <View accessibilityLiveRegion="polite" style={[manageStyles.uploadProgressCard, {
          backgroundColor: palette.noticeSoft, borderColor: palette.notice,
        }]}>
          <AppText color={palette.notice} style={manageStyles.uploadProgressTitle}>
            {getUploadProgressLabel(kind)} · {currentIndex}/{totalCount}
          </AppText>
          <AppText variant="caption" color={palette.notice}>
            전송 완료 {completedCount - failedCount}장 · 실패 {failedCount}장
          </AppText>
        </View>
      );
    }
    const failure = failedUploads.find(row => row.assetKind === kind);
    if (!failure) return null;
    return (
      <View style={styles.caption}>
        <AppText accessibilityRole="alert" color={palette.danger}>{failure.message}</AppText>
        <View style={manageStyles.actionRow}>
          {onRetryUpload && <ActionButton variant="secondary" disabled={busy} style={manageStyles.imageAction}
            onPress={() => void onRetryUpload(kind)}>실패한 {failure.count}장 재시도</ActionButton>}
          {onDismissUpload && <ActionButton variant="secondary" disabled={busy} style={manageStyles.imageAction}
            onPress={() => onDismissUpload(kind)}>건너뛰기</ActionButton>}
        </View>
      </View>
    );
  }

  const shared = { uploadingImageKind, onUploadImage, onRemoveSingleImage };
  const hasFailure = (kind: EditableImageAssetKind) => failedUploads.some(row => row.assetKind === kind);
  const picker = enabled && onChangeDesign && (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`사진 디자인 변경, ${getInvitationThemeLabel(design)}`}
        accessibilityState={{ expanded: choosingDesign, disabled: busy }} disabled={busy}
        onPress={() => setChoosingDesign(!choosingDesign)}
        style={[manageStyles.dropdownButton, { backgroundColor: palette.buttonSecondary, borderColor: palette.buttonSecondary }]}>
        <View style={styles.summary}>
          <AppText variant="caption" color={palette.textMuted}>미리 볼 디자인</AppText>
          <AppText variant="cardTitle">{getInvitationThemeLabel(design)}</AppText>
        </View>
        <Ionicons name={choosingDesign ? 'chevron-up' : 'chevron-down'} color={palette.accent} size={18} />
      </Pressable>
      {choosingDesign && <InvitationThemeActionList selectOnly themes={availableDesigns}
        currentTheme={design} busy={busy} onSelect={theme => {
          if (isWeddingIntroDesign(theme)) onChangeDesign(theme);
          setChoosingDesign(false);
        }} />}
    </>
  );

  return (
    <>
      <SingleImageCard
        {...shared}
        title="대표 이미지"
        description={enabled && coverPreviewUrl
          ? '한 번 누르면 크게 보고, 0.5초간 누르면 비율과 구도를 맞출 수 있어요.'
          : '청첩장을 열었을 때 가장 먼저 보이는 사진입니다.'}
        previewUrl={coverPreviewUrl}
        assetKind="cover"
        status={uploadStatus('cover')}
        pending={hasFailure('cover')}
        header={picker}
        preview={form && coverGuide ? (
          <>
            {coverCrop.aspect && design === 'magazine' && (
              <AppText variant="cardTitle" style={styles.center}>THE WEDDING</AppText>
            )}
            <View style={[styles.cover, { maxWidth: fitPhotoWidth({ width, height: height * .35 }, coverGuide.ratio) }]}>
              <PhotoPress label="대표 사진" onOpen={mode => openPhoto(null, mode)} disabled={busy}>
                <PhotoFrame uri={coverPreviewUrl} alt="대표 사진" design={design} guide={coverGuide}
                  crop={coverCrop}
                  cover={{ form, textPosition: coverTextPosition }} />
              </PhotoPress>
            </View>
            <AppText variant="caption" color={palette.textMuted} style={styles.center}>{coverGuide.label}</AppText>
            <CoverNote form={form} design={design} textPosition={coverTextPosition} customRatio={!!coverCrop.aspect} />
            <ActionButton disabled={busy} fullWidth onPress={() => openPhoto(null, 'adjust')}>사진 맞추기</ActionButton>
          </>
        ) : undefined}
      />

      <SectionCard
        compact
        headerAction={enabled && onReorderGallery && galleryPreviewItems.length > 1 ? (
          <ActionButton variant="secondary" disabled={busy} onPress={() => setReordering(true)}>순서 바꾸기</ActionButton>
        ) : null}
        title={`갤러리 사진 (${galleryPreviewItems.length}/${maxGalleryImageCount})`}
      >
        {!coverPreviewUrl && galleryPreviewItems.length > 0 ? picker : null}
        {enabled && galleryPreviewItems.length > 0 ? (
          <AppText variant="caption" color={palette.textMuted}>
            {getInvitationThemeLabel(design)} · 사진을 0.5초간 눌러 한 장씩 비율과 구도를 맞출 수 있어요.
          </AppText>
        ) : null}
        {uploadStatus('gallery')}
        <View style={manageStyles.actionRow}>
          <ActionButton
            variant="secondary" onPress={() => void onUploadImage('gallery')}
            loading={uploadingImageKind === 'gallery'}
            disabled={busy || hasFailure('gallery') || galleryPreviewItems.length >= maxGalleryImageCount}
            style={manageStyles.imageAction}
          >
            갤러리 사진 추가
          </ActionButton>
        </View>
        {galleryPreviewItems.length ? (
          <View style={manageStyles.galleryList}>
            {enabled && design !== 'simple' && (
              <AppText variant="muted">
                {design === 'postcard' ? '표지와 중복된 사진을 제외하고 최대 4장이 먼저 보여요.'
                  : `앞에서부터 최대 ${design === 'magazine' ? 3 : design === 'swiss' ? 6 : 4}장이 먼저 보여요.`}
                {' '}기본 비율은 사진 순서에 따라 달라질 수 있어요.
              </AppText>
            )}
            {galleryPreviewItems.map((image, index) => (
              <GalleryPreviewCard key={image.id} image={image} index={index}
                isFirst={index === 0} isLast={index === galleryPreviewItems.length - 1}
                disabled={busy} design={enabled ? design : undefined}
                guide={guides?.gallery[index]}
                settings={form?.photoLayout?.gallery?.[index]} onOpen={enabled ? openPhoto : undefined}
                onMoveGalleryImage={onMoveGalleryImage} onRemoveGalleryImage={onRemoveGalleryImage}
              />
            ))}
          </View>
        ) : null}
      </SectionCard>
      <View ref={shareSection} collapsable={false}>
        <Disclosure
          title="공유용 이미지 (선택)"
          description={'링크 ' + (sharePreviewUrl ? '등록됨' : '미등록') + ' · 카카오톡 ' + (kakaoCardPreviewUrl ? '등록됨' : '미등록')}
          defaultExpanded={openSharing || hasFailure('share-preview') || hasFailure('kakao-card')
            || uploadingImageKind === 'share-preview' || uploadingImageKind === 'kakao-card'}
          expandWhenPopulated
        >
          <SingleImageCard {...shared}
            title="링크 미리보기 사진"
            description="메신저로 청첩장 링크를 보낼 때 미리 보이는 사진입니다."
            previewUrl={sharePreviewUrl} assetKind="share-preview"
            status={uploadStatus('share-preview')} pending={hasFailure('share-preview')}
          />
          <SingleImageCard {...shared}
            title="카카오톡 공유 카드 사진"
            description="카카오톡 카드형 공유에 사용할 사진입니다."
            previewUrl={kakaoCardPreviewUrl} assetKind="kakao-card"
            status={uploadStatus('kakao-card')} pending={hasFailure('kakao-card')}
          />
        </Disclosure>
      </View>
      {enabled && reordering && onReorderGallery && (
        <GalleryOrderDialog items={galleryPreviewItems} onReorder={onReorderGallery} onClose={() => setReordering(false)} />
      )}
      {form && editing && selectedGuide && selected === editing.original && (
        <PhotoAdjustDialog form={form} design={design} guide={selectedGuide} index={editing.index} initialMode={editing.mode}
          uri={editing.uri} coverTextPosition={coverTextPosition} coverFallback={coverFallback}
          onApply={apply} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  summary: { flex: 1, gap: 2 },
  caption: { gap: APP_SPACING.xs },
  center: { textAlign: 'center' },
  photoPress: { minHeight: APP_CONTROL_MIN_HEIGHT, justifyContent: 'center' },
  cover: { alignSelf: 'center', width: '100%' },
  thumb: { width: 104 },
});
