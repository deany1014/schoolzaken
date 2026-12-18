import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Absentie } from './api';
import { L } from './taal';
import { datumLang, Leeg, startVanDag, styles, TabProps, Text, Theme, useLoad } from './ui';

/** Common absence types from Magister in English; anything else is shown as the school wrote it. */
const SOORT_EN: Record<string, string> = {
  absent: 'Absent',
  ziek: 'Sick',
  'te laat': 'Late',
  verwijderd: 'Sent out of class',
  'uit de les verwijderd': 'Sent out of class',
  'huiswerk vergeten': 'Forgot homework',
  'boeken vergeten': 'Forgot books',
  'materiaal vergeten': 'Forgot materials',
  'medisch bezoek': 'Medical appointment',
  'bijzonder verlof': 'Special leave',
  verlof: 'Leave',
  overig: 'Other',
};
const ONGEOORLOOFD = '#ongeoorloofd';
const soortTekst = (s: string) => L(s, SOORT_EN[s.trim().toLowerCase()] ?? s);
const soortVan = (a: Absentie) => soortTekst(a.soort || 'Overig');

export function AfwezigheidTab({ t, client, handle }: TabProps) {
  const { data, loading, error, load } = useLoad(
    async () => {
      const a = await client.aanmelding().catch(() => null);
      const nu = new Date();
      // Whole school year; fall back to the last 12 months.
      const van = a && a.begin.getTime() < nu.getTime() ? a.begin : new Date(nu.getFullYear() - 1, nu.getMonth(), nu.getDate());
      return client.absenties(van, nu);
    },
    handle,
    [client],
  );

  const totalen = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of data ?? []) m.set(soortVan(a), (m.get(soortVan(a)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);
  const ongeoorloofd = (data ?? []).filter((a) => !a.geoorloofd).length;

  // Tap a total to see only those; tap it again for everything.
  const [gekozen, setGekozen] = useState<string | null>(null);
  const past = (a: Absentie) => (gekozen === ONGEOORLOOFD ? !a.geoorloofd : soortVan(a) === gekozen);
  // After a refresh the chosen kind may be gone: then show everything again.
  const filter = gekozen !== null && (data ?? []).some(past) ? gekozen : null;
  const zichtbaar = filter === null ? (data ?? []) : (data ?? []).filter(past);
  const kies = (key: string) => setGekozen(filter === key ? null : key);

  return (
    <FlatList
      data={zichtbaar}
      keyExtractor={(a) => String(a.id)}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.accent} />}
      ListHeaderComponent={
        data && data.length > 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={[styles.sectionNote, { color: t.sub }]}>
              {filter === null
                ? L('Dit schooljaar · tik op een vakje om te filteren', 'This school year · tap a box to filter')
                : L('Dit schooljaar · tik nog een keer om alles te zien', 'This school year · tap again to see everything')}
            </Text>
            <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
              {totalen.map(([soort, n]) => (
                <Totaal key={soort} n={n} label={soort} kleur={t.text} labelKleur={t.sub} achtergrond={t.card} rand={t.line}
                  accent={t.accent} gekozen={filter === soort} gedimd={filter !== null && filter !== soort} onPress={() => kies(soort)} />
              ))}
              <Totaal n={ongeoorloofd} label={L('Ongeoorloofd', 'Unexcused')} kleur={ongeoorloofd ? t.bad : t.good}
                labelKleur={ongeoorloofd ? t.bad : t.good} achtergrond={ongeoorloofd ? t.badBg : t.goodBg} rand="transparent"
                accent={t.accent} gekozen={filter === ONGEOORLOOFD} gedimd={filter !== null && filter !== ONGEOORLOOFD}
                onPress={ongeoorloofd ? () => kies(ONGEOORLOOFD) : undefined} />
            </View>
          </View>
        ) : undefined
      }
      ListEmptyComponent={!loading ? <Leeg t={t} text={error || L('Niks geregistreerd dit schooljaar 🎉', 'Nothing recorded this school year 🎉')} isError={!!error} /> : undefined}
      renderItem={({ item, index }) => {
        const prev = zichtbaar[index - 1];
        const nieuweDag = !prev || startVanDag(prev.start).getTime() !== startVanDag(item.start).getTime();
        return (
          <View>
            {nieuweDag && <Text style={[styles.dagKop, { color: t.text }]}>{datumLang(item.start)}</Text>}
            <AbsentieKaart t={t} a={item} />
          </View>
        );
      }}
    />
  );
}

/** A total at the top that doubles as a filter button. */
function Totaal({
  n, label, kleur, labelKleur, achtergrond, rand, accent, gekozen, gedimd, onPress,
}: {
  n: number; label: string; kleur: string; labelKleur: string; achtergrond: string; rand: string; accent: string;
  gekozen: boolean; gedimd: boolean; onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: gekozen, disabled: !onPress }}
      style={{
        backgroundColor: achtergrond, borderColor: gekozen ? accent : rand, borderWidth: 2, borderRadius: 12,
        paddingHorizontal: 12, paddingVertical: 8, opacity: gedimd ? 0.5 : 1,
      }}
    >
      <Text style={{ color: kleur, fontSize: 20, fontWeight: '800' }}>{n}</Text>
      <Text style={{ color: labelKleur, fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}

function AbsentieKaart({ t, a }: { t: Theme; a: Absentie }) {
  return (
    <View style={[styles.card, styles.row, { backgroundColor: t.card, borderColor: t.line }]}>
      <View style={[styles.uur, { borderColor: t.line }]}>
        <Text style={[styles.uurNum, { color: t.text }]}>{a.lesuur || '·'}</Text>
      </View>
      <View style={styles.flex}>
        <View style={styles.row}>
          <Text style={[styles.vak, { color: t.text }]} numberOfLines={1}>
            {a.vak || L('Les', 'Lesson')}
          </Text>
          <Text
            style={[
              styles.badge,
              { backgroundColor: a.geoorloofd ? t.goodBg : t.badBg, color: a.geoorloofd ? t.good : t.bad },
            ]}
          >
            {a.geoorloofd ? L('Geoorloofd', 'Excused') : L('Ongeoorloofd', 'Unexcused')}
          </Text>
        </View>
        <Text style={{ color: t.sub, marginTop: 2 }}>{a.soort ? soortTekst(a.soort) : a.code}</Text>
      </View>
    </View>
  );
}
