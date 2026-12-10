import type React from 'react';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ImageBackground,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import { useInsets } from './src/insets';
import { lastSchool, login, logout, normalizeSchool, restoreSession, schoolExists, Session } from './src/auth';
import { infoLabel, Les, MagisterClient, SessionExpired } from './src/api';
import { L, locale, useTaalKeuze } from './src/taal';
import { CijfersTab } from './src/cijfers';
import { AfwezigheidTab } from './src/afwezigheid';
import { Instellingen, TaalKeuzeKaart } from './src/instellingen';
import { RoosterTab } from './src/rooster';
import { themaVoor, useThema } from './src/thema';
import { ExamenTab } from './src/examenscherm';
import { wisExamen } from './src/examen';
import { Menu, MenuItem } from './src/menu';
import * as Notifications from 'expo-notifications';
import { meldingenUit } from './src/meldingen';
import { wisCache } from './src/cache';
import { werkWidgetBij } from './src/widget';
import { UpdateBalk } from './src/update';
import { useVertaling } from './src/vertaal';
import { Begroeting } from './src/begroeting';
import {
  dagKort,
  datumLang,
  FontContext,
  Inklapbaar,
  Leeg,
  plusDagen,
  startVanDag,
  styles,
  TabProps,
  taakMoment,
  Text,
  TextInput,
  Theme,
  tijd,
  useLoad,
} from './src/ui';

export default function App() {
  const keuze = useThema();
  // Re-render everything when the app language changes.
  useTaalKeuze();
  const t = themaVoor(keuze, useColorScheme() === 'dark');
  return (
    <>
      <StatusBar style={t.donker ? 'light' : 'dark'} />
      <FontContext value={{ font: t.font, kop: t.kopFont }}>
        <Root t={t} />
      </FontContext>
    </>
  );
}

function Root({ t }: { t: Theme }) {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    restoreSession().then((s) => {
      setSession(s);
      setBooting(false);
    });
  }, []);

  const doLogout = useCallback(async () => {
    await meldingenUit().catch(() => {});
    wisCache();
    await wisExamen().catch(() => {});
    await logout();
    werkWidgetBij();
    setSession(null);
  }, []);

  if (booting) {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={t.accent} />
      </View>
    );
  }
  if (!session) return <LoginScreen t={t} onLogin={setSession} />;
  return <Main t={t} session={session} onLogout={doLogout} />;
}

/** Full screen that stays clear of the status bar and navigation bar. */
function Screen({ t, children }: { t: Theme; children: React.ReactNode }) {
  const { top, bottom } = useInsets();
  const stijl = [styles.flex, { backgroundColor: t.bg, paddingTop: top, paddingBottom: bottom }];
  if (t.achtergrond !== null) {
    // Full-screen picture (GTA VI theme), a little darker so light text stays readable.
    return (
      <ImageBackground source={t.achtergrond} resizeMode="cover" style={stijl}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(23,13,43,0.25)' }]} />
        {children}
      </ImageBackground>
    );
  }
  if (t.textuur !== null) {
    // Tiled background picture (Minecraft theme).
    return (
      <ImageBackground source={t.textuur} resizeMode="repeat" style={stijl}>
        {children}
      </ImageBackground>
    );
  }
  return <View style={stijl}>{children}</View>;
}

// ---------- inloggen ----------
function LoginScreen({ t, onLogin }: { t: Theme; onLogin: (s: Session) => void }) {
  const [school, setSchool] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    lastSchool().then((h) => h && setSchool(h.replace('.magister.net', '')));
  }, []);

  const go = async () => {
    setError('');
    const host = normalizeSchool(school);
    if (!host) return setError(L('Vul de naam van je school in zoals in de Magister-URL, bv. "mijnschool".', "Enter your school's name as in the Magister URL, e.g. \"myschool\"."));
    setBusy(true);
    try {
      if (!(await schoolExists(host))) throw new Error(L(`${host} bestaat niet. Klopt de schoolnaam?`, `${host} doesn't exist. Is the school name right?`));
      onLogin(await login(host));
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen t={t}>
      <ScrollView contentContainerStyle={styles.loginWrap} keyboardShouldPersistTaps="handled">
        <Text style={[styles.h1, { color: t.text }]}>Schoolzaken</Text>
        <Text style={[styles.p, { color: t.sub }]}>{L('Rooster, huiswerk en cijfers uit Magister, maar dan snel.', 'Schedule, homework and grades from Magister, but fast.')}</Text>

        <Text style={[styles.label, { color: t.text }]}>{L('Taal', 'Language')}</Text>
        <TaalKeuzeKaart t={t} />

        <Text style={[styles.label, { color: t.text }]}>{L('Je school', 'Your school')}</Text>
        <View style={[styles.inputRow, { backgroundColor: t.card, borderColor: t.line }]}>
          <TextInput
            value={school}
            onChangeText={setSchool}
            placeholder={L('mijnschool', 'myschool')}
            placeholderTextColor={t.sub}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={go}
            style={[styles.input, { color: t.text }]}
          />
          <Text style={{ color: t.sub, fontSize: 16 }}>.magister.net</Text>
        </View>

        <Pressable
          onPress={go}
          disabled={busy}
          style={({ pressed }) => [styles.button, { backgroundColor: t.accent, opacity: pressed || busy ? 0.7 : 1 }]}
        >
          {busy ? (
            <ActivityIndicator color={t.accentText} />
          ) : (
            <Text style={[styles.buttonText, { color: t.accentText }]}>{L('Inloggen via Magister', 'Log in with Magister')}</Text>
          )}
        </Pressable>
        {!!error && <Text style={[styles.error, { color: t.bad }]}>{error}</Text>}

        <View style={[styles.note, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.noteTitle, { color: t.text }]}>🔒 {L('Je wachtwoord blijft bij Magister', 'Your password stays with Magister')}</Text>
          <Text style={[styles.noteText, { color: t.sub }]}>
            {L(
              'Je logt in op de echte inlogpagina van Magister (accounts.magister.net), in je eigen browser. Deze app krijgt je gebruikersnaam en wachtwoord nooit te zien, alleen een inlogtoken. Dat token blijft versleuteld op je telefoon. Er is geen server tussen jou en Magister.',
              'You log in on the real Magister login page (accounts.magister.net), in your own browser. This app never sees your username and password, only a login token. That token stays encrypted on your phone. There is no server between you and Magister.',
            )}
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

// ---------- hoofdscherm met tabs ----------
type Tab = 'rooster' | 'huiswerk' | 'cijfers' | 'afwezig' | 'examen';
const menu = (): MenuItem<Tab | 'instellingen'>[] => [
  { key: 'rooster', icoon: '📅', label: L('Rooster', 'Schedule') },
  { key: 'huiswerk', icoon: '📚', label: L('Huiswerk', 'Homework') },
  { key: 'cijfers', icoon: '📈', label: L('Cijfers', 'Grades') },
  { key: 'afwezig', icoon: '🕒', label: L('Afwezigheid', 'Absences') },
  { key: 'examen', icoon: '🎓', label: L('Examen', 'Exams') },
  { key: 'instellingen', icoon: '⚙️', label: L('Instellingen', 'Settings'), scheiding: true },
];

function Main({ t, session, onLogout }: { t: Theme; session: Session; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('rooster');
  const [naam, setNaam] = useState('');
  const [instellingen, setInstellingen] = useState(false);
  const client = useMemo(() => new MagisterClient(session, () => {}), [session]);
  const [verouderd, setVerouderd] = useState<number | null>(null);
  useEffect(() => client.onVerouderd(setVerouderd), [client]);

  // Verlopen sessie → terug naar inloggen.
  const handle = useCallback(
    (e: unknown): string => {
      if (e instanceof SessionExpired) {
        onLogout();
        return '';
      }
      return (e as any)?.message ?? String(e);
    },
    [onLogout],
  );

  useEffect(() => {
    // Stored name first, so the header is never empty; then the live one.
    client.naamUitCache().then((n) => n && setNaam((huidig) => huidig || n));
    client.naam().then(setNaam).catch(handle);
  }, [client, handle]);

  // Tapping a notification opens the matching screen.
  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      const doel = r?.notification.request.content.data?.tab;
      if (doel === 'rooster' || doel === 'cijfers') {
        setTab(doel);
        setInstellingen(false);
      }
    };
    Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  return (
    <Screen t={t}>
      <View style={styles.flex}>
        <View style={styles.header}>
          <Begroeting t={t} naam={naam} />
        </View>
        <UpdateBalk t={t} />
        {verouderd != null && (
          <View style={{ marginHorizontal: 16, marginBottom: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: t.warnBg }}>
            <Text style={{ color: t.warn, fontWeight: '600' }}>
              {L(
                `Magister is niet bereikbaar · je ziet gegevens van ${opgeslagenOp(verouderd)}`,
                `Magister can't be reached · showing data from ${opgeslagenOp(verouderd)}`,
              )}
            </Text>
          </View>
        )}

        <View style={styles.flex}>
          {instellingen ? (
            <Instellingen
              t={t}
              client={client}
              naam={naam}
              schoolHost={session.schoolHost}
              onClose={() => setInstellingen(false)}
              onLogout={onLogout}
            />
          ) : (
            <>
              {tab === 'rooster' && <RoosterTab t={t} client={client} handle={handle} />}
              {tab === 'huiswerk' && <HuiswerkTab t={t} client={client} handle={handle} />}
              {tab === 'cijfers' && <CijfersTab t={t} client={client} handle={handle} />}
              {tab === 'afwezig' && <AfwezigheidTab t={t} client={client} handle={handle} />}
              {tab === 'examen' && <ExamenTab t={t} client={client} handle={handle} />}
            </>
          )}
        </View>

        <Menu
          t={t}
          items={menu()}
          actief={instellingen ? 'instellingen' : tab}
          onKies={(k) => {
            if (k === 'instellingen') return setInstellingen(true);
            setTab(k);
            setInstellingen(false);
          }}
        />
      </View>
    </Screen>
  );
}

function opgeslagenOp(ms: number): string {
  const d = new Date(ms);
  const vandaag = new Date().toDateString() === d.toDateString();
  const uur = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return vandaag ? `${L('vandaag', 'today')} ${uur}` : `${d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })} ${uur}`;
}

// ---------- huiswerk ----------
/** Homework text on a card: collapsible, with a button to translate it. */
function HuiswerkTekst({ t, tekst }: { t: Theme; tekst: string }) {
  const vertaling = useVertaling(t, tekst);
  return (
    <>
      <Inklapbaar t={t} text={vertaling.tekst} regels={6} />
      {vertaling.knop && <View style={{ marginTop: 6 }}>{vertaling.knop}</View>}
    </>
  );
}

function HuiswerkTab({ t, client, handle }: TabProps) {
  const { data, loading, error, load } = useLoad(
    async () => {
      const van = startVanDag(new Date());
      const lessen = await client.afspraken(van, plusDagen(van, 21));
      return lessen.filter((l) => l.infoType > 0 && l.huiswerk && !l.vervallen);
    },
    handle,
    [client],
  );

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(l) => String(l.id)}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.accent} />}
      ListHeaderComponent={<Text style={[styles.sectionNote, { color: t.sub }]}>{L('Komende 3 weken', 'Next 3 weeks')}</Text>}
      ListEmptyComponent={!loading ? <Leeg t={t} text={error || L('Geen huiswerk gevonden 🎉', 'No homework found 🎉')} isError={!!error} /> : undefined}
      renderItem={({ item, index }) => {
        const prev = data?.[index - 1];
        const nieuweDag = !prev || startVanDag(prev.start).getTime() !== startVanDag(item.start).getTime();
        const toets = item.infoType >= 2 && item.infoType <= 5;
        return (
          <View>
            {nieuweDag && <Text style={[styles.dagKop, { color: t.text }]}>{datumLang(item.start)}</Text>}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: t.card,
                  borderColor: toets ? t.bad : t.line,
                  opacity: item.afgerond ? 0.6 : 1,
                },
              ]}
            >
              <View style={styles.row}>
                <Text style={[styles.vak, { color: t.text }]} numberOfLines={1}>
                  {item.vak}
                </Text>
                <Text
                  style={[
                    styles.badge,
                    {
                      backgroundColor: toets ? t.badBg : 'transparent',
                      color: toets ? t.bad : t.accent,
                    },
                  ]}
                >
                  {infoLabel(item.infoType)}
                  {item.afgerond ? ' ✓' : ''}
                </Text>
              </View>
              <Text style={{ color: t.sub, marginTop: 2, marginBottom: 6 }}>
                {dagKort(item.start.getDay())} · {item.lesuur ? L(`${item.lesuur}e uur`, `period ${item.lesuur}`) : tijd(item.start)}
              </Text>
              {!!taakMoment(item) && <Text style={{ color: t.sub, fontSize: 12, marginTop: -4, marginBottom: 6 }}>{taakMoment(item)}</Text>}
              <HuiswerkTekst t={t} tekst={item.huiswerk} />
            </View>
          </View>
        );
      }}
    />
  );
}
