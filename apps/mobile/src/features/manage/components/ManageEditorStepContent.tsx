import type { ComponentProps } from 'react';
import type { ReviewStep, ReviewTarget } from '../editorReadiness';
import type { EditorRowError } from './DelimitedRowsEditor';
import type { InvitationIntroChoice, InvitationIntroPresetId } from '../../../lib/invitationIntroCatalog';
import type { MobileMusicCategory } from '../../../types/mobileInvitation';
import type { EventTypeKey } from '../../../../../../src/lib/eventTypes';
import type { ImageUploadProgressState } from '../hooks/useImageUpload';
import type {
  EditableImageAssetKind,
  EditorStepKey,
  ManageFormState,
  ManageGalleryPreviewItem,
  ManageParentState,
  ManageFieldUpdater,
  MusicDropdownPanel,
} from '../shared';
import { BasicEditorStep } from './steps/BasicEditorStep';
import { GreetingEditorStep } from './steps/GreetingEditorStep';
import { ImagesEditorStep } from './steps/ImagesEditorStep';
import { LocationEditorStep, type AddressSelectionProps } from './steps/LocationEditorStep';
import { MusicEditorStep } from './steps/MusicEditorStep';
import { ScheduleEditorStep } from './steps/ScheduleEditorStep';
import { SettingsEditorStep } from './steps/SettingsEditorStep';
import { WeddingIntroEditor, type WeddingIntroEditorProps } from './steps/WeddingIntroEditor';

type ManageEditorStepContentProps = AddressSelectionProps & {
  stepKey: EditorStepKey;
  rowError?: EditorRowError;
  photoEditor?: Pick<ComponentProps<typeof ImagesEditorStep>,
    'design' | 'availableDesigns' | 'onChangeDesign' | 'onChangeLayout' | 'coverFallback' | 'coverTextPosition'
    | 'failedUploads' | 'onRetryUpload' | 'onDismissUpload' | 'onReorderGallery'>;
  previewOpen?: boolean;
  onReviewStep?: ReviewStep;
  reviewTarget?: ReviewTarget;
  focusContact?: boolean;
  onPreviewDraft?: () => void;
  form: ManageFormState;
  eventType: EventTypeKey;
  weddingIntroEditor: Omit<WeddingIntroEditorProps, 'draft' | 'introAssetBaseUrl'>;
  savedPublished?: boolean;
  savedIntroPresetId: InvitationIntroChoice | null;
  hasUnknownSavedIntroPreset: boolean;
  introAssetBaseUrl: string;
  mapPreviewUrl: string;
  mapLatitude: number | null;
  mapLongitude: number | null;
  galleryPreviewItems: ManageGalleryPreviewItem[];
  maxGalleryImageCount: number;
  supportsMusicFeature: boolean;
  musicLibraryLoading: boolean;
  musicCategories: MobileMusicCategory[];
  openMusicDropdown: MusicDropdownPanel;
  selectedMusicCategoryLabel: string;
  selectedMusicTrackLabel: string;
  availableMusicTracks: MobileMusicCategory['tracks'];
  uploadingImageKind: EditableImageAssetKind | null;
  uploadProgress: ImageUploadProgressState | null;
  isSearchingAddress: boolean;
  onUpdateField: ManageFieldUpdater;
  onSetMapProviders: (providers: ManageFormState['mapProviders']) => void;
  onUpdatePersonField: (
    role: 'groom' | 'bride',
    field: 'name' | 'order' | 'phone',
    value: string
  ) => void;
  onUpdateParentField: (
    role: 'groom' | 'bride',
    parent: 'father' | 'mother',
    field: keyof ManageParentState,
    value: string
  ) => void;
  onUploadImage: (assetKind: EditableImageAssetKind) => void | Promise<void>;
  onRemoveSingleImage: (
    assetKind: Exclude<EditableImageAssetKind, 'gallery'>
  ) => void;
  onMoveGalleryImage: (index: number, direction: 'up' | 'down') => void;
  onRemoveGalleryImage: (index: number) => void;
  onSearchAddress: () => void | Promise<void>;
  onOpenMapUrl: () => void | Promise<void>;
  onSetMusicEnabled: (enabled: boolean) => void;
  onSetPublished: (published: boolean) => void;
  onSetIntroPresetId: (choice: InvitationIntroChoice) => void;
  onPreviewIntroPreset: (id: InvitationIntroPresetId) => void;
  onToggleMusicDropdown: (panel: MusicDropdownPanel) => void;
  onSelectMusicCategory: (categoryId: string) => void;
  onSelectMusicTrack: (trackId: string) => void;
};

export function ManageEditorStepContent({
  stepKey,
  rowError,
  photoEditor,
  previewOpen,
  onReviewStep,
  reviewTarget,
  focusContact,
  onPreviewDraft,
  form,
  eventType,
  weddingIntroEditor,
  savedPublished,
  savedIntroPresetId,
  hasUnknownSavedIntroPreset,
  introAssetBaseUrl,
  mapPreviewUrl,
  mapLatitude,
  mapLongitude,
  galleryPreviewItems,
  maxGalleryImageCount,
  supportsMusicFeature,
  musicLibraryLoading,
  musicCategories,
  openMusicDropdown,
  selectedMusicCategoryLabel,
  selectedMusicTrackLabel,
  availableMusicTracks,
  uploadingImageKind,
  uploadProgress,
  isSearchingAddress,
  addressChoices, onChooseAddress, onCancelAddress,
  onUpdateField,
  onSetMapProviders,
  onUpdatePersonField,
  onUpdateParentField,
  onUploadImage,
  onRemoveSingleImage,
  onMoveGalleryImage,
  onRemoveGalleryImage,
  onSearchAddress,
  onOpenMapUrl,
  onSetMusicEnabled,
  onSetPublished,
  onSetIntroPresetId,
  onPreviewIntroPreset,
  onToggleMusicDropdown,
  onSelectMusicCategory,
  onSelectMusicTrack,
}: ManageEditorStepContentProps) {
  switch (stepKey) {
    case 'basic':
      return (
        <BasicEditorStep
          reviewTarget={reviewTarget} focusContact={focusContact}
          form={form}
          onUpdateField={onUpdateField}
          onUpdatePersonField={onUpdatePersonField}
          onUpdateParentField={onUpdateParentField}
        />
      );
    case 'schedule':
      return <ScheduleEditorStep reviewTarget={reviewTarget} form={form} onUpdateField={onUpdateField} />;
    case 'location':
      return (
        <LocationEditorStep
          rowError={rowError}
          reviewTarget={reviewTarget} focusContact={focusContact}
          onPreviewDraft={onPreviewDraft}
          form={form}
          mapPreviewUrl={mapPreviewUrl}
          mapLatitude={mapLatitude}
          mapLongitude={mapLongitude}
          onUpdateField={onUpdateField}
          onSetMapProviders={onSetMapProviders}
          onSearchAddress={onSearchAddress}
          onOpenMapUrl={onOpenMapUrl}
          addressChoices={addressChoices} onChooseAddress={onChooseAddress} onCancelAddress={onCancelAddress}
          isSearchingAddress={isSearchingAddress}
        />
      );
    case 'greeting':
      return <GreetingEditorStep rowError={rowError} form={form} onUpdateField={onUpdateField} />;
    case 'images':
      return (
        <ImagesEditorStep
          {...photoEditor}
          openSharing={reviewTarget === 'share'}
          form={eventType === 'wedding' ? form : undefined}
          coverPreviewUrl={form.coverImageThumbnailUrl.trim() || form.coverImageUrl.trim()}
          sharePreviewUrl={
            form.sharePreviewImageThumbnailUrl.trim() || form.sharePreviewImageUrl.trim()
          }
          kakaoCardPreviewUrl={
            form.kakaoCardImageThumbnailUrl.trim() || form.kakaoCardImageUrl.trim()
          }
          galleryPreviewItems={galleryPreviewItems}
          maxGalleryImageCount={maxGalleryImageCount}
          uploadingImageKind={uploadingImageKind}
          uploadProgress={uploadProgress}
          onUploadImage={onUploadImage}
          onRemoveSingleImage={onRemoveSingleImage}
          onMoveGalleryImage={onMoveGalleryImage}
          onRemoveGalleryImage={onRemoveGalleryImage}
        />
      );
    case 'music':
      return (
        <>
          {eventType === 'wedding' && weddingIntroEditor ? (
            <WeddingIntroEditor {...weddingIntroEditor} draft={form.weddingIntro} introAssetBaseUrl={introAssetBaseUrl} />
          ) : null}
          <MusicEditorStep
            previewOpen={previewOpen}
            form={form}
            supportsMusicFeature={supportsMusicFeature}
            musicLibraryLoading={musicLibraryLoading}
            musicCategories={musicCategories}
            openMusicDropdown={openMusicDropdown}
            selectedMusicCategoryLabel={selectedMusicCategoryLabel}
            selectedMusicTrackLabel={selectedMusicTrackLabel}
            availableMusicTracks={availableMusicTracks}
            onUpdateField={onUpdateField}
            onSetMusicEnabled={onSetMusicEnabled}
            onToggleMusicDropdown={onToggleMusicDropdown}
            onSelectMusicCategory={onSelectMusicCategory}
            onSelectMusicTrack={onSelectMusicTrack}
          />
        </>
      );
    case 'settings':
    default:
      return (
        <SettingsEditorStep
          form={form}
          eventType={eventType}
          onReviewStep={onReviewStep}
          savedPublished={savedPublished}
          savedIntroPresetId={savedIntroPresetId}
          hasUnknownSavedIntroPreset={hasUnknownSavedIntroPreset}
          introAssetBaseUrl={introAssetBaseUrl}
          onUpdateField={onUpdateField}
          onSetPublished={onSetPublished}
          onSetIntroPresetId={onSetIntroPresetId}
          onPreviewIntroPreset={onPreviewIntroPreset}
        />
      );
  }
}
