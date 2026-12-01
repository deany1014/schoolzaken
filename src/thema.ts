/** App themes: the user's choice, stored on the phone, shared by the app and the widget. */
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { dark, light, Theme } from './ui';

/** Pure black background: on an OLED screen those pixels are off. */
const oled: Theme = {
  bg: '#000000', card: '#0D0E10', text: '#ECEEF2', sub: '#8E95A1', line: '#202228',
  accent: '#6E98FF', accentText: '#000000', accentBg: '#121B33',
  bad: '#FF6B6B', badBg: '#2A1212', warn: '#FFB547', warnBg: '#2A200C', good: '#4CD08A', goodBg: '#0E2318',
  donker: true,
  font: undefined,
  kopFont: undefined,
  textuur: null,
  achtergrond: null,
};

/** Neon sunset: palm shadows on a purple wall (assets/gta.jpg), hot pink and teal. */
const neon: Theme = {
  bg: '#170D2B', card: 'rgba(36,21,66,0.86)', text: '#FFF0F7', sub: '#C2A6DC', line: '#3A2763',
  accent: '#FF4FA3', accentText: '#170D2B', accentBg: '#4A1B4C',
  bad: '#FF5E6C', badBg: '#45172A', warn: '#FFB443', warnBg: '#3E2919', good: '#3EE6C1', goodBg: '#113A3A',
  donker: true,
  // Big headings in Pricedown (Typodermic, app licence bought by the owner), other text in Oswald
  // (free Google font) because Pricedown is hard to read small.
  font: 'Oswald',
  kopFont: 'Pricedown',
  textuur: null,
  achtergrond: require('../assets/gta.jpg'),
};
/** The widget can't draw see-through colours or pictures: solid panels instead. */
const neonWidget: Theme = { ...neon, card: '#241542', achtergrond: null };

/**
 * Old blocky-game menu: dark dirt background (the old dirt texture, darkened like the old menu: assets/vuil.png), see-through black
 * panels, white text and the classic bright chat colours. Font: "Minecraft" by Craftron Gaming
 * (dafont.com, 100% free), a remake of the game's font. It has one weight; bold text is thickened by
 * Android, much like the game draws bold.
 */
const blokjes: Theme = {
  bg: '#1C130C', card: 'rgba(0,0,0,0.55)', text: '#FFFFFF', sub: '#AAAAAA', line: '#4A4038',
  accent: '#55FF55', accentText: '#000000', accentBg: '#173A17',
  bad: '#FF5555', badBg: '#3A1212', warn: '#FFAA00', warnBg: '#3A280A', good: '#55FF55', goodBg: '#123A12',
  donker: true,
  font: 'Minecraft',
  kopFont: undefined,
  textuur: require('../assets/vuil.png'),
  achtergrond: null,
};
/** The widget can't draw see-through colours or textures: solid panels instead. */
const blokjesWidget: Theme = { ...blokjes, card: '#2A1D13', textuur: null };

export type ThemaKeuze = 'systeem' | 'licht' | 'donker' | 'oled' | 'gta' | 'minecraft';
export const THEMAS: readonly (readonly [ThemaKeuze, string])[] = [
  ['systeem', 'Systeem'],
  ['licht', 'Wit'],
  ['donker', 'Zwart'],
  ['oled', 'OLED'],
  ['gta', 'GTA VI'],
  ['minecraft', 'Minecraft'],
];
const VAST: Record<Exclude<ThemaKeuze, 'systeem'>, Theme> = { licht: light, donker: dark, oled, gta: neon, minecraft: blokjes };

const KEY = 'thema';
let keuze: ThemaKeuze = lees();
const luisteraars = new Set<() => void>();

function lees(): ThemaKeuze {
  try {
    const v = SecureStore.getItem(KEY);
    return THEMAS.some(([k]) => k === v) ? (v as ThemaKeuze) : 'systeem';
  } catch {
    return 'systeem';
  }
}

export function huidigThema() {
  return keuze;
}

export function zetThema(k: ThemaKeuze) {
  keuze = k;
  try {
    SecureStore.setItem(KEY, k);
  } catch {}
  luisteraars.forEach((f) => f());
}

export function useThema(): ThemaKeuze {
  return useSyncExternalStore(
    (f) => {
      luisteraars.add(f);
      return () => luisteraars.delete(f);
    },
    () => keuze,
  );
}

/** The palette for a choice; 'systeem' follows the phone's light/dark setting. */
export function themaVoor(k: ThemaKeuze, systeemDonker: boolean): Theme {
  return k === 'systeem' ? (systeemDonker ? dark : light) : VAST[k];
}

/** For the widget: the stored choice, read fresh (the widget runs separately from the app). */
export function widgetThemas(): { light: Theme; dark: Theme } {
  const k = lees();
  if (k === 'systeem') return { light, dark };
  const t = k === 'minecraft' ? blokjesWidget : k === 'gta' ? neonWidget : VAST[k];
  return { light: t, dark: t };
}
