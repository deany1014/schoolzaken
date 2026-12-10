import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, ScrollView, Share, Switch, useColorScheme, View } from 'react-native';
import { getAppInfo } from '../modules/insets';
import type { MagisterClient } from './api';
import { log, logs, logsAlsTekst, wisLogs } from './log';
import { controleer, laatsteControle, leesInstellingen, MeldInstellingen, testMelding, vraagToestemming, zetInstellingen } from './meldingen';
import { THEMAS, themaVoor, useThema, zetThema } from './thema';
import { styles, Text, Theme } from './ui';
import { kanVertalen, TaalKiezer, useVertalenAan, zetVertalenAan } from './vertaal';
import { L, locale, TAAL_KEUZES, useTaalKeuze, zetTaalKeuze } from './taal';
import { werkWidgetBij } from './widget';
import { installeer, REPO, useUpdate, zoekUpdate } from './update';

const PRIVACY = `${REPO}/blob/main/PRIVACY.md`;

export function Instellingen({
  t, client, naam, schoolHost, onClose, onLogout,
}: { t: Theme; client: MagisterClient; naam: string; schoolHost: string; onClose: () => void; onLogout: () => void }) {
  const app = getAppInfo();
  const [klas, setKlas] = useState('');
  const update = useUpdate();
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
    // Check again when opening Instellingen (only asks GitHub for the newest version number).
    zoekUpdate(true);
  }, [client]);

  const kaart = [styles.card, { backgroundColor: t.card, borderColor: t.line, paddingVertical: 4 }];

  if (toonLogs) return <LogsScherm t={t} onClose={() => setToonLogs(false)} />;
  return (
    <ScrollView contentContainerStyle={[styles.list, { gap: 0 }]}>
      <Pressable onPress={onClose} hitSlop={12} style={{ marginBottom: 8 }}>
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 15 }}>‹ {L('Terug', 'Back')}</Text>
      </Pressable>
      <Text style={[styles.h2, { color: t.text }]}>{L('Instellingen', 'Settings')}</Text>

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Account', 'Account')}</Text>
      <View style={kaart}>
        <Rij t={t} label={L('Ingelogd als', 'Logged in as')} waarde={naam || '…'} />
        <Rij t={t} label={L('School', 'School')} waarde={schoolHost} />
        {!!klas && <Rij t={t} label={L('Klas', 'Class')} waarde={klas} />}
        <Knop t={t} label={L('Uitloggen', 'Log out')} onPress={onLogout} kleur={t.bad} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>App</Text>
      <View style={kaart}>
        <Rij t={t} label={L('Versie', 'Version')} waarde={app ? `${app.version} (build ${app.build})` : L('onbekend', 'unknown')} />
        <Rij t={t}
          label={L('Updates', 'Updates')}
          waarde={
            update.soort === 'zoeken'
              ? L('Controleren…', 'Checking…')
              : update.soort === 'actueel'
                ? L('Je hebt de nieuwste ✓', "You're up to date ✓")
                : update.soort === 'fout'
                  ? L('Kon niet controleren', "Couldn't check")
                  : update.soort === 'downloaden'
                    ? L(`Downloaden… ${update.procent}%`, `Downloading… ${update.procent}%`)
                    : L(`Versie ${update.release.versie} is uit!`, `Version ${update.release.versie} is out!`)
          }
        />
        {(update.soort === 'nieuw' || update.soort === 'toestemming' || update.soort === 'downloadfout') && (
          <>
            {!!update.release.apk && (
              <Knop t={t} label={L('Nu installeren', 'Install now')} onPress={() => installeer(update.release)} />
            )}
            <Knop t={t} label={L('Downloaden via GitHub', 'Download on GitHub')} onPress={() => Linking.openURL(update.release.pagina)} />
          </>
        )}
        <Knop t={t} label={L('Broncode op GitHub', 'Source code on GitHub')} onPress={() => Linking.openURL(REPO)} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Taal', 'Language')}</Text>
      <TaalKeuzeKaart t={t} />

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Thema', 'Theme')}</Text>
      <ThemaKiezer t={t} />

      {kanVertalen && (
        <>
          <Text style={[styles.sectie, { color: t.sub }]}>{L('Vertalen', 'Translate')}</Text>
          <VertaalKaart t={t} />
        </>
      )}

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Meldingen', 'Notifications')}</Text>
      <MeldingenKaart t={t} />

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Probleemoplossing', 'Troubleshooting')}</Text>
      <View style={kaart}>
        <Knop t={t} label={L('Logs bekijken', 'View logs')} onPress={() => setToonLogs(true)} />
      </View>

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Privacy', 'Privacy')}</Text>
      <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, gap: 10 }]}>
        {privacyPunten(schoolHost).map(([kop, tekst]) => (
          <View key={kop}>
            <Text style={{ color: t.text, fontWeight: '700' }}>{kop}</Text>
            <Text style={{ color: t.sub, lineHeight: 20 }}>{tekst}</Text>
          </View>
        ))}
        <Knop t={t} label={L('Volledige privacyverklaring', 'Full privacy policy')} onPress={() => Linking.openURL(PRIVACY)} />
      </View>
    </ScrollView>
  );
}

/** Short version of PRIVACY.md: [heading, text]. */
function privacyPunten(schoolHost: string): [string, string][] {
  return [
    [
      L('Geen server, geen tracking', 'No server, no tracking'),
      L(
        'De app heeft geen eigen server, geen account, geen reclame, analytics of crashrapportage. De maker van de app kan je gegevens nooit zien.',
        "The app has no server of its own, no account, no ads, analytics or crash reporting. The app's maker can never see your data.",
      ),
    ],
    [
      L('Inloggen', 'Logging in'),
      L(
        'Je logt in op de echte inlogpagina van Magister; je wachtwoord ziet de app nooit. Alleen een inlogtoken wordt versleuteld op je telefoon bewaard.',
        'You log in on the real Magister login page; the app never sees your password. Only a login token is stored, encrypted, on your phone.',
      ),
    ],
    [
      L('Op je telefoon', 'On your phone'),
      L(
        'Een kopie van je rooster, cijfers en afwezigheid staat in de afgeschermde opslag van de app, zodat alles ook werkt als Magister plat ligt. Uitloggen wist die kopie, je examenvakken en meldingen; de app verwijderen wist alles.',
        "A copy of your schedule, grades and absences is kept in the app's private storage, so everything works when Magister is down. Logging out wipes that copy, your exam subjects and notifications; uninstalling wipes everything.",
      ),
    ],
    [
      L('Waar de app mee praat', 'What the app talks to'),
      L(
        `• ${schoolHost} en accounts.magister.net: inloggen en je gegevens. In Magister kan de app alleen lezen, behalve je eigen afspraken toevoegen en verwijderen als jij dat doet.
• Google Translate: de vertaalknop staat standaard uit. Staat hij aan, dan gaat alleen de tekst waarop je Vertaal tikt naar Google. Niet je naam of school.
• GitHub: bij het opstarten het nieuwste versienummer, en de nieuwe app als je op Installeren tikt. Er gaat niets over jou mee.`,
        `• ${schoolHost} and accounts.magister.net: logging in and your data. In Magister the app can only read, except adding and deleting your own appointments when you do so.
• Google Translate: the translate button is off by default. When it's on, only the text you tap Translate on goes to Google. Not your name or school.
• GitHub: the newest version number at start-up, and the new app when you tap Install. Nothing about you is sent.`,
      ),
    ],
    [
      L('Beveiliging', 'Security'),
      L(
        'Alles gaat via HTTPS, en voor Magister en Google controleert de app ook het certificaat, zodat niemand op je netwerk kan meekijken.',
        'Everything uses HTTPS, and for Magister and Google the app also checks the certificate, so nobody on your network can listen in.',
      ),
    ],
  ];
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
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 15 }}>‹ {L('Instellingen', 'Settings')}</Text>
      </Pressable>
      <Text style={[styles.h2, { color: t.text }]}>Logs</Text>
      <Text style={{ color: t.sub, marginTop: 6, lineHeight: 20 }}>
        {L(
          'Wat de app sinds het opstarten met Magister heeft gedaan. Bevat geen cijfers, namen of inloggegevens, alleen welke gegevens zijn opgehaald en hoe die eruitzagen. Handig om mee te sturen als iets niet werkt.',
          "What the app has done with Magister since it started. Contains no grades, names or login details, only which data was fetched and what it looked like. Handy to send along when something doesn't work.",
        )}
      </Text>
      <View style={[styles.row, { marginTop: 10, gap: 16 }]}>
        <Knop t={t} label={L('Delen', 'Share')} onPress={() => Share.share({ message: logsAlsTekst() || L('(leeg)', '(empty)') })} />
        <Knop t={t} label={L('Vernieuwen', 'Refresh')} onPress={() => setRegels(logs())} />
        <Knop
          t={t}
          label={L('Wissen', 'Clear')}
          kleur={t.bad}
          onPress={() => {
            wisLogs();
            setRegels([]);
          }}
        />
      </View>
      {regels.length === 0 && <Text style={{ color: t.sub, marginTop: 12 }}>{L('Nog niks gelogd.', 'Nothing logged yet.')}</Text>}
      {[...regels].reverse().map((r, i) => (
        <View key={i} style={{ borderTopWidth: 1, borderColor: t.line, paddingVertical: 8 }}>
          <Text style={{ color: r.fout ? t.bad : t.sub, fontSize: 11 }}>{r.tijd.toLocaleTimeString(locale())}</Text>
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
      setMelding(L('Je hebt meldingen voor Schoolzaken uitgezet. Zet ze aan in de Android-instellingen van de app.', "You turned off notifications for Schoolzaken. Turn them on in the app's Android settings."));
      return;
    }
    setInst(nieuw);
    setBezig(true);
    try {
      await zetInstellingen(nieuw);
    } catch (e: any) {
      log(`Meldingen instellen mislukt: ${e?.message ?? e}`, true);
      setMelding(L('Er ging iets mis, kijk in de logs.', 'Something went wrong, check the logs.'));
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
      <Schakel t={t} label={L('Les vervalt of verandert', 'Lesson cancelled or changed')} uitleg={L('Voor de komende 7 dagen', 'For the next 7 days')} waarde={inst.uitval} onChange={(v) => wijzig({ ...inst, uitval: v })} />
      <Schakel t={t} label={L('Nieuw cijfer', 'New grade')} waarde={inst.cijfers} onChange={(v) => wijzig({ ...inst, cijfers: v })} />
      {inst.cijfers && (
        <Schakel
          t={t}
          label={L('Cijfer in de melding tonen', 'Show the grade in the notification')}
          uitleg={L('Uit: alleen het vak, handig als iemand meekijkt', 'Off: only the subject, handy when someone is looking along')}
          waarde={inst.cijferTonen}
          onChange={(v) => wijzig({ ...inst, cijferTonen: v })}
        />
      )}
      {aan && (
        <>
          <Text style={{ color: t.sub, fontSize: 12, lineHeight: 17, paddingVertical: 8 }}>
            {L(
              'Android laat de app ongeveer elk kwartier kijken, met batterijbesparing soms minder vaak. Er is geen server: je telefoon vraagt het zelf aan Magister.',
              'Android lets the app check about every 15 minutes, sometimes less often with battery saving. There is no server: your phone asks Magister itself.',
            )}
          </Text>
          <Text style={{ color: t.sub, fontSize: 12 }}>{L('Laatst gekeken:', 'Last checked:')} {bezig ? L('bezig…', 'busy…') : laatst ?? L('nog niet', 'not yet')}</Text>
          <View style={[styles.row, { gap: 16 }]}>
            <Knop
              t={t}
              label={L('Nu controleren', 'Check now')}
              onPress={async () => {
                setBezig(true);
                await controleer();
                setLaatst(await laatsteControle());
                setBezig(false);
              }}
            />
            <Knop t={t} label={L('Testmelding', 'Test notification')} onPress={() => testMelding()} />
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

/** App language: Systeem / Nederlands / English. The widget is redrawn in the new language. */
/** Translate button on/off, and the language it translates to. */
function VertaalKaart({ t }: { t: Theme }) {
  const aan = useVertalenAan();
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, gap: 10 }]}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 12 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontWeight: '600' }}>{L('Vertaalknop', 'Translate button')}</Text>
          <Text style={{ color: t.sub, lineHeight: 20 }}>
            {L(
              'Een knop bij huiswerk en lesinfo om de tekst via Google Translate te vertalen.',
              'A button on homework and lesson info to translate the text with Google Translate.',
            )}
          </Text>
        </View>
        <Switch value={aan} onValueChange={zetVertalenAan} trackColor={{ true: t.accent, false: t.line }} thumbColor={aan ? '#FFFFFF' : t.sub} />
      </View>
      {aan && (
        <>
          <Text style={{ color: t.sub, lineHeight: 20 }}>{L('Vertalen naar:', 'Translate to:')}</Text>
          <TaalKiezer t={t} />
        </>
      )}
    </View>
  );
}

export function TaalKeuzeKaart({ t }: { t: Theme }) {
  const keuze = useTaalKeuze();
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }]}>
      {TAAL_KEUZES.map(([k, label]) => {
        const gekozen = k === keuze;
        return (
          <Pressable
            key={k}
            onPress={() => {
              zetTaalKeuze(k);
              werkWidgetBij();
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: gekozen }}
            style={{
              flexGrow: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12,
              borderWidth: gekozen ? 2 : 1, borderColor: gekozen ? t.accent : t.line,
            }}
          >
            <Text style={{ color: gekozen ? t.accent : t.text, fontWeight: gekozen ? '700' : '500', fontSize: 13 }}>{L(label, THEMA_EN[label] ?? label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const THEMA_EN: Record<string, string> = { Systeem: 'System', Wit: 'White', Zwart: 'Black' };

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
            <Text style={{ color: gekozen ? t.accent : t.text, fontWeight: gekozen ? '700' : '500', fontSize: 13 }}>{L(label, THEMA_EN[label] ?? label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
