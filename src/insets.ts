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
  if (n && (n.top > 0 || n.bottom > 0 || n.left || n.right)) return { top: n.top, bottom: n.bottom, left: n.left ?? 0, right: n.right ?? 0 };
  if (Platform.OS !== 'android') return { top: 44, bottom: 24, left: 0, right: 0 };
  return { top: StatusBar.currentHeight ?? 24, bottom: 48, left: 0, right: 0 };
}

export function useInsets() {
  const [insets, setInsets] = useState(bereken);
  useEffect(() => {
    // Right after start-up the window sometimes doesn't know its margins yet: check again briefly.
    const timer = setTimeout(() => setInsets(bereken()), 300);
    // After rotating, the bars move; ask again once the window has settled.
    let draai: ReturnType<typeof setTimeout> | undefined;
    const d = Dimensions.addEventListener('change', () => {
      setInsets(bereken());
      clearTimeout(draai);
      draai = setTimeout(() => setInsets(bereken()), 350);
    });
    const a = AppState.addEventListener('change', (s) => s === 'active' && setInsets(bereken()));
    return () => {
      clearTimeout(timer);
      clearTimeout(draai);
      d.remove();
      a.remove();
    };
  }, []);
  return insets;
}
