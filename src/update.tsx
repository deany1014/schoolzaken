/**
 * Update check: on start, ask GitHub for the newest release. If it's newer, a bar at the top
 * offers to install it right away (the app downloads the APK from GitHub and opens Android's
 * installer) or to open the release on GitHub.
 *
 * Only GitHub is asked; nothing about you is sent. Android only accepts the update when it is
 * signed with the same key as the installed app.
 */
import { File, Paths } from 'expo-file-system';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { getAppInfo, installeerApk, magInstalleren, openInstallatieToestemming } from '../modules/insets';
import { log } from './log';
import { L } from './taal';
import { Text, Theme } from './ui';

export const REPO = 'https://github.com/deany1014/schoolzaken';
const API = 'https://api.github.com/repos/deany1014/schoolzaken/releases/latest';
const APK = 'Schoolzaken.apk';

/** "1.10.0" > "1.9.2" */
export function nieuwer(a: string, b: string) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

export type Release = { versie: string; apk: string | null; pagina: string };

export type UpdateStatus =
  | { soort: 'zoeken' }
  | { soort: 'actueel' }
  | { soort: 'fout' }
  | { soort: 'nieuw'; release: Release }
  | { soort: 'downloaden'; release: Release; procent: number }
  | { soort: 'toestemming'; release: Release }
  | { soort: 'downloadfout'; release: Release };

// ---- shared state: the bar and Instellingen show the same check ----
let status: UpdateStatus = { soort: 'zoeken' };
let gesloten = false;
const luisteraars = new Set<() => void>();
function zet(s: UpdateStatus) {
  status = s;
  luisteraars.forEach((f) => f());
}

export function useUpdate() {
  return useSyncExternalStore(
    (f) => {
      luisteraars.add(f);
      return () => luisteraars.delete(f);
    },
    () => status,
  );
}

let bezig: Promise<void> | null = null;

/** Ask GitHub for the newest release (once per app start, unless `opnieuw`). */
export function zoekUpdate(opnieuw = false) {
  if (bezig && (!opnieuw || status.soort === 'downloaden')) return bezig;
  zet({ soort: 'zoeken' });
  bezig = (async () => {
    try {
      const r = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      const versie = String(j.tag_name ?? '').replace(/^v/, '');
      const app = getAppInfo();
      if (!app?.version || !versie || !nieuwer(versie, app.version)) {
        ruimOp();
        return zet({ soort: 'actueel' });
      }
      const asset = (j.assets ?? []).find((a: { name?: string }) => a.name === APK);
      // Only ever download from GitHub itself.
      const apk = typeof asset?.browser_download_url === 'string' && asset.browser_download_url.startsWith(`${REPO}/releases/download/`)
        ? asset.browser_download_url
        : null;
      const pagina = typeof j.html_url === 'string' && j.html_url.startsWith(`${REPO}/`) ? j.html_url : `${REPO}/releases/latest`;
      log(`Update ${versie} beschikbaar`);
      zet({ soort: 'nieuw', release: { versie, apk, pagina } });
    } catch {
      log('Updatecheck bij GitHub mislukt', true);
      zet({ soort: 'fout' });
    }
  })();
  return bezig;
}

/** Up to date: remove downloaded update APKs (tens of MB each). */
function ruimOp() {
  try {
    for (const f of Paths.cache.list()) {
      if (f instanceof File && /^schoolzaken-.*\.apk$/.test(f.name)) f.delete();
    }
  } catch {}
}

/** Download the APK and open Android's installer. */
export async function installeer(release: Release) {
  if (!release.apk) return Linking.openURL(release.pagina);
  if (!magInstalleren()) {
    // Android asks once per app: "allow installing apps from this source".
    zet({ soort: 'toestemming', release });
    openInstallatieToestemming();
    return;
  }
  zet({ soort: 'downloaden', release, procent: 0 });
  try {
    const doel = new File(Paths.cache, `schoolzaken-${release.versie}.apk`);
    if (doel.exists) doel.delete();
    const bestand = await File.downloadFileAsync(release.apk, doel, {
      onProgress: ({ bytesWritten, totalBytes }) => {
        if (totalBytes > 0) zet({ soort: 'downloaden', release, procent: Math.round((bytesWritten / totalBytes) * 100) });
      },
    });
    log(`Update ${release.versie} gedownload`);
    if (!installeerApk(bestand.uri)) throw new Error('installer');
    zet({ soort: 'nieuw', release });
  } catch {
    log('Update downloaden mislukt', true);
    zet({ soort: 'downloadfout', release });
  }
}

/** Bar at the top of the app when there's a new version. */
export function UpdateBalk({ t }: { t: Theme }) {
  const s = useUpdate();
  const [dicht, setDicht] = useState(gesloten);

  useEffect(() => {
    zoekUpdate();
  }, []);

  // Back from Android's "install unknown apps" switch: try again.
  useEffect(() => {
    if (s.soort !== 'toestemming') return;
    const timer = setInterval(() => {
      if (magInstalleren()) installeer(s.release);
    }, 1000);
    return () => clearInterval(timer);
  }, [s]);

  if (dicht || (s.soort !== 'nieuw' && s.soort !== 'downloaden' && s.soort !== 'toestemming' && s.soort !== 'downloadfout')) return null;
  const { release } = s;

  const tekst =
    s.soort === 'downloaden'
      ? L(`Versie ${release.versie} downloaden… ${s.procent}%`, `Downloading version ${release.versie}… ${s.procent}%`)
      : s.soort === 'toestemming'
        ? L('Zet "Toestaan vanaf deze bron" aan en ga terug', 'Turn on "Allow from this source" and go back')
        : s.soort === 'downloadfout'
          ? L('Downloaden mislukt. Probeer het opnieuw of via GitHub.', 'Download failed. Try again or use GitHub.')
          : L(`Versie ${release.versie} is uit!`, `Version ${release.versie} is out!`);

  const knop = (label: string, onPress: () => void, hoofd = false) => (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
        backgroundColor: hoofd ? t.accent : 'transparent', borderWidth: hoofd ? 0 : 1, borderColor: t.accent,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: hoofd ? t.accentText : t.accent, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 12, backgroundColor: t.accentBg, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: t.text, fontWeight: '600', flex: 1 }}>{tekst}</Text>
        <Pressable
          onPress={() => {
            gesloten = true;
            setDicht(true);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={L('Sluiten', 'Close')}
        >
          <Text style={{ color: t.sub, fontSize: 18 }}>✕</Text>
        </Pressable>
      </View>
      {s.soort !== 'downloaden' && (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {!!release.apk && knop(L('Nu installeren', 'Install now'), () => installeer(release), true)}
          {knop(L('Via GitHub', 'On GitHub'), () => Linking.openURL(release.pagina))}
        </View>
      )}
    </View>
  );
}
