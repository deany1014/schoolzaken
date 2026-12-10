import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Easing, FlatList, Linking, Modal, PanResponder, Pressable, RefreshControl, ScrollView,
  useWindowDimensions, View,
} from 'react-native';
import { AfspraakFormulier, PlusKnop } from './afspraak';
import { infoLabel, Les, MagisterClient } from './api';
import { dagRijen, tussenuurTekst, uitvalTekst } from './dag';
import { log } from './log';
import { useInsets } from './insets';
import { L, locale } from './taal';
import { useVertaling } from './vertaal';
import { dagKort, datumLang, laatIngepland, LAAT_SCHOOLDAGEN, Leeg, taakMoment, plusDagen, startVanDag, styles, TabProps, Text, Theme, tijd, useLoad } from './ui';

const maandagVan = (d: Date) => plusDagen(startVanDag(d), -((d.getDay() + 6) % 7));
const zelfdeDag = (a: Date, b: Date) => startVanDag(a).getTime() === startVanDag(b).getTime();

/** ISO week number. */
function weekNummer(d: Date) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  const jan1 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x.getTime() - jan1.getTime()) / 86400000 + 1) / 7);
}

/** True while a day-change animation runs (one Rooster screen at a time, so module level is fine). */
let schuifBezig = false;
const zetSchuifBezig = (v: boolean) => {
  schuifBezig = v;
};

const isToets = (les: Les) => les.infoType >= 2 && les.infoType <= 5;

export function RoosterTab({ t, client, handle }: TabProps) {
  const [dag, setDag] = useState(() => {
    const d = startVanDag(new Date());
    // In the weekend, show Monday straight away.
    if (d.getDay() === 6) return plusDagen(d, 2);
    if (d.getDay() === 0) return plusDagen(d, 1);
    return d;
  });
  const [open, setOpen] = useState<Les | null>(null);
  // Moment the screen opened, to highlight the lesson that is going on now.
  const [nu] = useState(() => Date.now());
  const maandag = maandagVan(dag);
  const weekKey = maandag.getTime();

  // Load the whole week at once, so switching days is instant.
  const { data, loading, error, load } = useLoad(
    async () => {
      const lessen = await client.afspraken(maandag, plusDagen(maandag, 4));
      // When Magister is down this is the moment the stored copy was made.
      return { weekKey, lessen, bijgewerkt: client.verouderd ?? Date.now() };
    },
    handle,
    [client, weekKey],
  );
  const week = data?.weekKey === weekKey ? data.lessen : null;
  const bijgewerkt = data?.weekKey === weekKey ? data.bijgewerkt : null;
  const vandaag = startVanDag(new Date());

  const lessen = (week ?? []).filter((l) => zelfdeDag(l.start, dag));
  const rijen = dagRijen(lessen);

  // Once the school day is over, open on the next school day straight away (like the widget).
  const [gesprongen, setGesprongen] = useState(false);
  if (!gesprongen && week) {
    setGesprongen(true);
    const nogTeGaan = week.some(
      (l) => zelfdeDag(l.start, dag) && !l.vervallen && !l.eigen && !l.heleDag && l.einde.getTime() > nu,
    );
    if (zelfdeDag(dag, vandaag) && !nogTeGaan) setDag(volgendeSchooldag(dag, 1));
  }

  // ---- sliding between days ----
  const { width: breedte } = useWindowDimensions();
  const [schuif] = useState(() => new Animated.Value(0));

  /** Go to another day; the list slides out to one side and the new day slides in from the other. */
  const gaNaar = (nieuw: Date, richting: number, vanaf = 0) => {
    if (zelfdeDag(nieuw, dag) || schuifBezig) return;
    if (!richting) return setDag(nieuw);
    zetSchuifBezig(true);
    Animated.timing(schuif, {
      toValue: -richting * breedte,
      duration: Math.max(90, 180 * (1 - Math.abs(vanaf) / breedte)),
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setDag(nieuw);
      schuif.setValue(richting * breedte * 0.6);
      Animated.timing(schuif, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => {
        zetSchuifBezig(false);
      });
    });
  };
  const naarDag = (n: number, vanaf = 0) => gaNaar(volgendeSchooldag(dag, n), n, vanaf);
  const naarWeek = (n: number) => gaNaar(plusDagen(dag, 7 * n), n);
  const naarDatum = (d: Date) => gaNaar(d, Math.sign(d.getTime() - dag.getTime()));

  const terug = () => Animated.spring(schuif, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
  // Lessons follow your finger; let go past a quarter of the screen (or flick) to change day.
  const dagVeeg = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          !schuifBezig && Math.abs(g.dx) > 12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
        onPanResponderMove: (_, g) => schuif.setValue(g.dx),
        onPanResponderRelease: (_, g) => {
          const ver = Math.abs(g.dx) > breedte * 0.25 || Math.abs(g.vx) > 0.5;
          if (ver && g.dx < 0) naarDag(1, g.dx);
          else if (ver && g.dx > 0) naarDag(-1, g.dx);
          else terug();
        },
        onPanResponderTerminate: terug,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dag, breedte],
  );
  const weekVeeg = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 25 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (g.dx < -50) naarWeek(1);
          else if (g.dx > 50) naarWeek(-1);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dag, breedte],
  );

  // ---- own appointments ----
  const [nieuw, setNieuw] = useState(false);
  const [magMaken, setMagMaken] = useState(false);
  useEffect(() => {
    client.magAfsprakenMaken().then(setMagMaken);
  }, [client]);

  const dagen = [0, 1, 2, 3, 4].map((i) => plusDagen(maandag, i));
  const titel = `${L('Week', 'Week')} ${weekNummer(maandag)} · ${maandag.toLocaleDateString(locale(), { month: 'long' })}`;

  return (
    <View style={styles.flex}>
      {/* Week bar */}
      <View {...weekVeeg.panHandlers} style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
        <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 6 }]}>
          <Text style={{ color: t.sub, fontWeight: '600' }}>{titel}</Text>
          {!zelfdeDag(dag, vandaag) && (
            <Pressable onPress={() => naarDatum(vandaag.getDay() % 6 === 0 ? maandagVan(plusDagen(vandaag, 2)) : vandaag)} hitSlop={10}>
              <Text style={{ color: t.accent, fontWeight: '700' }}>{L('Vandaag', 'Today')}</Text>
            </Pressable>
          )}
        </View>
        <View style={[styles.row, { gap: 4 }]}>
          <Pressable onPress={() => naarWeek(-1)} hitSlop={8} style={{ paddingHorizontal: 4 }}>
            <Text style={{ color: t.text, fontSize: 24 }}>‹</Text>
          </Pressable>
          {dagen.map((d) => {
            const gekozen = zelfdeDag(d, dag);
            const isVandaag = zelfdeDag(d, vandaag);
            const vanDag = (week ?? []).filter((l) => zelfdeDag(l.start, d));
            const uitval = vanDag.some((l) => l.vervallen);
            const wijziging = vanDag.some((l) => l.gewijzigd);
            const toets = vanDag.some(isToets);
            return (
              <Pressable key={d.getTime()} onPress={() => naarDatum(d)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <Text style={{ color: isVandaag ? t.accent : t.sub, fontSize: 13, fontWeight: isVandaag ? '800' : '600' }}>
                  {dagKort(d.getDay())}
                </Text>
                <View
                  style={{
                    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: gekozen ? t.accent : 'transparent',
                    borderWidth: isVandaag && !gekozen ? 1.5 : 0, borderColor: t.accent,
                  }}
                >
                  <Text style={{ color: gekozen ? t.accentText : t.text, fontSize: 17, fontWeight: '700' }}>{d.getDate()}</Text>
                </View>
                {/* Small dot: red = lesson cancelled or test, orange = change */}
                <View
                  style={{
                    width: 6, height: 6, borderRadius: 3,
                    backgroundColor: uitval || toets ? t.bad : wijziging ? t.warn : 'transparent',
                  }}
                />
              </Pressable>
            );
          })}
          <Pressable onPress={() => naarWeek(1)} hitSlop={8} style={{ paddingHorizontal: 4 }}>
            <Text style={{ color: t.text, fontSize: 24 }}>›</Text>
          </Pressable>
        </View>
      </View>

      <View {...dagVeeg.panHandlers} style={[styles.flex, { borderTopWidth: 1, borderColor: t.line, overflow: 'hidden' }]}>
        <Animated.View
          style={[
            styles.flex,
            {
              transform: [{ translateX: schuif }],
              opacity: schuif.interpolate({ inputRange: [-breedte, 0, breedte], outputRange: [0.3, 1, 0.3], extrapolate: 'clamp' }),
            },
          ]}
        >
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, paddingHorizontal: 16, paddingTop: 10 }}>{datumLang(dag)}</Text>
        <FlatList
          data={week ? rijen : []}
          keyExtractor={(r, i) => (r.soort === 'les' ? String(r.les.id) : `${r.soort}-${i}`)}
          contentContainerStyle={{ padding: 12, paddingTop: 8, gap: 6, paddingBottom: 88 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={t.accent} />}
          ListFooterComponent={
            bijgewerkt !== null ? (
              <Text style={{ color: t.sub, opacity: 0.6, fontSize: 12, textAlign: 'center', marginTop: 10 }}>
                {bijgewerktTekst(bijgewerkt)}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            week || error ? <Leeg t={t} text={error || L('Geen lessen 🎉', 'No lessons 🎉')} isError={!!error} /> : undefined
          }
          renderItem={({ item }) =>
            item.soort === 'les' ? (
              <LesRij t={t} les={item.les} nu={nu} onPress={() => setOpen(item.les)} />
            ) : item.soort === 'pauze' ? (
              // A break is lighter still than a free period: just a line with the length.
              <View style={[styles.row, { paddingHorizontal: 12, paddingVertical: 1 }]}>
                <Text style={{ color: t.sub, width: 40, textAlign: 'center', fontSize: 13 }}>☕</Text>
                <Text style={{ color: t.sub, fontSize: 13 }}>{L('Pauze', 'Break')} · {item.minuten} min</Text>
                <View style={{ flex: 1, height: 1, backgroundColor: t.line, marginLeft: 10 }} />
              </View>
            ) : (
              // A free period; tap it when it comes from a cancelled lesson to see that lesson.
              <Pressable
                disabled={!item.vervallen.length}
                onPress={() => setOpen(item.vervallen[0])}
                style={[styles.row, { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: item.vervallen.length ? t.bad : t.line }]}
              >
                <Text style={{ color: t.sub, width: 40, textAlign: 'center', fontWeight: '700' }}>{tussenuurTekst(item).uur}</Text>
                <View style={styles.flex}>
                  <Text style={{ color: t.sub }}>{tussenuurTekst(item).tekst}</Text>
                  {!!item.vervallen.length && (
                    <Text style={{ color: t.bad, fontSize: 12 }} numberOfLines={1}>
                      {uitvalTekst(item.vervallen)}
                    </Text>
                  )}
                </View>
              </Pressable>
            )
          }
        />
        </Animated.View>
      </View>

      {magMaken && <PlusKnop t={t} onPress={() => setNieuw(true)} />}
      <AfspraakFormulier
        t={t}
        client={client}
        dag={dag}
        open={nieuw}
        onClose={() => setNieuw(false)}
        onGemaakt={(start) => {
          setNieuw(false);
          // Fetch again (also when the day is in this week), then show the appointment's day.
          load();
          const doel = startVanDag(start);
          if (!zelfdeDag(doel, dag)) gaNaar(doel, Math.sign(doel.getTime() - dag.getTime()));
        }}
      />
      <LesDetail
        t={t}
        client={client}
        les={open}
        onClose={() => setOpen(null)}
        onVerwijderd={() => {
          setOpen(null);
          load();
        }}
      />
    </View>
  );
}

/** n school days further (n = 1 or -1), skipping the weekend. */
function volgendeSchooldag(d: Date, n: number) {
  let x = plusDagen(d, n);
  while (x.getDay() === 0 || x.getDay() === 6) x = plusDagen(x, n > 0 ? 1 : -1);
  return x;
}

/** "Bijgewerkt om 08:12", or with the day when it's from an earlier day (offline copy). */
function bijgewerktTekst(tijdstip: number) {
  const d = new Date(tijdstip);
  const dag = zelfdeDag(d, new Date()) ? '' : ` ${d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}`;
  return L(`Bijgewerkt${dag} om ${tijd(d)}`, `Updated${dag} at ${tijd(d)}`);
}

function LesRij({ t, les, nu, onPress }: { t: Theme; les: Les; nu: number; onPress: () => void }) {
  const bezig = !les.vervallen && les.start.getTime() <= nu && nu < les.einde.getTime();
  const balk = les.vervallen ? t.bad : les.gewijzigd ? t.warn : bezig ? t.accent : les.eigen ? t.good : 'transparent';
  const heeftInfo = les.infoType > 0 && !!les.huiswerk;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: t.card, borderColor: bezig ? t.accent : t.line, borderWidth: 1, borderRadius: 12,
          paddingVertical: 9, paddingRight: 10, paddingLeft: 0, overflow: 'hidden', opacity: pressed ? 0.7 : les.vervallen ? 0.7 : 1,
        },
      ]}
    >
      <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: balk, borderRadius: 2 }} />
      <View style={[styles.uur, { borderColor: t.line, backgroundColor: t.bg }]}>
        <Text style={[styles.uurNum, { color: t.text }]}>{les.heleDag ? '·' : les.lesuur || '·'}</Text>
      </View>
      <View style={styles.flex}>
        <Text
          style={[styles.vak, { color: t.text, textDecorationLine: les.vervallen ? 'line-through' : 'none' }]}
          numberOfLines={1}
        >
          {les.vak || les.omschrijving}
        </Text>
        <Text style={{ color: t.sub, fontSize: 13 }} numberOfLines={1}>
          {les.heleDag ? L('Hele dag', 'All day') : `${tijd(les.start)} – ${tijd(les.einde)}`}
          {les.lokaal ? `  ·  ${les.lokaal}` : ''}
          {les.docent ? `  ·  ${les.docent}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {les.eigen && <Label t={t} tekst={L('Eigen', 'Own')} kleur={t.good} bg={t.goodBg} />}
        {(les.vervallen || les.gewijzigd) && (
          <Label t={t} tekst={les.vervallen ? L('Vervalt', 'Cancelled') : L('Gewijzigd', 'Changed')} kleur={les.vervallen ? t.bad : t.warn} bg={les.vervallen ? t.badBg : t.warnBg} />
        )}
        {heeftInfo && (
          <Label
            t={t}
            tekst={`${infoLabel(les.infoType)}${les.afgerond ? ' ✓' : ''}`}
            kleur={isToets(les) ? t.bad : t.accent}
            bg={isToets(les) ? t.badBg : t.accentBg}
          />
        )}
      </View>
    </Pressable>
  );
}

function Label({ tekst, kleur, bg }: { t: Theme; tekst: string; kleur: string; bg: string }) {
  return (
    <Text style={{ alignSelf: 'flex-start', fontSize: 11, fontWeight: '700', color: kleur, backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' }}>
      {tekst}
    </Text>
  );
}

/** Sheet from the bottom with everything about one lesson, including the homework. */
function LesDetail({
  t, client, les, onClose, onVerwijderd,
}: { t: Theme; client: MagisterClient; les: Les | null; onClose: () => void; onVerwijderd: () => void }) {
  const { bottom } = useInsets();
  const [verwijderen, setVerwijderen] = useState<'nee' | 'bezig' | string>('nee');
  // A different lesson opened: forget the state of the delete button.
  const [voor, setVoor] = useState(les);
  // When the homework/test was added: asked from Magister when the lesson is opened.
  const [momenten, setMomenten] = useState<{ id: number; taakToegevoegd: Date | null; taakGewijzigd: Date | null } | null>(null);
  if (voor !== les) {
    setVoor(les);
    setVerwijderen('nee');
  }
  const heeftTaak = !!les && les.infoType > 0 && !!les.huiswerk && !les.eigen;
  const lesId = les?.id;
  useEffect(() => {
    if (!heeftTaak || lesId == null) return;
    let weg = false;
    client
      .taakMomenten(lesId)
      .then((m) => !weg && setMomenten({ id: lesId, ...m }))
      .catch(() => {});
    return () => {
      weg = true;
    };
  }, [client, heeftTaak, lesId]);
  const taak = les && momenten?.id === les.id && (momenten.taakToegevoegd || momenten.taakGewijzigd) ? { ...les, ...momenten } : les;

  const vraagVerwijderen = (a: Les) =>
    Alert.alert(
      L('Afspraak verwijderen?', 'Delete appointment?'),
      L('De afspraak wordt ook uit Magister verwijderd.', 'The appointment is also removed from Magister.'),
      [
        { text: L('Annuleren', 'Cancel'), style: 'cancel' },
        {
          text: L('Verwijderen', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            setVerwijderen('bezig');
            try {
              await client.verwijderAfspraak(a.id);
              onVerwijderd();
            } catch (e: any) {
              log(`Afspraak verwijderen mislukt: ${e?.message ?? e}`, true);
              setVerwijderen(e?.message ?? L('De afspraak is niet verwijderd.', "The appointment wasn't deleted."));
            }
          },
        },
      ],
    );

  return (
    <Modal visible={!!les} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={onClose} />
      {les && (
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: bottom + 20, maxHeight: '80%' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.line, marginBottom: 14 }} />
          <View style={[styles.row, { alignItems: 'flex-start' }]}>
            <Text style={[styles.h2, { color: t.text, flex: 1, textDecorationLine: les.vervallen ? 'line-through' : 'none' }]}>
              {les.vak || les.omschrijving}
            </Text>
            {(les.vervallen || les.gewijzigd) && (
              <Label t={t} tekst={les.vervallen ? L('Vervalt', 'Cancelled') : L('Gewijzigd', 'Changed')} kleur={les.vervallen ? t.bad : t.warn} bg={les.vervallen ? t.badBg : t.warnBg} />
            )}
          </View>
          <View style={{ marginTop: 10, gap: 6 }}>
            <Regel t={t} label={L('Wanneer', 'When')} waarde={`${datumLang(les.start)}, ${les.heleDag ? L('hele dag', 'all day') : `${tijd(les.start)} – ${tijd(les.einde)}`}${les.lesuur ? L(` (${les.lesuur}e uur)`, ` (period ${les.lesuur})`) : ''}`} />
            {!!les.lokaal && <Regel t={t} label={les.eigen ? L('Locatie', 'Location') : L('Lokaal', 'Room')} waarde={les.lokaal} />}
            {!!les.docent && <Regel t={t} label={L('Docent', 'Teacher')} waarde={les.docent} />}
            {!!les.omschrijving && les.omschrijving !== les.vak && <Regel t={t} label={L('In Magister', 'In Magister')} waarde={les.omschrijving} />}
          </View>
          {les.infoType > 0 && !!les.huiswerk ? (
            <View style={[styles.hw, { borderTopColor: t.line, marginTop: 14, flexShrink: 1 }]}>
              <Label
                t={t}
                tekst={`${infoLabel(les.infoType)}${les.afgerond ? L(' ✓ afgerond', ' ✓ done') : ''}`}
                kleur={isToets(les) ? t.bad : t.accent}
                bg={isToets(les) ? t.badBg : t.accentBg}
              />
              {!!taak && !!taakMoment(taak) && <TaakMoment t={t} les={taak} />}
              <HuiswerkTekst t={t} tekst={les.huiswerk} />
            </View>
          ) : les.eigen ? (
            !!les.huiswerk && (
              <View style={[styles.hw, { borderTopColor: t.line, marginTop: 14, flexShrink: 1 }]}>
                <ScrollView style={{ flexShrink: 1 }}>
                  <TekstMetLinks t={t} tekst={les.huiswerk} />
                </ScrollView>
              </View>
            )
          ) : (
            <Text style={{ color: t.sub, marginTop: 14 }}>{L('Geen huiswerk voor deze les.', 'No homework for this lesson.')}</Text>
          )}
          {les.eigen && (
            <View style={{ marginTop: 16, gap: 6 }}>
              <Pressable
                onPress={() => vraagVerwijderen(les)}
                disabled={verwijderen === 'bezig'}
                style={({ pressed }) => [
                  styles.row,
                  { justifyContent: 'center', paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: t.bad, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                {verwijderen === 'bezig' ? (
                  <ActivityIndicator color={t.bad} />
                ) : (
                  <Text style={{ color: t.bad, fontWeight: '700' }}>{L('Afspraak verwijderen', 'Delete appointment')}</Text>
                )}
              </Pressable>
              {verwijderen !== 'nee' && verwijderen !== 'bezig' && <Text style={{ color: t.bad }}>{verwijderen}</Text>}
            </View>
          )}
        </View>
      )}
    </Modal>
  );
}

function Regel({ t, label, waarde }: { t: Theme; label: string; waarde: string }) {
  return (
    <View style={styles.row}>
      <Text style={{ color: t.sub, width: 92 }}>{label}</Text>
      <Text style={{ color: t.text, flex: 1, fontWeight: '600' }}>{waarde}</Text>
    </View>
  );
}

/** The homework in the lesson sheet, with a button to translate it. */
function HuiswerkTekst({ t, tekst }: { t: Theme; tekst: string }) {
  const vertaling = useVertaling(t, tekst);
  return (
    <>
      <ScrollView style={{ marginTop: 8, flexShrink: 1 }}>
        <TekstMetLinks t={t} tekst={vertaling.tekst} />
      </ScrollView>
      {vertaling.knop && <View style={{ marginTop: 10 }}>{vertaling.knop}</View>}
    </>
  );
}

/**
 * "Toegevoegd … · gewijzigd …". For a test that was put in Magister 5 school days or less before
 * it, the line is red and tapping it explains why.
 */
function TaakMoment({ t, les }: { t: Theme; les: Les }) {
  const laat = isToets(les) ? laatIngepland(les) : null;
  const tekst = taakMoment(les);
  if (!laat) return <Text style={{ color: t.sub, fontSize: 12, marginTop: 6 }}>{tekst}</Text>;
  const uitleg = () =>
    Alert.alert(
      L('Laat ingepland', 'Scheduled late'),
      laat === 'toegevoegd'
        ? L(
            `Deze toets is ${LAAT_SCHOOLDAGEN} schooldagen of minder van tevoren toegevoegd. De meeste scholen hebben een regel dat een toets een bepaald aantal dagen van tevoren in Magister moet staan. Controleer bij je mentor of jouw school een soortgelijke regel hanteert.`,
            `This test was added ${LAAT_SCHOOLDAGEN} school days or less in advance. Most schools have a rule that a test must be in Magister a certain number of days in advance. Check with your mentor whether your school has a similar rule.`,
          )
        : L(
            `Deze toets is ${LAAT_SCHOOLDAGEN} schooldagen of minder van tevoren gewijzigd. De meeste scholen hebben een regel dat een toets een bepaald aantal dagen van tevoren in Magister moet staan. Controleer bij je mentor of jouw school een soortgelijke regel hanteert.`,
            `This test was changed ${LAAT_SCHOOLDAGEN} school days or less in advance. Most schools have a rule that a test must be in Magister a certain number of days in advance. Check with your mentor whether your school has a similar rule.`,
          ),
    );
  return (
    <Pressable onPress={uitleg} hitSlop={8} accessibilityRole="button" accessibilityHint={L('Uitleg over laat ingeplande toetsen', 'Explains late scheduled tests')}>
      <Text style={{ color: t.bad, fontSize: 12, marginTop: 6, fontWeight: '600' }}>
        {tekst} ⓘ
      </Text>
    </Pressable>
  );
}

/** Homework text where web links can be tapped. */
function TekstMetLinks({ t, tekst }: { t: Theme; tekst: string }) {
  const delen = tekst.split(/((?:https?:\/\/|www\.|youtube\.com\/|youtu\.be\/)[^\s]+)/g);
  return (
    <Text selectable style={{ color: t.text, lineHeight: 21, fontSize: 15 }}>
      {delen.map((deel, i) =>
        i % 2 === 1 ? (
          <Text
            key={i}
            style={{ color: t.accent, textDecorationLine: 'underline' }}
            onPress={() => Linking.openURL(/^https?:/.test(deel) ? deel : `https://${deel}`)}
          >
            {deel}
          </Text>
        ) : (
          deel
        ),
      )}
    </Text>
  );
}
