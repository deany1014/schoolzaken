import { useMemo, useState } from 'react';
import { FlatList, Linking, Modal, PanResponder, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { infoLabel, Les } from './api';
import { dagRijen, tussenuurTekst, uitvalTekst } from './dag';
import { useInsets } from './insets';
import { L, locale } from './taal';
import { useVertaling } from './vertaal';
import { dagKort, datumLang, Leeg, plusDagen, startVanDag, styles, TabProps, Text, Theme, tijd, useLoad } from './ui';

const maandagVan = (d: Date) => plusDagen(startVanDag(d), -((d.getDay() + 6) % 7));
const zelfdeDag = (a: Date, b: Date) => startVanDag(a).getTime() === startVanDag(b).getTime();

/** ISO week number. */
function weekNummer(d: Date) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  const jan1 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x.getTime() - jan1.getTime()) / 86400000 + 1) / 7);
}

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

  const naarDag = (n: number) => {
    let d = plusDagen(dag, n);
    while (d.getDay() === 0 || d.getDay() === 6) d = plusDagen(d, n > 0 ? 1 : -1);
    setDag(d);
  };
  const naarWeek = (n: number) => setDag(plusDagen(dag, 7 * n));

  // Swipe sideways: on the week bar = other week, on the lessons = other day.
  const veeg = (actie: (n: number) => void) =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 25 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderRelease: (_, g) => {
        if (g.dx < -50) actie(1);
        else if (g.dx > 50) actie(-1);
      },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const weekVeeg = useMemo(() => veeg(naarWeek), [dag]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dagVeeg = useMemo(() => veeg(naarDag), [dag]);

  const dagen = [0, 1, 2, 3, 4].map((i) => plusDagen(maandag, i));
  const titel = `${L('Week', 'Week')} ${weekNummer(maandag)} · ${maandag.toLocaleDateString(locale(), { month: 'long' })}`;

  return (
    <View style={styles.flex}>
      {/* Week bar */}
      <View {...weekVeeg.panHandlers} style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
        <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 6 }]}>
          <Text style={{ color: t.sub, fontWeight: '600' }}>{titel}</Text>
          {!zelfdeDag(dag, vandaag) && (
            <Pressable onPress={() => setDag(vandaag.getDay() % 6 === 0 ? maandagVan(plusDagen(vandaag, 2)) : vandaag)} hitSlop={10}>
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
              <Pressable key={d.getTime()} onPress={() => setDag(d)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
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

      <View {...dagVeeg.panHandlers} style={[styles.flex, { borderTopWidth: 1, borderColor: t.line }]}>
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
      </View>

      <LesDetail t={t} les={open} onClose={() => setOpen(null)} />
    </View>
  );
}

/** "Bijgewerkt om 08:12", or with the day when it's from an earlier day (offline copy). */
function bijgewerktTekst(tijdstip: number) {
  const d = new Date(tijdstip);
  const dag = zelfdeDag(d, new Date()) ? '' : ` ${d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}`;
  return L(`Bijgewerkt${dag} om ${tijd(d)}`, `Updated${dag} at ${tijd(d)}`);
}

function LesRij({ t, les, nu, onPress }: { t: Theme; les: Les; nu: number; onPress: () => void }) {
  const bezig = !les.vervallen && les.start.getTime() <= nu && nu < les.einde.getTime();
  const balk = les.vervallen ? t.bad : les.gewijzigd ? t.warn : bezig ? t.accent : 'transparent';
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
function LesDetail({ t, les, onClose }: { t: Theme; les: Les | null; onClose: () => void }) {
  const { bottom } = useInsets();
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
            {!!les.lokaal && <Regel t={t} label={L('Lokaal', 'Room')} waarde={les.lokaal} />}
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
              <HuiswerkTekst t={t} tekst={les.huiswerk} />
            </View>
          ) : (
            <Text style={{ color: t.sub, marginTop: 14 }}>{L('Geen huiswerk voor deze les.', 'No homework for this lesson.')}</Text>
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
