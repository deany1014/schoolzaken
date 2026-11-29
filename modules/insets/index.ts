import { requireOptionalNativeModule } from 'expo-modules-core';

type Native = {
  get(): { top: number; bottom: number; left?: number; right?: number } | null;
  appInfo(): { version: string; build: string } | null;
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
