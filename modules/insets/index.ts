import { requireOptionalNativeModule } from 'expo-modules-core';

type Native = {
  get(): { top: number; bottom: number; left?: number; right?: number } | null;
  appInfo(): { version: string; build: string } | null;
  magInstalleren(): boolean;
  openInstallatieToestemming(): boolean;
  installeerApk(pad: string): boolean;
};
const Insets = requireOptionalNativeModule<Native>('Insets');

/** Real system-bar margins in dp, or null if unknown. */
export function getNativeInsets() {
  try {
    return Insets?.get() ?? null;
  } catch {
    return null;
  }
}

/** Installed app version, e.g. { version: "1.1.0", build: "7" }. */
export function getAppInfo() {
  try {
    return Insets?.appInfo() ?? null;
  } catch {
    return null;
  }
}

/** May the app open Android's installer (the "install unknown apps" switch is on)? */
export function magInstalleren() {
  try {
    return Insets?.magInstalleren() ?? false;
  } catch {
    return false;
  }
}

/** Opens the "install unknown apps" setting for this app. */
export function openInstallatieToestemming() {
  try {
    return Insets?.openInstallatieToestemming() ?? false;
  } catch {
    return false;
  }
}

/** Opens Android's installer for an APK in the app's cache folder. */
export function installeerApk(pad: string) {
  try {
    return Insets?.installeerApk(pad) ?? false;
  } catch {
    return false;
  }
}
