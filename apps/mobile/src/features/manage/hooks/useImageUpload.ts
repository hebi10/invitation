import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';

import {
  deleteMobileInvitationImages,
  uploadMobileInvitationImage,
  type MobileBase64ImageUploadInput,
  type MobileImageUploadResponse,
} from '../../../lib/api';
import { createRandomSuffix } from '../../../lib/id';
import { selectNativeUploadPreviewReference } from '../../../lib/nativeEditorMedia';
import { CENTER_CROP } from '../../../lib/weddingPhoto';
import type {
  MobileInvitationDashboard,
  MobileSessionSummary,
} from '../../../types/mobileInvitation';
import {
  buildUploadFileName,
  moveArrayItem,
  type EditableImageAssetKind,
  type ManageFormState,
  type ManageGalleryPreviewItem,
} from '../shared';

export type ImageUploadProgressState = {
  assetKind: EditableImageAssetKind;
  totalCount: number;
  completedCount: number;
  currentIndex: number;
  failedCount?: number;
};

type PendingPhoto = {
  asset: ImagePicker.ImagePickerAsset;
  position: number;
  beforeUrl?: string;
};

export type ImageUploadFailure = {
  assetKind: EditableImageAssetKind;
  count: number;
  message: string;
};

type TrackedUploadedImage = {
  assetKind: EditableImageAssetKind;
  url: string;
  path: string;
  originalPath: string;
  thumbnailPath: string;
  uploadSessionId: string;
};

type UploadableImageAsset = Pick<
  ImagePicker.ImagePickerAsset,
  'uri' | 'width' | 'height' | 'mimeType' | 'fileSize'
>;

type ImageManipulatorModule = {
  SaveFormat?: {
    JPEG?: string;
    PNG?: string;
    WEBP?: string;
  };
  manipulateAsync?: (
    uri: string,
    actions: Array<{ resize: { width?: number; height?: number } }>,
    saveOptions: {
      compress?: number;
      format?: string;
    }
  ) => Promise<{
    uri: string;
    width: number;
    height: number;
  }>;
};

type UseImageUploadOptions = {
  apiBaseUrl: string;
  dashboard: MobileInvitationDashboard | null;
  session: MobileSessionSummary | null;
  editorOpen?: boolean;
  galleryPreviewItems: ManageGalleryPreviewItem[];
  setForm: Dispatch<SetStateAction<ManageFormState>>;
  setNotice: (message: string) => void;
};

function createUploadSessionId() {
  return `mobile-upload-${Date.now()}-${createRandomSuffix(8)}`;
}

const BYTES_PER_MB = 1024 * 1024;
const CLIENT_MAX_IMAGE_FILE_SIZE_BYTES = 8 * BYTES_PER_MB;
const CLIENT_BASE64_FALLBACK_MAX_BYTES = 2 * BYTES_PER_MB;
const CLIENT_MAX_IMAGE_DIMENSION = 6000;
const CLIENT_MAX_IMAGE_PIXELS = 16_000_000;
const CLIENT_TARGET_IMAGE_LONG_EDGE = 2400;
const CLIENT_IMAGE_PICKER_QUALITY = 0.82;
const CLIENT_IMAGE_MANIPULATOR_QUALITY = 0.82;
// The API accepts 40 paths and validates all three variants of each photo together.
const CLEANUP_IMAGES_PER_REQUEST = Math.floor(40 / 3);

function dedupePaths(paths: string[]) {
  return Array.from(
    new Set(paths.map((path) => path.trim()).filter(Boolean))
  );
}

function hasMediaLibraryAccess(permission: ImagePicker.MediaLibraryPermissionResponse) {
  return permission.granted || permission.accessPrivileges === 'limited';
}

function formatMegabytes(bytes: number) {
  return `${(bytes / BYTES_PER_MB).toFixed(bytes >= 10 * BYTES_PER_MB ? 0 : 1)}MB`;
}

function loadImageManipulator(): ImageManipulatorModule | null {
  try {
    const dynamicRequire = Function('return require')() as (id: string) => unknown;
    const imageManipulatorModule = dynamicRequire('expo-image-manipulator') as
      | ImageManipulatorModule
      | { default?: ImageManipulatorModule };

    if (
      imageManipulatorModule &&
      typeof imageManipulatorModule === 'object' &&
      'default' in imageManipulatorModule &&
      imageManipulatorModule.default
    ) {
      return imageManipulatorModule.default;
    }

    return imageManipulatorModule as ImageManipulatorModule;
  } catch {
    return null;
  }
}

async function getAssetFileSize(asset: UploadableImageAsset) {
  if (typeof asset.fileSize === 'number' && asset.fileSize > 0) {
    return asset.fileSize;
  }

  const fileInfo = await FileSystem.getInfoAsync(asset.uri).catch(() => null);
  if (fileInfo?.exists && !fileInfo.isDirectory && typeof fileInfo.size === 'number') {
    return fileInfo.size;
  }

  return null;
}

function getImagePixelCount(asset: UploadableImageAsset) {
  return Math.max(0, asset.width) * Math.max(0, asset.height);
}

function getImageLongEdge(asset: UploadableImageAsset) {
  return Math.max(asset.width, asset.height);
}

function isOverServerImageLimit(asset: UploadableImageAsset, fileSize: number | null) {
  return (
    (fileSize !== null && fileSize > CLIENT_MAX_IMAGE_FILE_SIZE_BYTES) ||
    asset.width > CLIENT_MAX_IMAGE_DIMENSION ||
    asset.height > CLIENT_MAX_IMAGE_DIMENSION ||
    getImagePixelCount(asset) > CLIENT_MAX_IMAGE_PIXELS
  );
}

function buildResizeAction(asset: UploadableImageAsset) {
  const longEdge = getImageLongEdge(asset);
  if (longEdge <= CLIENT_TARGET_IMAGE_LONG_EDGE) {
    return null;
  }

  return asset.width >= asset.height
    ? { resize: { width: CLIENT_TARGET_IMAGE_LONG_EDGE } }
    : { resize: { height: CLIENT_TARGET_IMAGE_LONG_EDGE } };
}

function getManipulatorSaveOptions(
  imageManipulator: ImageManipulatorModule
) {
  if (imageManipulator.SaveFormat?.WEBP) {
    return {
      format: imageManipulator.SaveFormat.WEBP,
      mimeType: 'image/webp',
    };
  }

  return {
    format: imageManipulator.SaveFormat?.JPEG ?? 'jpeg',
    mimeType: 'image/jpeg',
  };
}

async function optimizeAssetForUpload(
  asset: ImagePicker.ImagePickerAsset,
  mimeType: string
): Promise<UploadableImageAsset> {
  const initialFileSize = await getAssetFileSize(asset);
  const resizeAction = buildResizeAction(asset);
  const needsOptimization =
    Boolean(resizeAction) ||
    isOverServerImageLimit(asset, initialFileSize) ||
    mimeType !== 'image/webp';

  if (!needsOptimization) {
    return {
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType,
      fileSize: initialFileSize ?? asset.fileSize,
    };
  }

  const imageManipulator = loadImageManipulator();
  if (!imageManipulator?.manipulateAsync) {
    if (isOverServerImageLimit(asset, initialFileSize)) {
      throw new Error(
        `이미지가 너무 큽니다. ${formatMegabytes(CLIENT_MAX_IMAGE_FILE_SIZE_BYTES)} 이하, 긴 변 ${CLIENT_MAX_IMAGE_DIMENSION}px 이하의 이미지로 다시 선택해 주세요.`
      );
    }

    return {
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType,
      fileSize: initialFileSize ?? asset.fileSize,
    };
  }

  const saveOptions = getManipulatorSaveOptions(imageManipulator);
  const manipulated = await imageManipulator.manipulateAsync(
    asset.uri,
    resizeAction ? [resizeAction] : [],
    {
      compress: CLIENT_IMAGE_MANIPULATOR_QUALITY,
      format: saveOptions.format,
    }
  );
  const optimizedAsset = {
    uri: manipulated.uri,
    width: manipulated.width,
    height: manipulated.height,
    mimeType: saveOptions.mimeType,
    fileSize: undefined,
  } satisfies UploadableImageAsset;
  const optimizedFileSize = await getAssetFileSize(optimizedAsset);

  if (isOverServerImageLimit(optimizedAsset, optimizedFileSize)) {
    throw new Error(
      `이미지를 줄였지만 아직 업로드 제한을 초과합니다. ${formatMegabytes(CLIENT_MAX_IMAGE_FILE_SIZE_BYTES)} 이하, 긴 변 ${CLIENT_MAX_IMAGE_DIMENSION}px 이하의 이미지로 다시 선택해 주세요.`
    );
  }

  return {
    ...optimizedAsset,
    fileSize: optimizedFileSize ?? undefined,
  };
}

function toMediaLibraryPermissionMessage(
  permission: ImagePicker.MediaLibraryPermissionResponse
) {
  if (hasMediaLibraryAccess(permission)) {
    return '';
  }

  if (!permission.canAskAgain) {
    return '사진 보관함 권한이 꺼져 있습니다. 기기 설정에서 사진 접근을 허용한 뒤 다시 시도해 주세요.';
  }

  return '이미지 선택을 위해 사진 보관함 접근 권한을 허용해 주세요.';
}

function createFormDataUploadPayload(
  asset: UploadableImageAsset,
  assetKind: EditableImageAssetKind,
  mimeType: string,
  fileName: string,
  uploadSessionId: string
) {
  const normalizedUri = asset.uri.trim();
  if (!normalizedUri) {
    return null;
  }

  const formData = new FormData();
  formData.append('assetKind', assetKind);
  formData.append('uploadSessionId', uploadSessionId);
  formData.append(
    'file',
    {
      uri: normalizedUri,
      name: fileName,
      type: mimeType,
    } as unknown as Blob
  );
  return formData;
}

async function createBase64UploadPayload(
  asset: UploadableImageAsset,
  assetKind: EditableImageAssetKind,
  mimeType: string,
  fileName: string,
  uploadSessionId: string
): Promise<MobileBase64ImageUploadInput | null> {
  const normalizedUri = asset.uri.trim();
  if (!normalizedUri) {
    return null;
  }

  const base64 = await FileSystem.readAsStringAsync(normalizedUri, {
    encoding: FileSystem.EncodingType.Base64,
  }).catch(() => '');

  if (!base64.trim()) {
    return null;
  }

  return {
    assetKind,
    fileName,
    mimeType,
    base64,
    uploadSessionId,
  };
}

function isRetryableMultipartUploadError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    error.message.includes('Network request failed') ||
    error.message.includes('이미지 업로드 요청을 보내지 못했습니다.') ||
    error.message.includes('이미지 업로드 요청이 시간 초과되었습니다.') ||
    error.message.includes('이미지 업로드 요청을 시작하지 못했습니다.')
  );
}

function buildTrackedUploadedImage(
  uploaded: MobileImageUploadResponse,
  assetKind: EditableImageAssetKind,
  uploadSessionId: string
): TrackedUploadedImage {
  return {
    assetKind,
    url: uploaded.url,
    path: uploaded.path,
    originalPath: uploaded.originalPath?.trim() || uploaded.path,
    thumbnailPath: uploaded.thumbnailPath,
    uploadSessionId,
  };
}

async function openImageLibraryWithPermissionRecovery(
  options: ImagePicker.ImagePickerOptions
) {
  try {
    return await ImagePicker.launchImageLibraryAsync(options);
  } catch (error) {
    const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (hasMediaLibraryAccess(currentPermission)) {
      throw error;
    }

    if (!currentPermission.canAskAgain) {
      throw new Error(toMediaLibraryPermissionMessage(currentPermission));
    }

    const requestedPermission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!hasMediaLibraryAccess(requestedPermission)) {
      throw new Error(toMediaLibraryPermissionMessage(requestedPermission));
    }

    return ImagePicker.launchImageLibraryAsync(options);
  }
}

function toUploadErrorMessage(error: unknown) {
  if (error instanceof Error) {
    if (error.message.includes('Network request failed')) {
      return '이미지 파일을 앱에서 서버로 전송하지 못했습니다. 다시 선택해 시도해 주세요.';
    }

    return error.message;
  }

  return '이미지 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.';
}

function clearCoverCrop(current: ManageFormState, replacement = false) {
  if (!current.photoLayout && current.weddingIntro === undefined) return {};
  const photoLayout = { ...current.photoLayout };
  // A missing crop falls back to the old cover's focus coordinates.
  if (replacement) photoLayout.cover = { common: CENTER_CROP };
  else delete photoLayout.cover;
  return { photoLayout };
}

function alignedGallery(current: ManageFormState) {
  return current.galleryImages.map((_, index) => current.photoLayout?.gallery?.[index] ?? null);
}

export function useImageUpload({
  apiBaseUrl,
  dashboard,
  session,
  editorOpen = true,
  galleryPreviewItems,
  setForm,
  setNotice,
}: UseImageUploadOptions) {
  const [uploadingImageKind, setUploadingImageKind] =
    useState<EditableImageAssetKind | null>(null);
  const [uploadProgress, setUploadProgress] =
    useState<ImageUploadProgressState | null>(null);

  const trackedUploadsRef = useRef<TrackedUploadedImage[]>([]);
  const uploadSessionIdRef = useRef(createUploadSessionId());
  const failures = useRef(new Map<EditableImageAssetKind, PendingPhoto[]>());
  const [failedUploads, setFailedUploads] = useState<ImageUploadFailure[]>([]);
  const busy = useRef(false);
  const generation = useRef(0);

  const handleDismissUpload = useCallback((kind: EditableImageAssetKind) => {
    failures.current.delete(kind);
    setFailedUploads(rows => rows.filter(row => row.assetKind !== kind));
  }, []);

  const invalidatePending = useCallback((keepFailures = false) => {
    generation.current += 1;
    uploadSessionIdRef.current = createUploadSessionId();
    if (!keepFailures) failures.current.clear();
    busy.current = false;
  }, []);

  // A library picker or network request can return after a draft closes or the
  // account changes. Never apply its local URI, retry list or result to another draft.
  useLayoutEffect(() => {
    trackedUploadsRef.current = [];
  }, [apiBaseUrl, session?.pageSlug, session?.token]);

  useLayoutEffect(() => {
    setUploadingImageKind(null);
    setUploadProgress(null);
    setFailedUploads([]);
    return invalidatePending;
  }, [apiBaseUrl, dashboard?.page.slug, editorOpen, invalidatePending, session?.pageSlug, session?.token]);

  const readUploadSessionId = useCallback(() => {
    const currentValue = uploadSessionIdRef.current.trim();
    if (currentValue) {
      return currentValue;
    }

    const nextValue = createUploadSessionId();
    uploadSessionIdRef.current = nextValue;
    return nextValue;
  }, []);

  const finishBatch = useCallback((keepFailures: boolean) => {
    invalidatePending(keepFailures);
    setUploadingImageKind(null);
    setUploadProgress(null);
    if (!keepFailures) setFailedUploads([]);
  }, [invalidatePending]);

  const appendTrackedUploads = useCallback((entries: TrackedUploadedImage[]) => {
    if (!entries.length) {
      return;
    }

    const existingPaths = new Set(
      trackedUploadsRef.current.map((entry) => entry.path)
    );
    trackedUploadsRef.current = [
      ...trackedUploadsRef.current,
      ...entries.filter((entry) => !existingPaths.has(entry.path)),
    ];
  }, []);

  const deleteUploadedEntries = useCallback(
    async (entries: TrackedUploadedImage[]) => {
      if (!entries.length) {
        return true;
      }

      if (!session) {
        return false;
      }

      try {
        for (let offset = 0; offset < entries.length; offset += CLEANUP_IMAGES_PER_REQUEST) {
          const batch = entries.slice(offset, offset + CLEANUP_IMAGES_PER_REQUEST);
          const paths = dedupePaths(
            batch.flatMap((entry) => [entry.path, entry.originalPath, entry.thumbnailPath])
          );
          if (paths.length) {
            await deleteMobileInvitationImages(apiBaseUrl, session.pageSlug, session.token, { paths });
          }
        }
        return true;
      } catch {
        return false;
      }
    },
    [apiBaseUrl, session]
  );

  const uploadAsset = useCallback(
    async (
      asset: ImagePicker.ImagePickerAsset,
      assetKind: EditableImageAssetKind,
      uploadSessionId: string,
      isCurrent: () => boolean,
    ) => {
      const initialMimeType =
        typeof asset.mimeType === 'string' && asset.mimeType.trim().startsWith('image/')
          ? asset.mimeType.trim()
          : 'image/jpeg';
      const uploadAssetCandidate = await optimizeAssetForUpload(asset, initialMimeType);
      if (!isCurrent()) return;
      const mimeType =
        typeof uploadAssetCandidate.mimeType === 'string' &&
        uploadAssetCandidate.mimeType.trim().startsWith('image/')
          ? uploadAssetCandidate.mimeType.trim()
          : initialMimeType;
      const fileName = buildUploadFileName(assetKind, mimeType);
      const formDataPayload = createFormDataUploadPayload(
        uploadAssetCandidate,
        assetKind,
        mimeType,
        fileName,
        uploadSessionId
      );
      let multipartError: unknown = null;

      if (formDataPayload) {
        try {
          return await uploadMobileInvitationImage(
            apiBaseUrl,
            session!.pageSlug,
            session!.token,
            formDataPayload
          );
        } catch (error) {
          multipartError = error;
          if (!isCurrent()) return;
          if (!isRetryableMultipartUploadError(error)) {
            throw error;
          }
        }
      }

      const fallbackFileSize = await getAssetFileSize(uploadAssetCandidate);
      if (
        fallbackFileSize === null ||
        fallbackFileSize > CLIENT_BASE64_FALLBACK_MAX_BYTES
      ) {
        throw new Error(
          fallbackFileSize === null
            ? '이미지 전송이 실패했고 파일 크기를 확인하지 못해 보조 전송을 중단했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.'
            : `이미지 전송이 실패했고 파일이 ${formatMegabytes(fallbackFileSize)}로 커서 보조 전송을 중단했습니다. 더 작은 이미지를 선택하거나 네트워크 상태를 확인해 주세요.`
        );
      }

      const base64Payload = await createBase64UploadPayload(
        uploadAssetCandidate,
        assetKind,
        mimeType,
        fileName,
        uploadSessionId
      );

      if (!isCurrent()) return;
      if (!base64Payload) {
        if (multipartError) {
          throw multipartError;
        }

        throw new Error(
          '이미지 파일을 읽지 못했습니다. 다른 이미지를 선택해 다시 시도해 주세요.'
        );
      }

      return uploadMobileInvitationImage(
        apiBaseUrl,
        session!.pageSlug,
        session!.token,
        base64Payload
      );
    },
    [apiBaseUrl, session]
  );

  const cleanupTracked = useCallback(async (entries: TrackedUploadedImage[], keepFailures: boolean) => {
    finishBatch(keepFailures);
    trackedUploadsRef.current = entries;
    const cleaned = await deleteUploadedEntries(entries);
    if (cleaned && trackedUploadsRef.current === entries) trackedUploadsRef.current = [];
    return cleaned;
  }, [deleteUploadedEntries, finishBatch]);

  const discardTrackedUploads = useCallback(
    () => cleanupTracked(trackedUploadsRef.current, false), [cleanupTracked],
  );

  const finalizeTrackedUploads = useCallback(
    (form: ManageFormState) => {
      const retained = new Set([
        form.coverImageUrl, form.sharePreviewImageUrl, form.kakaoCardImageUrl,
        ...form.galleryImages,
      ].map(value => value.trim()));
      return cleanupTracked(trackedUploadsRef.current.filter(entry => !retained.has(entry.url)), true);
    }, [cleanupTracked],
  );

  const runUpload = useCallback(
    async (assetKind: EditableImageAssetKind, retry: boolean) => {
      if (!editorOpen || busy.current) return;
      if (!dashboard || !session || session.pageSlug !== dashboard.page.slug) {
        setNotice('청첩장을 먼저 연동해야 이미지를 업로드할 수 있습니다.');
        return;
      }
      const max = dashboard.page.features.maxGalleryImages;
      const limit = assetKind === 'gallery' ? max - galleryPreviewItems.length : 1;
      if (limit < 1) {
        setNotice(`갤러리는 최대 ${max}장까지 등록할 수 있습니다.`);
        return;
      }

      const version = generation.current;
      const isCurrent = () => generation.current === version;
      const uploadSessionId = readUploadSessionId();
      const uploadedEntries: TrackedUploadedImage[] = [];
      busy.current = true;
      try {
        let pending = failures.current.get(assetKind) ?? [];
        if (!retry) {
          const picker = await openImageLibraryWithPermissionRecovery({
            mediaTypes: 'images',
            allowsMultipleSelection: assetKind === 'gallery',
            selectionLimit: limit,
            quality: CLIENT_IMAGE_PICKER_QUALITY,
          });
          if (picker.canceled || !isCurrent()) return;
          pending = picker.assets.slice(0, limit).map((asset, index) => ({ asset, position: index + 1 }));
        }
        if (!pending.length) return;
        if (pending.length > limit) {
          setNotice(`갤러리 사진을 ${pending.length - limit}장 더 비운 다음 다시 시도해 주세요.`);
          return;
        }
        setNotice('');
        setUploadingImageKind(assetKind);
        const failed: PendingPhoto[] = [];
        const images: { url: string; previewUrl: string; beforeUrl?: string }[] = [];
        let message = '';
        // Fill each failed slot in front of the next successful photo from
        // the same selection. The URL anchor survives a reorder or another retry.
        let waiting: PendingPhoto[] = [];
        for (const [index, item] of pending.entries()) {
          setUploadProgress({
            assetKind, totalCount: pending.length, completedCount: index, currentIndex: index + 1,
            failedCount: failed.length,
          });
          try {
            const uploaded = await uploadAsset(item.asset, assetKind, uploadSessionId, isCurrent);
            if (!uploaded) break;
            uploadedEntries.push(buildTrackedUploadedImage(uploaded, assetKind, uploadSessionId));
            if (!isCurrent()) break;
            const result = { url: uploaded.url, previewUrl: uploaded.thumbnailUrl.trim() || uploaded.url };
            images.push({
              url: result.url,
              previewUrl: selectNativeUploadPreviewReference(result, item.asset.uri.trim(), dashboard.page.slug),
              beforeUrl: item.beforeUrl,
            });
            for (const photo of waiting) {
              if (photo.beforeUrl === item.beforeUrl) photo.beforeUrl = result.url;
            }
            waiting = [];
          } catch (error) {
            if (!isCurrent()) break;
            message ||= toUploadErrorMessage(error);
            const missed = { ...item };
            failed.push(missed);
            waiting.push(missed);
          }
        }

        if (!isCurrent()) {
          await deleteUploadedEntries(uploadedEntries);
          return;
        }
        appendTrackedUploads(uploadedEntries);
        if (failed.length) {
          failures.current.set(assetKind, failed);
          const numbers = failed.map(item => item.position).join(', ');
          setFailedUploads(rows => [
            ...rows.filter(row => row.assetKind !== assetKind),
            { assetKind, count: failed.length,
              message: assetKind === 'gallery' ? `선택한 사진 중 ${numbers}번 전송 실패 · ${message}` : message },
          ]);
        } else handleDismissUpload(assetKind);

        if (!images.length) return;
        setForm(current => {
          const [image] = images;
          if (assetKind === 'cover') {
            return { ...current, ...clearCoverCrop(current, true),
              coverImageUrl: image.url, coverImageThumbnailUrl: image.previewUrl };
          }
          if (assetKind === 'share-preview') {
            return { ...current,
              sharePreviewImageUrl: image.url, sharePreviewImageThumbnailUrl: image.previewUrl };
          }
          if (assetKind === 'kakao-card') {
            return { ...current,
              kakaoCardImageUrl: image.url, kakaoCardImageThumbnailUrl: image.previewUrl };
          }

          const galleryImages = [...current.galleryImages];
          const galleryImageThumbnailUrls = current.galleryImages.map(
            (_, i) => current.galleryImageThumbnailUrls[i] ?? '',
          );
          const gallery = alignedGallery(current);
          for (const photo of images) {
            if (galleryImages.length >= max) break;
            const anchor = photo.beforeUrl ? galleryImages.indexOf(photo.beforeUrl) : -1;
            const index = anchor < 0 ? galleryImages.length : anchor;
            galleryImages.splice(index, 0, photo.url);
            galleryImageThumbnailUrls.splice(index, 0, photo.previewUrl);
            gallery.splice(index, 0, null);
          }
          return {
            ...current, galleryImages, galleryImageThumbnailUrls, galleryImagesText: galleryImages.join('\n'),
            ...((current.photoLayout || current.weddingIntro !== undefined) && {
              photoLayout: { ...current.photoLayout, gallery },
            }),
          };
        });
      } catch (error) {
        if (isCurrent()) setNotice(toUploadErrorMessage(error));
      } finally {
        if (isCurrent()) {
          busy.current = false;
          setUploadingImageKind(null);
          setUploadProgress(null);
        }
      }
    },
    [
      appendTrackedUploads, dashboard, deleteUploadedEntries, editorOpen, galleryPreviewItems.length,
      handleDismissUpload, readUploadSessionId, session, setForm, setNotice, uploadAsset,
    ],
  );

  const handleUploadImage = useCallback((kind: EditableImageAssetKind) => runUpload(kind, false), [runUpload]);
  const handleRetryUpload = useCallback((kind: EditableImageAssetKind) => runUpload(kind, true), [runUpload]);

  const handleReorderGallery = useCallback(
    (index: number, targetIndex: number) => {
      setForm(current => {
        if (index === targetIndex || index < 0 || targetIndex < 0 ||
          index >= current.galleryImages.length || targetIndex >= current.galleryImages.length) return current;
        const nextGalleryImages = moveArrayItem(current.galleryImages, index, targetIndex);
        return {
          ...current,
          galleryImages: nextGalleryImages,
          galleryImageThumbnailUrls: moveArrayItem(
            current.galleryImages.map((_, i) => current.galleryImageThumbnailUrls[i] ?? ''),
            index, targetIndex,
          ),
          galleryImagesText: nextGalleryImages.join('\n'),
          ...(current.photoLayout && {
            photoLayout: { ...current.photoLayout, gallery: moveArrayItem(alignedGallery(current), index, targetIndex) },
          }),
        };
      });
    },
    [setForm],
  );

  const handleMoveGalleryImage = useCallback(
    (index: number, direction: 'up' | 'down') => {
      handleReorderGallery(index, direction === 'up' ? index - 1 : index + 1);
    }, [handleReorderGallery],
  );

  const handleRemoveGalleryImage = useCallback(
    (index: number) => {
      setForm((current) => {
        const nextGalleryImages = current.galleryImages.filter(
          (_, itemIndex) => itemIndex !== index
        );

        return {
          ...current,
          galleryImages: nextGalleryImages,
          galleryImageThumbnailUrls: current.galleryImageThumbnailUrls.filter(
            (_, itemIndex) => itemIndex !== index
          ),
          ...(current.photoLayout && {
            photoLayout: { ...current.photoLayout, gallery: alignedGallery(current).filter((_, i) => i !== index) },
          }),
          galleryImagesText: nextGalleryImages.join('\n'),
        };
      });
    },
    [setForm]
  );

  const handleRemoveSingleImage = useCallback(
    (assetKind: 'cover' | 'share-preview' | 'kakao-card') => {
      setForm((current) => {
        if (assetKind === 'cover') {
          return {
            ...current,
            ...clearCoverCrop(current),
            coverImageUrl: '',
            coverImageThumbnailUrl: '',
          };
        }

        if (assetKind === 'share-preview') {
          return {
            ...current,
            sharePreviewImageUrl: '',
            sharePreviewImageThumbnailUrl: '',
          };
        }

        return {
          ...current,
          kakaoCardImageUrl: '',
          kakaoCardImageThumbnailUrl: '',
        };
      });
    },
    [setForm]
  );

  return {
    uploadingImageKind,
    uploadProgress,
    failedUploads,
    handleRetryUpload,
    handleDismissUpload,
    handleReorderGallery,
    handleUploadImage,
    handleRemoveSingleImage,
    handleMoveGalleryImage,
    handleRemoveGalleryImage,
    discardTrackedUploads,
    finalizeTrackedUploads,
  };
}
