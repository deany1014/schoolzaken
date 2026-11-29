import type React from 'react';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, useColorScheme, View } from 'react-native';
import { useInsets } from './src/insets';
import { lastSchool, login, logout, normalizeSchool, restoreSession, schoolExists, Session } from './src/auth';
import { INFO_LABEL, Les, MagisterClient, SessionExpired } from './src/api';
import { CijfersTab } from './src/cijfers';
import { AfwezigheidTab } from './src/afwezigheid';
import { Instellingen } from './src/instellingen';
import { DAGEN, dark, datumLang, Inklapbaar, Leeg, light, plusDagen, startVanDag, styles, TabProps, Theme, tijd, useLoad } from './src/ui';

export default function App() {
  const t = useColorScheme() === 'dark' ? dark : light;
  return (
    <>
      <StatusBar style={t === dark ? 'light' : 'dark'} />
      <Root t={t} />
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
    await logout();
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
  return <View style={[styles.flex, { backgroundColor: t.bg, paddingTop: top, paddingBottom: bottom }]}>{children}</View>;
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
    if (!host) return setError('Vul de naam van je school in zoals in de Magister-URL, bv. "mijnschool".');
    setBusy(true);
    try {
      if (!(await schoolExists(host))) throw new Error(`${host} bestaat niet. Klopt de schoolnaam?`);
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
        <Text style={[styles.p, { color: t.sub }]}>Rooster, huiswerk en cijfers uit Magister, maar dan snel.</Text>

        <Text style={[styles.label, { color: t.text }]}>Je school</Text>
        <View style={[styles.inputRow, { backgroundColor: t.card, borderColor: t.line }]}>
          <TextInput
            value={school}
            onChangeText={setSchool}
            placeholder="mijnschool"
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
            <Text style={[styles.buttonText, { color: t.accentText }]}>Inloggen via Magister</Text>
          )}
        </Pressable>
        {!!error && <Text style={[styles.error, { color: t.bad }]}>{error}</Text>}

        <View style={[styles.note, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.noteTitle, { color: t.text }]}>🔒 Je wachtwoord blijft bij Magister</Text>
          <Text style={[styles.noteText, { color: t.sub }]}>
            Je logt in op de echte inlogpagina van Magister (accounts.magister.net), in je eigen browser. Deze app krijgt je
            gebruikersnaam en wachtwoord nooit te zien, alleen een inlogtoken. Dat token blijft versleuteld op je telefoon. Er
            is geen server tussen jou en Magister.
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

// ---------- hoofdscherm met tabs ----------
type Tab = 'rooster' | 'huiswerk' | 'cijfers' | 'afwezig';
const TABS = [
  ['rooster', '📅', 'Rooster'],
  ['huiswerk', '📚', 'Huiswerk'],
  ['cijfers', '📈', 'Cijfers'],
  ['afwezig', '🕒', 'Afwezig'],
] as const;

function Main({ t, session, onLogout }: { t: Theme; session: Session; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('rooster');
  const [naam, setNaam] = useState('');
  const [instellingen, setInstellingen] = useState(false);
  const client = useMemo(() => new MagisterClient(session, () => {}), [session]);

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
    client.naam().then(setNaam).catch(handle);
  }, [client, handle]);

  return (
    <Screen t={t}>
      <View style={styles.header}>
        <Text style={[styles.h2, { color: t.text }]}>{naam ? `Hoi ${naam}` : ' '}</Text>
        <Pressable onPress={() => setInstellingen(true)} hitSlop={12} accessibilityLabel="Instellingen">
          <Text style={{ fontSize: 22 }}>⚙️</Text>
        </Pressable>
      </View>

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
          </>
        )}
      </View>

      <View style={[styles.tabbar, { backgroundColor: t.card, borderTopColor: t.line }]}>
        {TABS.map(([key, icon, label]) => (
          <Pressable key={key} onPress={() => { setTab(key); setInstellingen(false); }} style={styles.tabItem}>
            <Text style={{ fontSize: 20, opacity: tab === key ? 1 : 0.5 }}>{icon}</Text>
            <Text style={{ color: tab === key ? t.accent : t.sub, fontSize: 12, fontWeight: tab === key ? '700' : '500' }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

// ---------- rooster ----------
function RoosterTab({ t, client, handle }: TabProps) {
  const [dag, setDag] = useState(() => {
    const d = startVanDag(new Date());
    // In het weekend meteen maandag laten zien.
    if (d.getDay() === 6) return plusDagen(d, 2);
    if (d.getDay() === 0) return plusDagen(d, 1);
    return d;
  });
  const { data, loading, error, load } = useLoad(() => client.afspraken(dag, dag), handle, [client, dag]);

  const stap = (n: number) => {
    let d = plusDagen(dag, n);
    while (d.getDay() === 0 || d.getDay() === 6) d = plusDagen(d, n > 0 ? 1 : -1);
    setDag(d);
  };
  const isVandaag = startVanDag(new Date()).getTime() === dag.getTime();

  return (
    <View style={styles.flex}>
      <View style={styles.dayNav}>
        <Pressable onPress={() => stap(-1)} hitSlop={12} style={[styles.navBtn, { backgroundColor: t.card }]}>
          <Text style={{ color: t.text, fontSize: 20 }}>‹</Text>
        </Pressable>
        <Pressable onPress={() => setDag(startVanDag(new Date()))} style={styles.flex}>
          <Text style={[styles.dayTitle, { color: t.text }]}>{datumLang(dag)}</Text>
          <Text style={{ color: isVandaag ? t.accent : t.sub, textAlign: 'center', fontSize: 12 }}>
            {isVandaag ? 'Vandaag' : 'Tik voor vandaag'}
          </Text>
        </Pressable>
        <Pressable onPress={() => stap(1)} hitSlop={12} style={[styles.navBtn, { backgroundColor: t.card }]}>
          <Text style={{ color: t.text, fontSize: 20 }}>›</Text>
        </Pressable>
      </View>

      <FlatList
        data={data ?? []}
        keyExtractor={(l) => String(l.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.accent} />}
        ListEmptyComponent={!loading ? <Leeg t={t} text={error || 'Geen lessen 🎉'} isError={!!error} /> : undefined}
        renderItem={({ item }) => <LesKaart t={t} les={item} />}
      />
    </View>
  );
}

function LesKaart({ t, les }: { t: Theme; les: Les }) {
  const toets = les.infoType >= 2 && les.infoType <= 5;
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: t.card, borderColor: les.vervallen ? t.bad : t.line, opacity: les.vervallen ? 0.75 : 1 },
      ]}
    >
      <View style={styles.row}>
        <View style={[styles.uur, { borderColor: t.line }]}>
          <Text style={[styles.uurNum, { color: t.text }]}>{les.lesuur || '·'}</Text>
        </View>
        <View style={styles.flex}>
          <View style={styles.row}>
            <Text
              style={[styles.vak, { color: t.text, textDecorationLine: les.vervallen ? 'line-through' : 'none' }]}
              numberOfLines={1}
            >
              {les.vak || les.omschrijving}
            </Text>
            {(les.vervallen || les.gewijzigd) && (
              <Text
                style={[
                  styles.badge,
                  { backgroundColor: les.vervallen ? t.badBg : t.warnBg, color: les.vervallen ? t.bad : t.warn },
                ]}
              >
                {les.vervallen ? 'Vervalt' : 'Gewijzigd'}
              </Text>
            )}
          </View>
          <Text style={{ color: t.sub, marginTop: 2 }}>
            {les.heleDag ? 'Hele dag' : `${tijd(les.start)} – ${tijd(les.einde)}`}
            {les.lokaal ? `  ·  ${les.lokaal}` : ''}
            {les.docent ? `  ·  ${les.docent}` : ''}
          </Text>
        </View>
      </View>
      {les.infoType > 0 && !!les.huiswerk && (
        <View style={[styles.hw, { borderTopColor: t.line }]}>
          <Text style={{ color: toets ? t.bad : t.accent, fontWeight: '700', fontSize: 12 }}>
            {INFO_LABEL[les.infoType] ?? 'Info'}
            {les.afgerond ? ' ✓' : ''}
          </Text>
          <Inklapbaar t={t} text={les.huiswerk} regels={3} />
        </View>
      )}
    </View>
  );
}

// ---------- huiswerk ----------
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
      ListHeaderComponent={<Text style={[styles.sectionNote, { color: t.sub }]}>Komende 3 weken</Text>}
      ListEmptyComponent={!loading ? <Leeg t={t} text={error || 'Geen huiswerk gevonden 🎉'} isError={!!error} /> : undefined}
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
                { backgroundColor: t.card, borderColor: toets ? t.bad : t.line, opacity: item.afgerond ? 0.6 : 1 },
              ]}
            >
              <View style={styles.row}>
                <Text style={[styles.vak, { color: t.text }]} numberOfLines={1}>
                  {item.vak}
                </Text>
                <Text
                  style={[styles.badge, { backgroundColor: toets ? t.badBg : 'transparent', color: toets ? t.bad : t.accent }]}
                >
                  {INFO_LABEL[item.infoType] ?? 'Info'}
                  {item.afgerond ? ' ✓' : ''}
                </Text>
              </View>
              <Text style={{ color: t.sub, marginTop: 2, marginBottom: 6 }}>
                {DAGEN[item.start.getDay()]} · {item.lesuur ? `${item.lesuur}e uur` : tijd(item.start)}
              </Text>
              <Inklapbaar t={t} text={item.huiswerk} regels={6} />
            </View>
          </View>
        );
      }}
    />
  );
}
