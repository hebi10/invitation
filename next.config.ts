import type { NextConfig } from "next";

const shouldDisableWebpackBuildWorker =
  process.env.NEXT_DISABLE_WEBPACK_BUILD_WORKER === "true" ||
  (process.platform === "win32" && process.env.CI !== "true");
const isProduction = process.env.NODE_ENV === "production";

// On mobile, Kakao.Share.sendDefault validates the card before opening KakaoTalk.
const connectSrc = [
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://firebasestorage.googleapis.com",
  "https://api.revenuecat.com https://dapi.kakao.com",
  "https://kapi.kakao.com/v2/api/kakaolink/talk/template/default",
].join(" ");

const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://*.googleusercontent.com https://*.kakaocdn.net https://*.daumcdn.net",
  "media-src 'self' data: blob: https://firebasestorage.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://t1.kakaocdn.net https://dapi.kakao.com https://t1.daumcdn.net https://apis.google.com",
  connectSrc,
  "frame-src 'self' https://*.firebaseapp.com",
  "form-action 'self' https://sharer.kakao.com",
].join("; ");

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://*.googleusercontent.com https://*.kakaocdn.net https://*.daumcdn.net",
  "media-src 'self' data: blob: https://firebasestorage.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "script-src 'self' 'unsafe-inline' https://t1.kakaocdn.net https://dapi.kakao.com https://t1.daumcdn.net https://apis.google.com",
  connectSrc,
  "frame-src 'self' https://*.firebaseapp.com",
  "form-action 'self' https://sharer.kakao.com",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  trailingSlash: true,
  ...(shouldDisableWebpackBuildWorker
    ? {
        experimental: {
          webpackBuildWorker: false,
        },
      }
    : {}),
  images: {
    unoptimized: true,
    qualities: [60, 75],
  },
  async headers() {
    const securityHeaders = [
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: isProduction ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
        value: isProduction ? contentSecurityPolicy : contentSecurityPolicyReportOnly,
      },
      ...(isProduction
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains; preload",
            },
          ]
        : []),
    ];

    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // The homepage embeds this public sample only; other routes remain unframeable.
        source: "/sample-invitation/",
        headers: securityHeaders.map((header) => {
          if (header.key === "X-Frame-Options") {
            return { ...header, value: "SAMEORIGIN" };
          }
          if (header.key.startsWith("Content-Security-Policy")) {
            return { ...header, value: header.value.replace("frame-ancestors 'none'", "frame-ancestors 'self'") };
          }
          return header;
        }),
      },
      {
        // Only the local preview is embeddable; authenticated routes remain protected.
        source: "/wizard-preview/",
        headers: securityHeaders.map((header) => {
          if (header.key === "X-Frame-Options") {
            return { ...header, value: "SAMEORIGIN" };
          }
          if (header.key.startsWith("Content-Security-Policy")) {
            return { ...header, value: header.value.replace("frame-ancestors 'none'", "frame-ancestors 'self'") };
          }
          return header;
        }),
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/lee-jonghun-choi-in-simple",
        destination: "/lee-jonghun-choi-in/simple",
        permanent: true,
      },
      {
        source: "/lee-jonghun-choi-in-simple/",
        destination: "/lee-jonghun-choi-in/simple/",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
