/**
 * App language: Dutch or English. 'systeem' follows the phone (Dutch phone → Dutch,
 * anything else → English). Stored on the phone like the theme.
 *
 * Texts sit right in the code as L('Nederlands', 'English'), so a translation can't go
 * missing and the Dutch stays readable. Data from Magister (subjects, homework) stays
 * as the school wrote it; the translate button handles homework.
 */
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

export type AppTaal = 'nl' | 'en';
export type TaalKeuze = 'systeem' | AppTaal;
export const TAAL_KEUZES: readonly (readonly [TaalKeuze, string])[] = [
  ['systeem', 'Systeem / System'],
  ['nl', 'Nederlands'],
  ['en', 'English'],
];

const OPSLAG = 'apptaal';
let keuze: TaalKeuze = lees();
const luisteraars = new Set<() => void>();

function lees(): TaalKeuze {
  try {
    const v = SecureStore.getItem(OPSLAG);
    return TAAL_KEUZES.some(([k]) => k === v) ? (v as TaalKeuze) : 'systeem';
  } catch {
    return 'systeem';
  }
}

function systeemTaal(): AppTaal {
  try {
    return /^nl\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'nl' : 'en';
  } catch {
    return 'nl';
  }
}

/** The language texts are shown in right now. */
export function appTaal(): AppTaal {
  return keuze === 'systeem' ? systeemTaal() : keuze;
}

/** For the widget and background task, which may run apart from the app: read the stored choice again. */
export function herlaadTaal() {
  keuze = lees();
}

/** Pick the text for the current language. */
export const L = (nl: string, en: string) => (appTaal() === 'en' ? en : nl);

/** Locale for dates and times. */
export const locale = () => (appTaal() === 'en' ? 'en-GB' : 'nl-NL');

export function zetTaalKeuze(k: TaalKeuze) {
  keuze = k;
  try {
    SecureStore.setItem(OPSLAG, k);
  } catch {}
  luisteraars.forEach((f) => f());
}

export function useTaalKeuze(): TaalKeuze {
  return useSyncExternalStore(
    (f) => {
      luisteraars.add(f);
      return () => luisteraars.delete(f);
    },
    () => keuze,
  );
}
