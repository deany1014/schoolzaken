import { useEffect, useState } from 'react';
import { BackHandler, Linking, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { getAppInfo } from '../modules/insets';
import type { MagisterClient } from './api';
import { log, logs, logsAlsTekst, wisLogs } from './log';
import { styles, Theme } from './ui';

const REPO = 'https://github.com/deany1014/schoolzaken';
const DOWNLOAD = `${REPO}/releases/latest/download/Schoolzaken.apk`;

/** "1.10.0" > "1.9.2" */
function nieuwer(a: string, b: string) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

export function Instellingen({
  t, client, naam, schoolHost, onClose, onLogout,
}: { t: Theme; client: MagisterClient; naam: string; schoolHost: string; onClose: () => void; onLogout: () => void }) {
  const app = getAppInfo();
  const [klas, setKlas] = useState('');
  const [update, setUpdate] = useState<'zoeken' | 'actueel' | 'fout' | string>('zoeken');
  const [toonLogs, setToonLogs] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  useEffect(() => {
    client
      .aanmelding()
      .then((a) => setKlas([a.groep, a.naam].filter(Boolean).join(' · ')))
      .catch(() => {});
    // Only asks GitHub for the newest version number; sends nothing about you.
    fetch('https://api.github.com/repos/deany1014/schoolzaken/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r) => {
        const laatste = String(r.tag_name ?? '').replace(/^v/, '');
        setUpdate(app?.version && laatste && nieuwer(laatste, app.version) ? laatste : 'actueel');
      })
      .catch(() => {
        log('Updatecheck bij GitHub mislukt', true);
        setUpdate('fout');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const kaart = [styles.card, { backgroundColor: t.card, borderColor: t.line, paddingVertical: 4 }];

  if (toonLogs) return <LogsScherm t={t} onClose={() => setToonLogs(false)} />;
  return (
    <ScrollView contentContainerStyle={[styles.list, { gap: 0 }]}>
      <Pressable onPress={onClose} hitSlop={12} style={{ marginBottom: 8 }}>
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 15 }}>‹ Terug</Text>
      </Pressable>
      <Text style={[styles.h2, { color: t.text }]}>Instellingen</Text>

      <Text style={[styles.sectie, { color: t.sub }]}>Account</Text>
      <View style={kaart}>
        <Rij t={t} label="Ingelogd als" waarde={naam || '…'} />
        <Rij t={t} label="School" waarde={schoolHost} />
        {!!klas && <Rij t={t} label="Klas" waarde={klas} />}
        <Knop t={t} label="Uitloggen" onPress={onLogout} kleur={t.bad} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>App</Text>
      <View style={kaart}>
        <Rij t={t} label="Versie" waarde={app ? `${app.version} (build ${app.build})` : 'onbekend'} />
        <Rij t={t}
          label="Updates"
          waarde={
            update === 'zoeken' ? 'Controleren…' : update === 'actueel' ? 'Je hebt de nieuwste ✓' : update === 'fout' ? 'Kon niet controleren' : `Versie ${update} is uit!`
          }
        />
        {update !== 'zoeken' && update !== 'actueel' && update !== 'fout' && (
          <Knop t={t} label="Nieuwe versie downloaden" onPress={() => Linking.openURL(DOWNLOAD)} />
        )}
        <Knop t={t} label="Broncode op GitHub" onPress={() => Linking.openURL(REPO)} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>Probleemoplossing</Text>
      <View style={kaart}>
        <Knop t={t} label="Logs bekijken" onPress={() => setToonLogs(true)} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>Privacy</Text>
      <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
        <Text style={{ color: t.sub, lineHeight: 20 }}>
          Je logt in op de echte inlogpagina van Magister; deze app ziet je wachtwoord nooit. Alleen een inlogtoken wordt versleuteld
          op je telefoon bewaard. De app praat rechtstreeks met {schoolHost}, zonder server ertussen, en kan in Magister alleen
          lezen, niets wijzigen. Voor de updatecheck wordt alleen het nieuwste versienummer bij GitHub opgevraagd.
        </Text>
      </View>
    </ScrollView>
  );
}

function Rij({ t, label, waarde }: { t: Theme; label: string; waarde: string }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', paddingVertical: 10 }]}>
      <Text style={{ color: t.sub }}>{label}</Text>
      <Text style={{ color: t.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>{waarde}</Text>
    </View>
  );
}

function Knop({ t, label, onPress, kleur }: { t: Theme; label: string; onPress: () => void; kleur?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ paddingVertical: 12, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: kleur ?? t.accent, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

function LogsScherm({ t, onClose }: { t: Theme; onClose: () => void }) {
  const [regels, setRegels] = useState(logs);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <ScrollView contentContainerStyle={[styles.list, { gap: 0 }]}>
      <Pressable onPress={onClose} hitSlop={12} style={{ marginBottom: 8 }}>
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 15 }}>‹ Instellingen</Text>
      </Pressable>
      <Text style={[styles.h2, { color: t.text }]}>Logs</Text>
      <Text style={{ color: t.sub, marginTop: 6, lineHeight: 20 }}>
        Wat de app sinds het opstarten met Magister heeft gedaan. Bevat geen cijfers, namen of inloggegevens, alleen welke
        gegevens zijn opgehaald en hoe die eruitzagen. Handig om mee te sturen als iets niet werkt.
      </Text>
      <View style={[styles.row, { marginTop: 10, gap: 16 }]}>
        <Knop t={t} label="Delen" onPress={() => Share.share({ message: logsAlsTekst() || '(leeg)' })} />
        <Knop t={t} label="Vernieuwen" onPress={() => setRegels(logs())} />
        <Knop
          t={t}
          label="Wissen"
          kleur={t.bad}
          onPress={() => {
            wisLogs();
            setRegels([]);
          }}
        />
      </View>
      {regels.length === 0 && <Text style={{ color: t.sub, marginTop: 12 }}>Nog niks gelogd.</Text>}
      {[...regels].reverse().map((r, i) => (
        <View key={i} style={{ borderTopWidth: 1, borderColor: t.line, paddingVertical: 8 }}>
          <Text style={{ color: r.fout ? t.bad : t.sub, fontSize: 11 }}>{r.tijd.toLocaleTimeString('nl-NL')}</Text>
          <Text selectable style={{ color: r.fout ? t.bad : t.text, fontFamily: 'monospace', fontSize: 11, lineHeight: 15 }}>
            {r.tekst}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}
