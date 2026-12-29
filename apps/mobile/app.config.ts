import type { ExpoConfig } from 'expo/config';

import { parseAndroidVersionCode } from '../../scripts/mobile-release-policy.mjs';

declare const process: {
  env: Record<string, string | undefined>;
};

const PRODUCTION_API_BASE_URL = 'https://invite.msgnote.kr';
const configuredApiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE?.trim().replace(/\/+$/g, '') ||
  PRODUCTION_API_BASE_URL;

const config: ExpoConfig = {
  name: '맞춤모청 - 모바일 청첩장 · 초대장 만들기',
  slug: 'mobile-invitation-app',
  version: '1.0.5',
  orientation: 'portrait',
  scheme: 'mobileinvitation',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon-v3.png',
  splash: {
    image: './assets/splash.jpg',
    resizeMode: 'contain',
    backgroundColor: '#faf8f5',
  },
  plugins: [
    'expo-router',
    'expo-iap',
    'expo-secure-store',
    'expo-web-browser',
    './plugins/with-android-release-optimization.mjs',
    [
      'expo-image-picker',
      {
        photosPermission:
          '청첩장 대표 이미지와 갤러리 이미지를 업로드하려면 사진 보관함 접근 권한이 필요합니다.',
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
  ],
  android: {
    package: 'kr.msgnote.mobileinvitation',
    // The release step regenerates icon-v3.png for the older artwork. Keep Android independent.
    icon: './assets/android-launcher-a2.png',
    versionCode: parseAndroidVersionCode(process.env.EXPO_ANDROID_VERSION_CODE),
    predictiveBackGestureEnabled: false,
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          {
            scheme: 'https',
            host: 'msgnote.kr',
            pathPrefix: '/app',
          },
          {
            scheme: 'https',
            host: 'msgnote.kr',
            pathPrefix: '/mobile',
          },
          {
            scheme: 'https',
            host: 'www.msgnote.kr',
            pathPrefix: '/app',
          },
          {
            scheme: 'https',
            host: 'www.msgnote.kr',
            pathPrefix: '/mobile',
          },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    blockedPermissions: [
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      // 연결 확인에는 ACCESS_NETWORK_STATE만 필요하므로 Wi-Fi 상세 정보 권한은 제외한다.
      'android.permission.ACCESS_WIFI_STATE',
    ],
    adaptiveIcon: {
      foregroundImage: './assets/android-launcher-a2-foreground.png',
      backgroundColor: '#eadfcf',
    },
  },
  ios: {
    bundleIdentifier: 'kr.msgnote.mobileinvitation',
    buildNumber: '1',
    associatedDomains: [
      'applinks:msgnote.kr',
      'applinks:www.msgnote.kr',
    ],
    infoPlist: {
      NSPhotoLibraryUsageDescription:
        '청첩장 대표 이미지와 갤러리 이미지를 업로드하려면 사진 보관함 접근 권한이 필요합니다.',
      NSPhotoLibraryAddUsageDescription:
        '선택한 청첩장 이미지를 저장하거나 공유하려면 사진 보관함 접근 권한이 필요합니다.',
    },
  },
  web: {
    favicon: './assets/icon-v3.png',
  },
  experiments: {
    typedRoutes: true,
  },
  extra: {
    apiBaseUrl: configuredApiBaseUrl,
    eas: {
      projectId: '6bc60acb-c565-4be9-99f2-56ba7ae40a7c',
    },
  },
};

export default config;
