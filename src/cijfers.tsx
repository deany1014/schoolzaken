import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Modal, PanResponder, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useInsets } from './insets';
import { Cijfer, cijferGetal, OverzichtCijfer } from './api';
import { L, locale } from './taal';
import { fmt, Leeg, Segment, styles, TabProps, Text, TextInput, Theme, useLoad } from './ui';

export function CijfersTab(p: TabProps) {
  const [modus, setModus] = useState<'laatste' | 'overzicht'>('laatste');
  const [vak, setVak] = useState<VakRij | null>(null);
  const tabelOpen = modus === 'overzicht' && !vak;

  // Used by the table and by the bar chart above the latest grades; kept while you look at a subject.
  const overzicht = useLoad(() => p.client.cijferOverzicht(), p.handle, [p.client]);
  const jaar = useLoad(() => p.client.aanmelding(), p.handle, [p.client]);
  const ditJaar = useMemo(
    () => (overzicht.data && jaar.data ? overzicht.data.filter((c) => c.aanmeldingId === jaar.data?.id) : null),
    [overzicht.data, jaar.data],
  );

  // Table in landscape, everything else upright.
  useEffect(() => {
    ScreenOrientation.lockAsync(
      tabelOpen ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP,
    ).catch(() => {});
  }, [tabelOpen]);
  useEffect(
    () => () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    },
    [],
  );

  return (
    <View style={styles.flex}>
      {vak ? (
        <VakDetail {...p} vak={vak} onClose={() => setVak(null)} />
      ) : (
        <>
          <Segment
            t={p.t}
            opties={[['laatste', L('Laatste', 'Latest')], ['overzicht', L('Overzicht', 'Overview')]] as const}
            waarde={modus}
            onChange={setModus}
          />
          <Laatste
            {...p}
            ditJaar={ditJaar}
            onRefresh={() => {
              overzicht.load();
              jaar.load();
            }}
          />
        </>
      )}
      <Modal
        visible={tabelOpen}
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        supportedOrientations={['landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={() => setModus('laatste')}
      >
        <TabelScherm
          t={p.t}
          data={overzicht.data}
          loading={overzicht.loading}
          error={overzicht.error}
          onRefresh={overzicht.load}
          onVak={setVak}
          onClose={() => setModus('laatste')}
        />
      </Modal>
    </View>
  );
}

const onvoldoende = (waarde: string, voldoende: boolean | null) => {
  const n = cijferGetal(waarde);
  return voldoende === false || (n !== null && n < 5.5);
};

// ---------- laatste cijfers ----------
function Laatste({ t, client, handle, ditJaar, onRefresh }: TabProps & { ditJaar: OverzichtCijfer[] | null; onRefresh: () => void }) {
  const { data, loading, error, load } = useLoad(() => client.laatsteCijfers(), handle, [client]);
  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(c, i) => `${c.vakCode}-${c.omschrijving}-${i}`}
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => {
            load();
            onRefresh();
          }}
          tintColor={t.accent}
        />
      }
      ListHeaderComponent={ditJaar ? <Verdeling t={t} cijfers={ditJaar} /> : undefined}
      ListEmptyComponent={!loading ? <Leeg t={t} text={error || L('Nog geen cijfers', 'No grades yet')} isError={!!error} /> : undefined}
      renderItem={({ item }) => <CijferRij t={t} c={item} />}
    />
  );
}

const STAAF_H = 110;

/** Bar chart: how often you got each grade this school year, rounded to whole grades (5,5 → 6). */
function Verdeling({ t, cijfers }: { t: Theme; cijfers: OverzichtCijfer[] }) {
  const aantallen = useMemo(() => {
    const uit = Array<number>(10).fill(0);
    for (const c of cijfers) {
      // Averages are calculated by Magister, so they are not grades you got.
      if (c.berekend || c.vrijstelling) continue;
      const n = cijferGetal(c.waarde);
      if (n === null || n < 1 || n > 10) continue;
      uit[Math.round(n) - 1]++;
    }
    return uit;
  }, [cijfers]);
  const totaal = aantallen.reduce((s, n) => s + n, 0);
  if (!totaal) return null;
  const hoogste = Math.max(...aantallen);

  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>{L('Hoe vaak je elk cijfer haalde', 'How often you got each grade')}</Text>
      <Text style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
        {L(
          `Dit schooljaar · ${totaal} ${totaal === 1 ? 'cijfer' : 'cijfers'} · afgerond op hele cijfers`,
          `This school year · ${totaal} ${totaal === 1 ? 'grade' : 'grades'} · rounded to whole grades`,
        )}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginTop: 12 }}>
        {aantallen.map((n, i) => (
          <View
            key={i}
            accessible
            accessibilityLabel={L(`Cijfer ${i + 1}: ${n} keer`, `Grade ${i + 1}: ${n} times`)}
            style={{ flex: 1, alignItems: 'center' }}
          >
            <Text style={{ color: t.text, fontSize: 12, fontWeight: '700' }}>{n || ''}</Text>
            <View
              style={{
                alignSelf: 'stretch', marginTop: 2, borderTopLeftRadius: 4, borderTopRightRadius: 4,
                height: n ? Math.max(4, (n / hoogste) * STAAF_H) : 0, backgroundColor: i + 1 < 6 ? t.bad : t.accent,
              }}
            />
            <View style={{ alignSelf: 'stretch', height: 1, backgroundColor: t.line }} />
            <Text style={{ color: t.sub, fontSize: 12, marginTop: 4 }}>{i + 1}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function CijferRij({ t, c }: { t: Theme; c: Cijfer }) {
  const slecht = onvoldoende(c.waarde, c.voldoende);
  return (
    <View style={[styles.card, styles.row, { backgroundColor: t.card, borderColor: t.line }]}>
      <View style={[styles.cijfer, { backgroundColor: slecht ? t.badBg : 'transparent', borderColor: slecht ? t.bad : t.line }]}>
        <Text style={[styles.cijferText, { color: slecht ? t.bad : t.text }]}>{c.waarde || '–'}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={[styles.vak, { color: t.text }]} numberOfLines={1}>
          {c.vak}
        </Text>
        <Text style={{ color: t.sub }} numberOfLines={2}>
          {c.omschrijving}
        </Text>
        <Text style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
          {c.ingevoerdOp ? c.ingevoerdOp.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : ''}
          {c.weegfactor != null ? `  ·  ${L('weging', 'weight')} ${c.weegfactor}x` : ''}
          {!c.teltMee ? `  ·  ${L('telt niet mee', "doesn't count")}` : ''}
        </Text>
      </View>
    </View>
  );
}

// ---------- overzicht (tabel) ----------
type Kolom = { key: string; periodeNaam: string };
type VakRij = { id: string; naam: string; volg: number; cellen: Map<string, OverzichtCijfer>; alle: OverzichtCijfer[] };

const kolomKey = (c: OverzichtCijfer) => c.kolomNummer || c.kolomNaam || String(c.kolomId);
const opNummer = (a: string, b: string) => a.localeCompare(b, 'nl', { numeric: true });

function bouwTabel(items: OverzichtCijfer[]) {
  const kolommen = new Map<string, Kolom>();
  const vakken = new Map<string, VakRij>();
  for (const c of items) {
    const vakKey = c.vakCode || c.vak;
    let v = vakken.get(vakKey);
    if (!v) {
      v = { id: vakKey, naam: c.vak, volg: c.vakVolgnummer, cellen: new Map(), alle: [] };
      vakken.set(vakKey, v);
    }
    // Keep the subject row, but skip empty cells (e.g. a profielwerkstuk without a grade yet) so no empty columns appear.
    if (!c.waarde && !c.vrijstelling && !c.inhalen) continue;
    const key = kolomKey(c);
    if (!kolommen.has(key)) kolommen.set(key, { key, periodeNaam: c.periodeNaam });
    v.cellen.set(key, c);
    v.alle.push(c);
  }
  // Columns are numbered per period (100s = PTA1, 200s = PTA2, 900 = SE), so sorting by number keeps periods together.
  const k = [...kolommen.values()].sort((a, b) => opNummer(a.key, b.key));
  const v = [...vakken.values()].sort((a, b) => a.volg - b.volg || a.naam.localeCompare(b.naam, 'nl'));
  // Group consecutive columns per period for the top header row.
  const perioden: { naam: string; aantal: number }[] = [];
  k.forEach((kol, i) => {
    if (i > 0 && k[i - 1].periodeNaam === kol.periodeNaam) perioden[perioden.length - 1].aantal++;
    else perioden.push({ naam: kol.periodeNaam, aantal: 1 });
  });
  return { kolommen: k, vakken: v, perioden };
}

const CEL_B = 46;
const RIJ_H = 36;
const KOP_H = 26;
const NAAM_B = 170;

function TabelScherm({
  t, data, loading, error, onRefresh, onVak, onClose,
}: {
  t: Theme;
  data: OverzichtCijfer[] | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onVak: (v: VakRij) => void;
  onClose: () => void;
}) {
  const ins = useInsets();
  const tabel = useMemo(() => (data ? bouwTabel(data) : null), [data]);
  const lijn = { borderColor: t.line, borderBottomWidth: StyleSheet.hairlineWidth };
  // Thicker line where a new period starts, like Magister's own table.
  const periodeStart = new Set<string>();
  tabel?.kolommen.forEach((k, i) => {
    if (i > 0 && tabel.kolommen[i - 1].periodeNaam !== k.periodeNaam) periodeStart.add(k.key);
  });
  const scheiding = (key: string) => (periodeStart.has(key) ? { borderLeftWidth: 1, borderColor: t.line } : null);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.bg,
        paddingTop: Math.max(ins.top, 8),
        paddingBottom: ins.bottom,
        paddingLeft: Math.max(ins.left, 12),
        paddingRight: Math.max(ins.right, 12),
      }}
    >
      <View style={[styles.row, { paddingVertical: 6, gap: 16 }]}>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={{ color: t.accent, fontWeight: '600', fontSize: 15 }}>{'✕'} {L('Sluiten', 'Close')}</Text>
        </Pressable>
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, flex: 1 }}>{L('Cijferoverzicht', 'Grade overview')}</Text>
        <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: t.accentBg }} />
        <Text style={{ color: t.sub, fontSize: 12 }}>{L('berekend', 'calculated')}</Text>
        <Text style={{ color: t.sub, fontSize: 12 }}>{L('Tik op een vak voor de calculator', 'Tap a subject for the calculator')}</Text>
      </View>

      {!tabel || !tabel.vakken.length ? (
        loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={t.accent} />
          </View>
        ) : (
          <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={t.accent} />}>
            <Leeg t={t} text={error || L('Nog geen cijfers', 'No grades yet')} isError={!!error} />
          </ScrollView>
        )
      ) : (
        <ScrollView
          style={styles.flex}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={t.accent} />}
        >
          <View
            style={{
              flexDirection: 'row', borderWidth: 1, borderColor: t.line, borderRadius: 10,
              overflow: 'hidden', backgroundColor: t.card, marginBottom: 8,
            }}
          >
            {/* Fixed column with subject names */}
            <View style={{ width: NAAM_B, borderRightWidth: 1, borderColor: t.line }}>
              <View style={[{ height: KOP_H * 2 }, lijn]} />
              {tabel.vakken.map((v) => (
                <Pressable
                  key={v.id}
                  onPress={() => onVak(v)}
                  style={[{ height: RIJ_H, justifyContent: 'center', paddingHorizontal: 10 }, lijn]}
                >
                  <Text style={{ color: t.text, fontSize: 13 }} numberOfLines={1}>
                    {v.naam}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Scrollable grades */}
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                <View style={{ flexDirection: 'row', height: KOP_H }}>
                  {tabel.perioden.map((p, i) => (
                    <View
                      key={i}
                      style={{ width: p.aantal * CEL_B, justifyContent: 'center', borderLeftWidth: i ? 1 : 0, borderColor: t.line }}
                    >
                      <Text style={{ color: t.text, fontWeight: '700', textAlign: 'center', fontSize: 13 }} numberOfLines={1}>
                        {p.naam}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={[{ flexDirection: 'row', height: KOP_H }, lijn]}>
                  {tabel.kolommen.map((k) => (
                    <View key={k.key} style={[{ width: CEL_B, justifyContent: 'center' }, scheiding(k.key)]}>
                      <Text style={{ color: t.sub, fontSize: 11, fontWeight: '600', textAlign: 'center' }} numberOfLines={1}>
                        {k.key}
                      </Text>
                    </View>
                  ))}
                </View>
                {tabel.vakken.map((v) => (
                  <Pressable key={v.id} onPress={() => onVak(v)} style={[{ flexDirection: 'row', height: RIJ_H }, lijn]}>
                    {tabel.kolommen.map((k) => {
                      const c = v.cellen.get(k.key);
                      const slecht = c ? onvoldoende(c.waarde, c.voldoende) : false;
                      return (
                        <View
                          key={k.key}
                          style={[
                            {
                              width: CEL_B, alignItems: 'center', justifyContent: 'center',
                              backgroundColor: c?.berekend ? t.accentBg : 'transparent',
                            },
                            scheiding(k.key),
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: c?.berekend ? '800' : '500',
                              color: slecht ? t.bad : c?.teltMee === false ? t.sub : t.text,
                            }}
                          >
                            {c ? (c.vrijstelling ? L('vr', 'ex') : c.inhalen && !c.waarde ? L('inh', 'mk') : c.waarde) : ''}
                          </Text>
                        </View>
                      );
                    })}
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// ---------- vakdetail + calculator ----------
const getal = (s: string) => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function VakDetail({ t, client, handle, vak, onClose }: TabProps & { vak: VakRij; onClose: () => void }) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const sorteer = (a: OverzichtCijfer, b: OverzichtCijfer) => opNummer(kolomKey(a), kolomKey(b));
  const toetsen = useMemo(() => vak.alle.filter((c) => !c.berekend).sort(sorteer), [vak]);
  const berekend = useMemo(() => vak.alle.filter((c) => c.berekend).sort(sorteer), [vak]);

  const { data: info, loading } = useLoad(
    () => Promise.all(toetsen.map((c) => client.kolomInfo(c.kolomId, c.aanmeldingId).catch(() => null))),
    handle,
    [client, toetsen],
  );

  // Weighted average of all numeric grades that count.
  const telt = toetsen
    .map((c, i) => ({ c, n: cijferGetal(c.waarde), w: info?.[i]?.weging ?? 0 }))
    .filter((x) => x.n !== null && x.c.teltMee && !x.c.vrijstelling);
  const zonderWeging = !!info && telt.length > 0 && telt.every((x) => x.w <= 0);
  const W = telt.reduce((s, x) => s + (zonderWeging ? 1 : x.w), 0);
  const S = telt.reduce((s, x) => s + (x.n as number) * (zonderWeging ? 1 : x.w), 0);
  const gem = W > 0 ? S / W : null;

  // Until you type one, the next test gets the weight that occurs most in this subject.
  const tel = new Map<number, number>();
  telt.forEach((x) => x.w > 0 && tel.set(x.w, (tel.get(x.w) ?? 0) + 1));
  const gewoneWeging = [...tel.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 1;
  const [eigenWeging, setWeging] = useState<string | null>(null);
  const weging = eigenWeging ?? fmt(gewoneWeging, gewoneWeging % 1 ? 1 : 0);
  const [doel, setDoel] = useState(() => fmt(5.5));
  const [als, setAls] = useState('');
  const [sleept, setSleept] = useState(false);
  const w = getal(weging);
  const d = getal(doel);
  const x = getal(als);
  const nodig = w && w > 0 && d !== null ? (d * (W + w) - S) / w : null;
  const nieuw = w && w > 0 && x !== null ? (S + x * w) / (W + w) : null;

  const veld = [styles.veld, { color: t.text, borderColor: t.line, backgroundColor: t.bg }];

  return (
    <ScrollView contentContainerStyle={[styles.list, { gap: 0 }]} keyboardShouldPersistTaps="handled" scrollEnabled={!sleept}>
      <Pressable onPress={onClose} hitSlop={12} style={{ marginBottom: 8 }}>
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 15 }}>‹ {L('Cijferoverzicht', 'Grade overview')}</Text>
      </Pressable>
      <Text style={[styles.h2, { color: t.text }]}>{vak.naam}</Text>

      {berekend.length > 0 && (
        <View style={[styles.row, { flexWrap: 'wrap', marginTop: 10, gap: 8 }]}>
          {berekend.map((c) => (
            <View key={kolomKey(c)} style={{ backgroundColor: t.accentBg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: t.sub, fontSize: 11 }}>{c.periodeNaam === c.kolomKop || !c.kolomKop ? `${c.periodeNaam} · ${c.kolomNummer}` : c.kolomKop}</Text>
              <Text style={{ color: onvoldoende(c.waarde, c.voldoende) ? t.bad : t.text, fontWeight: '800', fontSize: 16 }}>
                {c.waarde || '–'}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Calculator */}
      <Text style={[styles.sectie, { color: t.sub }]}>{L('Cijfercalculator', 'Grade calculator')}</Text>
      <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, gap: 12 }]}>
        <Text style={{ color: t.text }}>
          {L('Gemiddelde nu:', 'Average now:')}{' '}
          <Text style={{ fontWeight: '800', color: gem !== null && gem < 5.5 ? t.bad : t.text }}>
            {gem !== null ? fmt(gem, 2) : loading ? '…' : '–'}
          </Text>
          {W > 0 && <Text style={{ color: t.sub }}>{`  (${L('totale weging', 'total weight')} ${fmt(W, W % 1 ? 1 : 0)})`}</Text>}
        </Text>
        {zonderWeging && (
          <Text style={{ color: t.warn, fontSize: 12 }}>{L('Je school heeft geen wegingen ingevuld, dus elk cijfer telt hier even zwaar.', "Your school hasn't filled in weights, so every grade counts the same here.")}</Text>
        )}
        <View style={styles.row}>
          <Text style={{ color: t.text, flex: 1 }}>{L('Weging van de volgende toets', 'Weight of the next test')}</Text>
          <TextInput value={weging} onChangeText={setWeging} keyboardType="decimal-pad" style={veld} />
        </View>
        <View style={[styles.hw, { borderTopColor: t.line, marginTop: 0, gap: 8 }]}>
          <View style={styles.row}>
            <Text style={{ color: t.text, flex: 1 }}>{L('Ik wil gemiddeld staan', 'I want an average of')}</Text>
            <TextInput value={doel} onChangeText={setDoel} keyboardType="decimal-pad" style={veld} />
          </View>
          {nodig !== null && gem !== null && (
            <Text style={{ color: nodig > 10 ? t.bad : nodig <= 1 ? t.good : t.text, fontSize: 15 }}>
              {nodig > 10
                ? L(`Niet meer haalbaar met één toets (je zou een ${fmt(nodig)} nodig hebben).`, `No longer possible with one test (you would need a ${fmt(nodig)}).`)
                : nodig <= 1
                  ? L('Dat haal je sowieso 🎉', "You'll make that anyway 🎉")
                  : <>{L('Je moet minimaal een ', 'You need at least a ')}<Text style={{ fontWeight: '800' }}>{fmt(Math.ceil(nodig * 10) / 10)}</Text>{L(' halen.', '.')}</>}
            </Text>
          )}
        </View>
        <View style={[styles.hw, { borderTopColor: t.line, marginTop: 0, gap: 8 }]}>
          <View style={styles.row}>
            <Text style={{ color: t.text, flex: 1 }}>{L('Als ik dit haal', 'If I get')}</Text>
            <TextInput value={als} onChangeText={setAls} placeholder={L('bv. 7', 'e.g. 7')} placeholderTextColor={t.sub} keyboardType="decimal-pad" style={veld} />
          </View>
          {nieuw !== null && (
            <Text style={{ color: t.text, fontSize: 15 }}>
              {L('Dan sta je een ', 'Then your average is ')}<Text style={{ fontWeight: '800', color: nieuw < 5.5 ? t.bad : t.text }}>{fmt(nieuw, 2)}</Text>
              {gem !== null && <Text style={{ color: t.sub }}>{`  (${nieuw >= gem ? '+' : ''}${fmt(nieuw - gem, 2)})`}</Text>}
            </Text>
          )}
          {w && w > 0 && W > 0 ? (
            <Grafiek
              t={t}
              f={(g) => (S + g * w) / (W + w)}
              cijfer={x !== null && x >= 1 && x <= 10 ? x : 5.5}
              onCijfer={(g) => setAls(fmt(g))}
              onSleep={setSleept}
            />
          ) : null}
          {w && w > 0 && W > 0 ? (
            <Text style={{ color: t.sub, fontSize: 13 }}>
              {L(
                `Met een cijfer dat ${fmt(w, w % 1 ? 1 : 0)}x meetelt, kom je tussen een ${fmt((S + w) / (W + w), 2)} en een ${fmt((S + 10 * w) / (W + w), 2)} te staan. Sleep over de grafiek om te kijken.`,
                `With a grade that counts ${fmt(w, w % 1 ? 1 : 0)}x, you end up between a ${fmt((S + w) / (W + w), 2)} and a ${fmt((S + 10 * w) / (W + w), 2)}. Drag across the chart to see.`,
              )}
            </Text>
          ) : null}
        </View>
        <Text style={{ color: t.sub, fontSize: 11 }}>
          {L(
            'Schatting op basis van de wegingen in Magister. Herkansingen en speciale rekenregels van je school kunnen het echte cijfer anders maken.',
            "Estimate based on the weights in Magister. Resits and your school's own rules can make the real grade different.",
          )}
        </Text>
      </View>

      {/* Alle toetsen */}
      <Text style={[styles.sectie, { color: t.sub }]}>{L('Cijfers', 'Grades')}</Text>
      {toetsen.length === 0 && <Text style={{ color: t.sub }}>{L('Nog geen cijfers', 'No grades yet')}</Text>}
      {toetsen.map((c, i) => {
        const nieuwePeriode = i === 0 || toetsen[i - 1].periodeNaam !== c.periodeNaam;
        const inf = info?.[i];
        const slecht = onvoldoende(c.waarde, c.voldoende);
        return (
          <View key={kolomKey(c)}>
            {nieuwePeriode && !!c.periodeNaam && (
              <Text style={[styles.dagKop, { color: t.text }]}>{c.periodeNaam}</Text>
            )}
            <View style={[styles.card, styles.row, { backgroundColor: t.card, borderColor: t.line, marginBottom: 8 }]}>
              <View style={[styles.cijfer, { width: 48, height: 48, backgroundColor: slecht ? t.badBg : 'transparent', borderColor: slecht ? t.bad : t.line }]}>
                <Text style={[styles.cijferText, { fontSize: 16, color: slecht ? t.bad : t.text }]}>{c.waarde || '–'}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={{ color: t.text, fontWeight: '600' }} numberOfLines={2}>
                  {inf?.omschrijving || c.kolomOmschrijving || `${L('Kolom', 'Column')} ${c.kolomNummer}`}
                </Text>
                <Text style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
                  {[
                    c.kolomNummer,
                    c.kolomKop && c.kolomKop !== c.periodeNaam ? c.kolomKop : '',
                    inf ? `${L('weging', 'weight')} ${fmt(inf.weging, inf.weging % 1 ? 1 : 0)}` : loading ? `${L('weging', 'weight')} …` : '',
                    c.datum ? c.datum.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '',
                    !c.teltMee ? L('telt niet mee', "doesn't count") : '',
                  ]
                    .filter(Boolean)
                    .join('  ·  ')}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

/** Line chart: grade you get (x, 1–10) → your new average (y). Drag to pick a grade. */
function Grafiek({
  t, f, cijfer, onCijfer, onSleep,
}: { t: Theme; f: (g: number) => number; cijfer: number; onCijfer: (g: number) => void; onSleep: (b: boolean) => void }) {
  const [breedte, setBreedte] = useState(0);
  const H = 150;
  const laag = f(1), hoog = f(10);
  // Zoom in on the part that matters, but keep the 5,5 line in view when it is close.
  let yMin = Math.max(1, Math.min(laag, 5.5) - 0.4);
  let yMax = Math.min(10, Math.max(hoog, laag < 6.5 ? 5.5 : hoog) + 0.4);
  if (yMax - yMin < 1) {
    const m = (yMax + yMin) / 2;
    yMin = Math.max(1, m - 0.5);
    yMax = Math.min(10, m + 0.5);
  }
  const px = (g: number) => ((g - 1) / 9) * breedte;
  const py = (v: number) => H - ((v - yMin) / (yMax - yMin)) * H;

  const kies = (lx: number) => {
    if (!breedte) return;
    const g = 1 + Math.min(1, Math.max(0, lx / breedte)) * 9;
    onCijfer(Math.round(g * 10) / 10);
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          onSleep(true);
          kies(e.nativeEvent.locationX);
        },
        onPanResponderMove: (e) => kies(e.nativeEvent.locationX),
        onPanResponderRelease: () => onSleep(false),
        onPanResponderTerminate: () => onSleep(false),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [breedte, f],
  );

  const y1 = py(laag), y2 = py(hoog);
  const lengte = Math.hypot(breedte, y2 - y1);
  const hoek = Math.atan2(y2 - y1, breedte);
  const v = f(cijfer);
  const vx = px(cijfer), vy = py(v);
  const grens = py(5.5);
  const goed = v >= 5.5;

  return (
    <View
      onLayout={(e) => setBreedte(e.nativeEvent.layout.width)}
      style={{ height: H, borderRadius: 10, overflow: 'hidden', backgroundColor: t.bg, borderWidth: 1, borderColor: t.line }}
      {...pan.panHandlers}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {/* Red zone: below a 5,5 */}
        {grens < H && (
          <View style={{ position: 'absolute', left: 0, right: 0, top: Math.max(0, grens), bottom: 0, backgroundColor: t.badBg, opacity: 0.6 }} />
        )}
        {/* Grid: one line per whole grade */}
        {breedte > 0 &&
          [2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
            <View key={g} style={{ position: 'absolute', left: px(g), top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: t.line }} />
          ))}
        {breedte > 0 && (
          <>
            <View
              style={{
                position: 'absolute', height: 2, width: lengte, backgroundColor: t.accent,
                left: breedte / 2 - lengte / 2, top: (y1 + y2) / 2 - 1, transform: [{ rotate: `${hoek}rad` }],
              }}
            />
            <View style={{ position: 'absolute', left: vx - 6, top: vy - 6, width: 12, height: 12, borderRadius: 6, backgroundColor: t.accent, borderWidth: 2, borderColor: t.card }} />
            <View
              style={{
                position: 'absolute', top: vy > 40 ? vy - 36 : vy + 12,
                left: Math.min(Math.max(vx - 55, 4), breedte - 114), width: 110, alignItems: 'center',
              }}
            >
              <Text style={{ backgroundColor: t.card, color: goed ? t.good : t.bad, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: t.line }}>
                {fmt(cijfer)} → {fmt(v, 2)}
              </Text>
            </View>
            <Text style={{ position: 'absolute', left: 4, bottom: 2, color: t.sub, fontSize: 10 }}>1</Text>
            <Text style={{ position: 'absolute', right: 4, bottom: 2, color: t.sub, fontSize: 10 }}>10</Text>
          </>
        )}
      </View>
    </View>
  );
}
