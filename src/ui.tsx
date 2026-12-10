/** Shared theme, helpers and small components. */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, Text as RNText, TextInput as RNTextInput, StyleSheet, TextInputProps, TextProps, View } from 'react-native';
import type { Les, MagisterClient } from './api';
import { appTaal, L, locale } from './taal';

export const light = {
  bg: '#F4F5F7', card: '#FFFFFF', text: '#14161A', sub: '#5B6270', line: '#E3E6EB',
  accent: '#2F6BFF', accentText: '#FFFFFF', accentBg: '#E6EEFF',
  bad: '#D93636', badBg: '#FDECEC', warn: '#B26A00', warnBg: '#FFF4E0', good: '#1E8A4C', goodBg: '#E3F5EA',
  /** Dark background: light status bar icons. */
  donker: false,
  /** Font family for all text (embedded via the expo-font plugin), or the system font. */
  font: undefined as string | undefined,
  /** Font for big headings (20 and up), on top of `font`. */
  kopFont: undefined as string | undefined,
  /** Tiled background image behind the screens. */
  textuur: null as number | null,
  /** Picture that fills the whole screen behind the screens (stretched to cover). */
  achtergrond: null as number | null,
};
export const dark: typeof light = {
  bg: '#0F1115', card: '#1A1D23', text: '#ECEEF2', sub: '#9AA1AD', line: '#2A2E36',
  accent: '#6E98FF', accentText: '#0F1115', accentBg: '#1F2D4D',
  bad: '#FF6B6B', badBg: '#3A1E1E', warn: '#FFB547', warnBg: '#3A2E17', good: '#4CD08A', goodBg: '#173025',
  donker: true,
  font: undefined,
  kopFont: undefined,
  textuur: null,
  achtergrond: null,
};
export type Theme = typeof light;

/** The theme's font; Text and TextInput below pick it up, so every screen follows the theme. */
export const FontContext = createContext<{ font?: string; kop?: string }>({});

export function Text(props: TextProps) {
  const { font, kop } = useContext(FontContext);
  if (!font && !kop) return <RNText {...props} />;
  const groot = !!kop && (StyleSheet.flatten(props.style)?.fontSize ?? 14) >= 20;
  // A display font has one weight: no extra (fake) bold on top of it.
  const extra = groot ? { fontFamily: kop, fontWeight: 'normal' as const } : font ? { fontFamily: font } : null;
  return <RNText {...props} style={[props.style, extra]} />;
}

export function TextInput(props: TextInputProps) {
  const { font } = useContext(FontContext);
  return <RNTextInput {...props} style={font ? [props.style, { fontFamily: font }] : props.style} />;
}

export type TabProps = { t: Theme; client: MagisterClient; handle: (e: unknown) => string };

const DAGEN_NL = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const DAGEN_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
/** Short day name, index = Date.getDay(). */
export const dagKort = (i: number) => (appTaal() === 'en' ? DAGEN_EN : DAGEN_NL)[i];
export const tijd = (d: Date) => d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/** "vandaag 14:32", "gisteren 09:05" or "ma 7 dec 14:32". */
export function momentKort(d: Date) {
  const nu = new Date();
  const gisteren = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - 1);
  const dag =
    d.toDateString() === nu.toDateString()
      ? L('vandaag', 'today')
      : d.toDateString() === gisteren.toDateString()
        ? L('gisteren', 'yesterday')
        : d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  return `${dag} ${tijd(d)}`;
}

/** "Toegevoegd vandaag 14:32 · gewijzigd gisteren 09:05": when the teacher put the homework/test in Magister. */
export function taakMoment(les: Pick<Les, 'taakToegevoegd' | 'taakGewijzigd'>): string {
  const toe = les.taakToegevoegd ? new Date(les.taakToegevoegd) : null;
  const gew = les.taakGewijzigd ? new Date(les.taakGewijzigd) : null;
  const delen: string[] = [];
  if (toe) delen.push(`${L('Toegevoegd', 'Added')} ${momentKort(toe)}`);
  // Only mention a change that came later (Magister often sets both at the same moment).
  if (gew && (!toe || gew.getTime() - toe.getTime() > 60_000)) delen.push(`${toe ? L('gewijzigd', 'changed') : L('Gewijzigd', 'Changed')} ${momentKort(gew)}`);
  return delen.join(' · ');
}

/** School days (Mon–Fri) after `van`, up to and including the day of `tot`. Holidays aren't known, so they count. */
export function schooldagenTussen(van: Date, tot: Date) {
  const d = new Date(van.getFullYear(), van.getMonth(), van.getDate() + 1);
  const eind = new Date(tot.getFullYear(), tot.getMonth(), tot.getDate());
  let n = 0;
  for (; d <= eind; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0 && d.getDay() !== 6) n++;
  return n;
}

/** A test that was added or changed this many school days (or fewer) before it is "late". */
export const LAAT_SCHOOLDAGEN = 5;

/** Was this test added/changed late? Returns how (added or changed), or null. */
export function laatIngepland(les: Pick<Les, 'start' | 'taakToegevoegd' | 'taakGewijzigd'>): 'toegevoegd' | 'gewijzigd' | null {
  const toe = les.taakToegevoegd ? new Date(les.taakToegevoegd) : null;
  const gew = les.taakGewijzigd ? new Date(les.taakGewijzigd) : null;
  const start = new Date(les.start);
  const laat = (d: Date | null) => !!d && d < start && schooldagenTussen(d, start) <= LAAT_SCHOOLDAGEN;
  if (laat(toe)) return 'toegevoegd';
  if (gew && (!toe || gew.getTime() - toe.getTime() > 60_000) && laat(gew)) return 'gewijzigd';
  return null;
}

export const datumLang = (d: Date) => {
  const s = d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const startVanDag = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const plusDagen = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** "7.25" → "7,3" in Dutch, "7.3" in English. */
export const fmt = (n: number, dec = 1) => (appTaal() === 'en' ? n.toFixed(dec) : n.toFixed(dec).replace('.', ','));

/** Load data, with pull-to-refresh and an error message. */
export function useLoad<T>(fn: () => Promise<T>, handle: (e: unknown) => string, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fnRef = useRef({ fn, handle });
  useEffect(() => {
    fnRef.current = { fn, handle };
  });
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fnRef.current.fn());
    } catch (e) {
      setData(null);
      setError(fnRef.current.handle(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    // Fetching on mount/dep change is the point of this hook.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, loading, error, load };
}

/** Long text collapsed, "Meer tonen" to expand. */
export function Inklapbaar({ t, text, regels }: { t: Theme; text: string; regels: number }) {
  const [open, setOpen] = useState(false);
  const lang = text.split('\n').length > regels || text.length > regels * 45;
  return (
    <Pressable onPress={() => lang && setOpen(!open)} disabled={!lang}>
      <Text style={{ color: t.text, marginTop: 2, lineHeight: 20 }} numberOfLines={open ? undefined : regels}>
        {text}
      </Text>
      {lang && <Text style={{ color: t.accent, marginTop: 4, fontWeight: '600' }}>{open ? L('Minder tonen', 'Show less') : L('Meer tonen', 'Show more')}</Text>}
    </Pressable>
  );
}

export function Leeg({ t, text, isError }: { t: Theme; text: string; isError?: boolean }) {
  return <Text style={[styles.leeg, { color: isError ? t.bad : t.sub }]}>{text}</Text>;
}

/** Two or more options side by side, one selected. */
export function Segment<K extends string>({
  t, opties, waarde, onChange,
}: { t: Theme; opties: readonly (readonly [K, string])[]; waarde: K; onChange: (k: K) => void }) {
  return (
    <View style={[styles.segment, { backgroundColor: t.card, borderColor: t.line }]}>
      {opties.map(([k, label]) => (
        <Pressable
          key={k}
          onPress={() => onChange(k)}
          style={[styles.segmentItem, waarde === k && { backgroundColor: t.accent }]}
        >
          <Text style={{ color: waarde === k ? t.accentText : t.text, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loginWrap: { padding: 24, paddingTop: 64, gap: 12 },
  h1: { fontSize: 34, fontWeight: '800' },
  h2: { fontSize: 22, fontWeight: '700' },
  p: { fontSize: 16, marginBottom: 24 },
  label: { fontSize: 14, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14 },
  input: { flex: 1, fontSize: 16, paddingVertical: 14 },
  button: { borderRadius: 12, paddingVertical: 15, alignItems: 'center', marginTop: 4 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  error: { fontSize: 14 },
  note: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 24 },
  noteTitle: { fontWeight: '700', marginBottom: 6 },
  noteText: { lineHeight: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  dayNav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, marginBottom: 4 },
  navBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayTitle: { textAlign: 'center', fontSize: 17, fontWeight: '700' },
  list: { padding: 16, gap: 10, paddingBottom: 96 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14 },
  uur: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  uurNum: { fontSize: 16, fontWeight: '800' },
  vak: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  badge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden', marginLeft: 'auto' },
  hw: { borderTopWidth: 1, marginTop: 10, paddingTop: 10 },
  sectionNote: { fontSize: 13, marginBottom: 2 },
  dagKop: { fontSize: 15, fontWeight: '700', marginTop: 8, marginBottom: 6 },
  cijfer: { width: 52, height: 52, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cijferText: { fontSize: 18, fontWeight: '800' },
  leeg: { textAlign: 'center', marginTop: 48, fontSize: 15 },
  tabbar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, paddingBottom: 4 },
  tabItem: { flex: 1, alignItems: 'center', gap: 2 },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, padding: 3, marginHorizontal: 16, marginBottom: 4 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  sectie: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 16, marginBottom: 6 },
  veld: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16, minWidth: 64, textAlign: 'center' },
});
