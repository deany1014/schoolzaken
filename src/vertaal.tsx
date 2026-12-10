/**
 * Translate homework / lesson info to English with Google Cloud Translation.
 *
 * The API key comes from EXPO_PUBLIC_TRANSLATE_KEY (.env.local locally, a GitHub
 * secret in CI) and only works for this app: Google checks the package name and the
 * SHA-1 of the release certificate, which we send as headers. A daily quota in
 * Google Cloud caps the cost at zero even if the key leaks.
 *
 * Privacy: only the text itself goes to Google; the log only records the length and
 * the status, never the text or the translation.
 */
import * as SecureStore from 'expo-secure-store';
import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { log } from './log';
import { L } from './taal';
import { Text, Theme } from './ui';

// Google keys only contain letters, digits, _ and -. Strip anything else (a BOM or newline that
// slipped into the CI secret once made every request fail with 400).
const KEY = (process.env.EXPO_PUBLIC_TRANSLATE_KEY ?? '').replace(/[^A-Za-z0-9_-]/g, '');
const PAKKET = 'nl.prive.schoolzaken';
// SHA-1 of the release signing certificate (public, also visible in the APK).
const CERT_SHA1 = '6DEC2657B8858E83686F4BE82DA27E140A3B08E2';

export const kanVertalen = KEY.length > 0;

/**
 * Languages to choose from in Instellingen: [Google language code, name in that
 * language, Dutch name]. The own name is what someone who doesn't read Dutch looks for.
 */
export const TALEN = [
  ['en', 'English', 'Engels'],
  ['ar', 'العربية', 'Arabisch'],
  ['de', 'Deutsch', 'Duits'],
  ['es', 'Español', 'Spaans'],
  ['fr', 'Français', 'Frans'],
  ['it', 'Italiano', 'Italiaans'],
  ['pl', 'Polski', 'Pools'],
  ['pt', 'Português', 'Portugees'],
  ['ro', 'Română', 'Roemeens'],
  ['tr', 'Türkçe', 'Turks'],
  ['uk', 'Українська', 'Oekraïens'],
  ['ru', 'Русский', 'Russisch'],
  ['fa', 'فارسی', 'Perzisch'],
  ['ti', 'ትግርኛ', 'Tigrinya'],
  ['so', 'Soomaali', 'Somalisch'],
  ['zh-CN', '中文', 'Chinees'],
] as const;
export type Taal = (typeof TALEN)[number][0];

// ---- chosen language, stored on the phone (same pattern as the theme) ----
const OPSLAG = 'vertaaltaal';
let taal: Taal = leesTaal();
const luisteraars = new Set<() => void>();

function leesTaal(): Taal {
  try {
    const v = SecureStore.getItem(OPSLAG);
    return TALEN.some(([k]) => k === v) ? (v as Taal) : 'en';
  } catch {
    return 'en';
  }
}

export function zetTaal(k: Taal) {
  taal = k;
  try {
    SecureStore.setItem(OPSLAG, k);
  } catch {}
  luisteraars.forEach((f) => f());
}

export function useTaal(): Taal {
  return useSyncExternalStore(
    (f) => {
      luisteraars.add(f);
      return () => luisteraars.delete(f);
    },
    () => taal,
  );
}

// ---- translate button on/off (off by default: nothing goes to Google unless you switch it on) ----
const AAN = 'vertalenAan';
let aan = (() => {
  try {
    return SecureStore.getItem(AAN) === '1';
  } catch {
    return false;
  }
})();

export function zetVertalenAan(v: boolean) {
  aan = v;
  try {
    SecureStore.setItem(AAN, v ? '1' : '0');
  } catch {}
  luisteraars.forEach((f) => f());
}

export function useVertalenAan(): boolean {
  return useSyncExternalStore(
    (f) => {
      luisteraars.add(f);
      return () => luisteraars.delete(f);
    },
    () => aan,
  );
}

const taalNaam = (k: Taal) => TALEN.find(([c]) => c === k)?.[1] ?? k;

// Translations of this session, so tapping twice doesn't cost quota twice.
const cache = new Map<string, string>();
const MAX_CACHE = 200;

export class VertaalFout extends Error {}

export async function vertaal(tekst: string, doel: Taal): Promise<string> {
  const sleutel = `${doel}\n${tekst}`;
  const bekend = cache.get(sleutel);
  if (bekend !== undefined) return bekend;
  if (!kanVertalen) throw new VertaalFout(L('Vertalen is niet ingesteld in deze build.', 'Translation is not set up in this build.'));

  let res: Response;
  try {
    res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${KEY}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Android-Package': PAKKET,
        'X-Android-Cert': CERT_SHA1,
      },
      body: JSON.stringify({ q: tekst, target: doel, format: 'text' }),
    });
  } catch {
    log('Vertalen: geen verbinding', true);
    throw new VertaalFout(L('Geen verbinding met Google Translate.', 'No connection to Google Translate.'));
  }

  log(`Vertalen naar ${doel}: ${tekst.length} tekens, status ${res.status}`, !res.ok);
  if (res.status === 429) throw new VertaalFout(L('Daglimiet voor vertalen bereikt, probeer het morgen weer.', 'Daily translation limit reached, try again tomorrow.'));
  if (res.status === 403) throw new VertaalFout(L('Vertalen werkt alleen in de officiële build.', 'Translation only works in the official build.'));
  if (!res.ok) throw new VertaalFout(L(`Vertalen mislukt (${res.status}).`, `Translation failed (${res.status}).`));

  const data = await res.json();
  const vertaald: string | undefined = data?.data?.translations?.[0]?.translatedText;
  if (typeof vertaald !== 'string') throw new VertaalFout(L('Onverwacht antwoord van Google Translate.', 'Unexpected response from Google Translate.'));

  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(sleutel, vertaald);
  return vertaald;
}

/**
 * Translation state for one piece of text. Returns the text to show and a button
 * ("🌐 Vertaal · English" / "↺ Origineel") to put below it. The target language is
 * the one chosen in Instellingen.
 */
export function useVertaling(t: Theme, tekst: string) {
  const doel = useTaal();
  const ingeschakeld = useVertalenAan();
  const [vertaald, setVertaald] = useState<{ tekst: string; taal: Taal } | null>(null);
  const [toon, setToon] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  // A different lesson in the same component: start from the original again.
  const [voor, setVoor] = useState(tekst);
  if (voor !== tekst) {
    setVoor(tekst);
    setVertaald(null);
    setToon(false);
    setFout(null);
  }

  const actueel = vertaald?.taal === doel ? vertaald.tekst : null;
  const getoond = toon && actueel !== null;

  const druk = async () => {
    if (getoond) return setToon(false);
    if (actueel !== null) return setToon(true);
    setBezig(true);
    setFout(null);
    try {
      const v = await vertaal(tekst, doel);
      setVertaald({ tekst: v, taal: doel });
      setToon(true);
    } catch (e) {
      setFout(e instanceof VertaalFout ? e.message : L('Vertalen mislukt.', 'Translation failed.'));
    } finally {
      setBezig(false);
    }
  };

  const knop = kanVertalen && ingeschakeld ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <Pressable
        onPress={druk}
        disabled={bezig}
        accessibilityRole="button"
        accessibilityLabel={getoond ? L('Toon de originele tekst', 'Show the original text') : L(`Vertaal naar ${taalNaam(doel)}`, `Translate to ${taalNaam(doel)}`)}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 6,
          paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999,
          borderWidth: 1, borderColor: t.accent,
          backgroundColor: getoond ? 'transparent' : t.accentBg,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        {bezig && <ActivityIndicator size="small" color={t.accent} />}
        {/* Icon and label in one Text, so they share a baseline whatever the theme font
            (theme fonts lack ↺, and the fallback font sat lower in a separate Text). */}
        <Text style={{ color: t.accent, fontWeight: '700', fontSize: 14 }}>
          {bezig ? L('Vertalen…', 'Translating…') : getoond ? `↺  ${L('Origineel', 'Original')}` : `🌐  ${L('Vertaal', 'Translate')} · ${taalNaam(doel)}`}
        </Text>
      </Pressable>
      {getoond && <Text style={{ color: t.sub, fontSize: 12 }}>{L('Vertaald door Google', 'Translated by Google')}</Text>}
      {!!fout && <Text style={{ color: t.bad, fontSize: 12, flexBasis: '100%' }}>{fout}</Text>}
    </View>
  ) : null;

  return { tekst: getoond && ingeschakeld ? (actueel ?? tekst) : tekst, knop };
}

/** Language chips for Instellingen. */
export function TaalKiezer({ t }: { t: Theme }) {
  const gekozen = useTaal();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {TALEN.map(([k, eigen, nl]) => {
        const aan = k === gekozen;
        return (
          <Pressable
            key={k}
            onPress={() => zetTaal(k)}
            accessibilityRole="radio"
            accessibilityState={{ selected: aan }}
            accessibilityLabel={L(nl, eigen)}
            style={{
              paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
              borderWidth: aan ? 2 : 1, borderColor: aan ? t.accent : t.line,
              backgroundColor: aan ? t.accentBg : 'transparent',
            }}
          >
            <Text style={{ color: aan ? t.accent : t.text, fontWeight: aan ? '700' : '500', fontSize: 13 }}>{eigen}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
