import { useEffect, useState } from 'react';
import { AppState, Dimensions, Platform, StatusBar } from 'react-native';
import { getNativeInsets } from '../modules/insets';

/**
 * Margins for status bar and navigation bar. Comes from our own small native
 * module (modules/insets), because react-native-safe-area-context doesn't
 * build on Windows (260-character path limit).
 */
function bereken() {
  const n = getNativeInsets();
  if (n && (n.top > 0 || n.bottom > 0)) return { top: n.top, bottom: n.bottom };
  if (Platform.OS !== 'android') return { top: 44, bottom: 24 };
  return { top: StatusBar.currentHeight ?? 24, bottom: 48 };
}

export function useInsets() {
  const [insets, setInsets] = useState(bereken);
  useEffect(() => {
    // Right after start-up the window sometimes doesn't know its margins yet: check again briefly.
    const timer = setTimeout(() => setInsets(bereken()), 300);
    const d = Dimensions.addEventListener('change', () => setInsets(bereken()));
    const a = AppState.addEventListener('change', (s) => s === 'active' && setInsets(bereken()));
    return () => {
      clearTimeout(timer);
      d.remove();
      a.remove();
    };
  }, []);
  return insets;
}
