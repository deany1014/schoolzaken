import { useMemo } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Absentie } from './api';
import { datumLang, Leeg, startVanDag, styles, TabProps, Theme, useLoad } from './ui';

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
    for (const a of data ?? []) m.set(a.soort || 'Overig', (m.get(a.soort || 'Overig') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);
  const ongeoorloofd = (data ?? []).filter((a) => !a.geoorloofd).length;

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(a) => String(a.id)}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.accent} />}
      ListHeaderComponent={
        data && data.length > 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={[styles.sectionNote, { color: t.sub }]}>Dit schooljaar</Text>
            <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
              {totalen.map(([soort, n]) => (
                <View key={soort} style={{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>{n}</Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{soort}</Text>
                </View>
              ))}
              <View style={{ backgroundColor: ongeoorloofd ? t.badBg : t.goodBg, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: ongeoorloofd ? t.bad : t.good, fontSize: 20, fontWeight: '800' }}>{ongeoorloofd}</Text>
                <Text style={{ color: ongeoorloofd ? t.bad : t.good, fontSize: 12 }}>Ongeoorloofd</Text>
              </View>
            </View>
          </View>
        ) : undefined
      }
      ListEmptyComponent={!loading ? <Leeg t={t} text={error || 'Niks geregistreerd dit schooljaar 🎉'} isError={!!error} /> : undefined}
      renderItem={({ item, index }) => {
        const prev = data?.[index - 1];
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

function AbsentieKaart({ t, a }: { t: Theme; a: Absentie }) {
  return (
    <View style={[styles.card, styles.row, { backgroundColor: t.card, borderColor: t.line }]}>
      <View style={[styles.uur, { borderColor: t.line }]}>
        <Text style={[styles.uurNum, { color: t.text }]}>{a.lesuur || '·'}</Text>
      </View>
      <View style={styles.flex}>
        <View style={styles.row}>
          <Text style={[styles.vak, { color: t.text }]} numberOfLines={1}>
            {a.vak || 'Les'}
          </Text>
          <Text
            style={[
              styles.badge,
              { backgroundColor: a.geoorloofd ? t.goodBg : t.badBg, color: a.geoorloofd ? t.good : t.bad },
            ]}
          >
            {a.geoorloofd ? 'Geoorloofd' : 'Ongeoorloofd'}
          </Text>
        </View>
        <Text style={{ color: t.sub, marginTop: 2 }}>{a.soort || a.code}</Text>
      </View>
    </View>
  );
}
