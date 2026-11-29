import { requireOptionalNativeModule } from 'expo-modules-core';

type Native = { get(): { top: number; bottom: number } | null };
const Insets = requireOptionalNativeModule<Native>('Insets');

/** Real system-bar margins in dp, or null if unknown. */
export function getNativeInsets() {
  try {
    return Insets?.get() ?? null;
  } catch {
    return null;
  }
}
