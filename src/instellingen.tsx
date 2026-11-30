import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, ScrollView, Share, Switch, useColorScheme, View } from 'react-native';
import { getAppInfo } from '../modules/insets';
import type { MagisterClient } from './api';
import { log, logs, logsAlsTekst, wisLogs } from './log';
import { controleer, laatsteControle, leesInstellingen, MeldInstellingen, testMelding, vraagToestemming, zetInstellingen } from './meldingen';
import { THEMAS, themaVoor, useThema, zetThema } from './thema';
import { styles, Text, Theme } from './ui';
import { kanVertalen, TaalKiezer } from './vertaal';
import { werkWidgetBij } from './widget';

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

      <Text style={[styles.sectie, { color: t.sub }]}>Thema</Text>
      <ThemaKiezer t={t} />

      {kanVertalen && (
        <>
          <Text style={[styles.sectie, { color: t.sub }]}>Vertalen</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, gap: 10 }]}>
            <Text style={{ color: t.sub, lineHeight: 20 }}>
              Naar welke taal de knop bij huiswerk en lesinfo vertaalt.
            </Text>
            <TaalKiezer t={t} />
          </View>
        </>
      )}

      <Text style={[styles.sectie, { color: t.sub }]}>Meldingen</Text>
      <MeldingenKaart t={t} />

      <Text style={[styles.sectie, { color: t.sub }]}>Probleemoplossing</Text>
      <View style={kaart}>
        <Knop t={t} label="Logs bekijken" onPress={() => setToonLogs(true)} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>Privacy</Text>
      <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
        <Text style={{ color: t.sub, lineHeight: 20 }}>
          Je logt in op de echte inlogpagina van Magister; deze app ziet je wachtwoord nooit. Alleen een inlogtoken wordt versleuteld
          op je telefoon bewaard. Zodat de app ook werkt als Magister plat ligt, staat er een kopie van je rooster (deze en
          volgende week), cijfers en afwezigheid in de afgeschermde opslag van de app; bij uitloggen wordt die gewist. De app praat rechtstreeks met {schoolHost}, zonder server ertussen, en kan in Magister alleen
          lezen, niets wijzigen. Voor de updatecheck wordt alleen het nieuwste versienummer bij GitHub opgevraagd. Tik je op
          Vertaal, dan gaat alleen die huiswerktekst naar Google Translate; verder niets over jou.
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

function MeldingenKaart({ t }: { t: Theme }) {
  const [inst, setInst] = useState<MeldInstellingen | null>(null);
  const [laatst, setLaatst] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');

  useEffect(() => {
    leesInstellingen().then(setInst);
    laatsteControle().then(setLaatst);
  }, []);

  const wijzig = async (nieuw: MeldInstellingen) => {
    setMelding('');
    const aanGezet = (nieuw.uitval && !inst?.uitval) || (nieuw.cijfers && !inst?.cijfers);
    if (aanGezet && !(await vraagToestemming())) {
      setMelding('Je hebt meldingen voor Schoolzaken uitgezet. Zet ze aan in de Android-instellingen van de app.');
      return;
    }
    setInst(nieuw);
    setBezig(true);
    try {
      await zetInstellingen(nieuw);
    } catch (e: any) {
      log(`Meldingen instellen mislukt: ${e?.message ?? e}`, true);
      setMelding('Er ging iets mis, kijk in de logs.');
    } finally {
      setBezig(false);
      setLaatst(await laatsteControle());
    }
  };

  if (!inst) return <ActivityIndicator color={t.accent} />;
  const kaart = [styles.card, { backgroundColor: t.card, borderColor: t.line, paddingVertical: 4 }];
  const aan = inst.uitval || inst.cijfers;

  return (
    <View style={kaart}>
      <Schakel t={t} label="Les vervalt of verandert" uitleg="Voor de komende 7 dagen" waarde={inst.uitval} onChange={(v) => wijzig({ ...inst, uitval: v })} />
      <Schakel t={t} label="Nieuw cijfer" waarde={inst.cijfers} onChange={(v) => wijzig({ ...inst, cijfers: v })} />
      {inst.cijfers && (
        <Schakel
          t={t}
          label="Cijfer in de melding tonen"
          uitleg="Uit: alleen het vak, handig als iemand meekijkt"
          waarde={inst.cijferTonen}
          onChange={(v) => wijzig({ ...inst, cijferTonen: v })}
        />
      )}
      {aan && (
        <>
          <Text style={{ color: t.sub, fontSize: 12, lineHeight: 17, paddingVertical: 8 }}>
            Android laat de app ongeveer elk kwartier kijken, met batterijbesparing soms minder vaak. Er is geen server: je telefoon vraagt
            het zelf aan Magister.
          </Text>
          <Text style={{ color: t.sub, fontSize: 12 }}>Laatst gekeken: {bezig ? 'bezig…' : laatst ?? 'nog niet'}</Text>
          <View style={[styles.row, { gap: 16 }]}>
            <Knop
              t={t}
              label="Nu controleren"
              onPress={async () => {
                setBezig(true);
                await controleer();
                setLaatst(await laatsteControle());
                setBezig(false);
              }}
            />
            <Knop t={t} label="Testmelding" onPress={() => testMelding()} />
          </View>
        </>
      )}
      {!!melding && <Text style={{ color: t.bad, paddingBottom: 8 }}>{melding}</Text>}
    </View>
  );
}

function Schakel({
  t, label, uitleg, waarde, onChange,
}: { t: Theme; label: string; uitleg?: string; waarde: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[styles.row, { paddingVertical: 8 }]}>
      <View style={styles.flex}>
        <Text style={{ color: t.text, fontWeight: '600' }}>{label}</Text>
        {!!uitleg && <Text style={{ color: t.sub, fontSize: 12 }}>{uitleg}</Text>}
      </View>
      <Switch value={waarde} onValueChange={onChange} trackColor={{ true: t.accent, false: t.line }} thumbColor={waarde ? '#FFFFFF' : t.sub} />
    </View>
  );
}

/** Theme chips with a small colour preview; the widget is redrawn in the new theme. */
function ThemaKiezer({ t }: { t: Theme }) {
  const keuze = useThema();
  const systeemDonker = useColorScheme() === 'dark';
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }]}>
      {THEMAS.map(([k, label]) => {
        const p = themaVoor(k, systeemDonker);
        const gekozen = k === keuze;
        return (
          <Pressable
            key={k}
            onPress={() => {
              zetThema(k);
              werkWidgetBij();
            }}
            style={{
              width: '31%', flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: 12,
              borderWidth: gekozen ? 2 : 1, borderColor: gekozen ? t.accent : t.line,
            }}
          >
            <View style={{ width: 44, height: 28, borderRadius: 8, backgroundColor: p.bg, borderWidth: 1, borderColor: p.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.accent }} />
              <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: p.card, borderWidth: 1, borderColor: p.line }} />
            </View>
            <Text style={{ color: gekozen ? t.accent : t.text, fontWeight: gekozen ? '700' : '500', fontSize: 13 }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
