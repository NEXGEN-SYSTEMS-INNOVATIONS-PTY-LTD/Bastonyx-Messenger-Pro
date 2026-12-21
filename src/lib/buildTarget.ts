export type BuildTarget = 'web' | 'android';

export const BUILD_TARGET: BuildTarget =
  import.meta.env.VITE_BUILD_TARGET === 'android' ? 'android' : 'web';

export const IS_ANDROID_APP_BUILD = BUILD_TARGET === 'android';
export const IS_WEB_BUILD = BUILD_TARGET === 'web';

/**
 * Optional external release URL (for example, a GitHub Releases latest .apk link)
 * for the public web download hub. Left blank until a signed release is published.
 */
export const ANDROID_APK_URL = (import.meta.env.VITE_ANDROID_APK_URL || '').trim();
export const ANDROID_APK_SHA256 = (import.meta.env.VITE_ANDROID_APK_SHA256 || '').trim();
