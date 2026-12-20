import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Image, Platform } from 'react-native';

type EditorPickerOptions = ImagePicker.ImagePickerOptions & { selectionLimit: number };
const PICKER_ERROR = '사진을 열지 못했습니다. 잠시 후 다시 시도해 주세요.';

function nativeMessage(error: unknown) {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message) : String(error);
}

function hasAccess(permission: ImagePicker.MediaLibraryPermissionResponse) {
  return permission.granted || permission.accessPrivileges === 'limited';
}

async function pickFromFiles(options: EditorPickerOptions, isCurrent: () => boolean) {
  // Android's document picker uses a separate activity result handler.
  const result = await DocumentPicker.getDocumentAsync({
    type: 'image/*',
    multiple: Boolean(options.allowsMultipleSelection) && options.selectionLimit > 1,
    copyToCacheDirectory: true,
  }).catch((error: unknown) => {
    if (/ActivityNotFoundException|PickingInProgressException|picking in progress/i.test(nativeMessage(error))) {
      throw new Error('사진을 선택할 수 없습니다. 기기의 파일 앱이 켜져 있는지 확인하고 청첩장 앱을 다시 열어 주세요.');
    }
    throw new Error(PICKER_ERROR);
  });
  if (result.canceled || !isCurrent()) return [];
  if (result.assets.length > options.selectionLimit) {
    throw new Error(`사진을 최대 ${options.selectionLimit}장까지 선택해 주세요.`);
  }

  const images: ImagePicker.ImagePickerAsset[] = [];
  for (const file of result.assets) {
    if (!isCurrent()) return [];
    if (!file.uri.startsWith('file://') || (file.mimeType && !file.mimeType.startsWith('image/'))) {
      throw new Error('사진 파일만 선택해 주세요.');
    }
    const size = await Image.getSize(file.uri).catch(() => null);
    if (!size || !(size.width > 0 && size.height > 0)) {
      throw new Error('선택한 사진을 읽을 수 없습니다. 다른 사진을 선택해 주세요.');
    }
    images.push({
      uri: file.uri, type: 'image', width: size.width, height: size.height,
      fileName: file.name, fileSize: file.size, mimeType: file.mimeType,
    });
  }
  return images;
}

export async function pickEditorImages(
  options: EditorPickerOptions,
  isCurrent: () => boolean,
): Promise<ImagePicker.ImagePickerAsset[]> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync(options);
    return result.canceled ? [] : result.assets;
  } catch (error) {
    if (!isCurrent()) return [];
    if (Platform.OS === 'android') {
      const message = nativeMessage(error);
      if (/unregistered ActivityResultLauncher|ActivityResultLauncher is registered|ActivityNotFoundException/i.test(message)) {
        return pickFromFiles(options, isCurrent);
      }
      throw new Error(PICKER_ERROR);
    }
  }

  const permission = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
  if (!isCurrent()) return [];
  if (!permission || hasAccess(permission)) throw new Error(PICKER_ERROR);
  const requested = permission.canAskAgain
    ? await ImagePicker.requestMediaLibraryPermissionsAsync().catch(() => null)
    : permission;
  if (!isCurrent()) return [];
  if (!requested || !hasAccess(requested)) {
    throw new Error(requested?.canAskAgain
      ? '이미지 선택을 위해 사진 보관함 접근 권한을 허용해 주세요.'
      : '사진 보관함 권한이 꺼져 있습니다. 기기 설정에서 사진 접근을 허용한 뒤 다시 시도해 주세요.');
  }
  const retry = await ImagePicker.launchImageLibraryAsync(options).catch(() => null);
  if (!retry) throw new Error(PICKER_ERROR);
  return retry.canceled ? [] : retry.assets;
}
