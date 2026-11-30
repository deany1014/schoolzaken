/**
 * Examen page: countdown, your CE schedule, info per subject and a pass/fail check with your
 * SE grades from Magister. Level and subjects are chosen by the user (like mijneindexamen.nl).
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Modal, Pressable, ScrollView, Switch, View } from 'react-native';
import type { OverzichtCijfer } from './api';
import {
  ALLEEN_SE,
  bepaalUitslag,
  bewaarExamen,
  eindcijfer,
  ExamenInstellingen,
  ExamenVak,
  isVmbo,
  leesCijfer,
  leesExamen,
  Moment,
  Niveau,
  NIVEAUS,
  nodigCE,
  nodigCEGemiddelde,
  seUitMagister,
  slaagZakUrl,
  VakUitslag,
} from './examen';
import { EXAMEN_JAAR, EXAMENS } from './examen-data';
import { useInsets } from './insets';
import { L, locale } from './taal';
import { dagKort, fmt, styles, TabProps, Text, TextInput, Theme } from './ui';

const DAG = 24 * 60 * 60 * 1000;
/** Short month name: "mei" / "May". */
const maand = (d: Date) => d.toLocaleDateString(locale(), { month: 'short' }).replace('.', '');
const hhmm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const datumKort = (d: Date) => `${dagKort(d.getDay())} ${d.getDate()} ${maand(d)}`;
const dagStart = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

function momentTekst(m: Moment) {
  const s = new Date(m.start);
  const e = new Date(m.eind);
  if (m.soort === 'periode')
    return `${s.getDate()} ${maand(s)} – ${e.getDate()} ${maand(e)} · ${L('datum via school', 'date set by school')}`;
  return `${hhmm(s)} – ${hhmm(e)}`;
}

type Rij = { vak: ExamenVak; moment: Moment };

/** All exam moments of the chosen subjects, in order. */
function mijnRooster(inst: ExamenInstellingen): Rij[] {
  return EXAMENS[inst.niveau]
    .filter((v) => inst.vakken.includes(v.id))
    .flatMap((vak) => vak.momenten.map((moment) => ({ vak, moment })))
    .sort((a, b) => new Date(a.moment.start).getTime() - new Date(b.moment.start).getTime());
}

export function ExamenTab({ t, client, handle }: TabProps) {
  const [inst, setInst] = useState<ExamenInstellingen | null | undefined>(undefined);
  const [kiezen, setKiezen] = useState(false);
  const [overzicht, setOverzicht] = useState<OverzichtCijfer[] | null>(null);
  const [open, setOpen] = useState<ExamenVak | null>(null);
  const [nu] = useState(() => Date.now());

  useEffect(() => {
    leesExamen().then(setInst);
  }, []);
  // SE grades for the pass/fail check (from the stored copy when Magister is down).
  useEffect(() => {
    client
      .cijferOverzicht()
      .then(setOverzicht)
      .catch((e) => {
        handle(e);
        setOverzicht([]);
      });
  }, [client, handle]);

  const wijzig = (nieuw: ExamenInstellingen) => {
    setInst(nieuw);
    bewaarExamen(nieuw).catch(() => {});
  };

  if (inst === undefined) return <ActivityIndicator color={t.accent} style={{ marginTop: 48 }} />;
  if (!inst || kiezen) {
    return (
      <Kiezen
        t={t}
        begin={inst}
        onKlaar={(n) => {
          wijzig(n);
          setKiezen(false);
        }}
        onAnnuleer={inst ? () => setKiezen(false) : undefined}
      />
    );
  }

  const rooster = mijnRooster(inst);
  return (
    <>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 96 }} keyboardShouldPersistTaps="handled">
        <AftelKaart t={t} rooster={rooster} nu={nu} />

        <View style={[styles.row, { marginTop: 16, marginBottom: 6 }]}>
          <Text style={[styles.sectie, { color: t.sub, marginTop: 0, marginBottom: 0, flex: 1 }]}>
            {L('Mijn examenrooster', 'My exam schedule')} · {NIVEAUS.find(([k]) => k === inst.niveau)?.[1]}
          </Text>
          <Pressable onPress={() => setKiezen(true)} hitSlop={8}>
            <Text style={{ color: t.accent, fontWeight: '600' }}>{L('Wijzig vakken', 'Change subjects')}</Text>
          </Pressable>
        </View>
        {rooster.length === 0 ? (
          <Text style={{ color: t.sub }}>{L('Je hebt geen vakken met een centraal examen gekozen.', "You haven't chosen any subjects with a central exam.")}</Text>
        ) : (
          <View style={{ gap: 6 }}>
            {rooster.map((r, i) => (
              <RoosterRij key={`${r.vak.id}-${i}`} t={t} rij={r} nu={nu} onPress={() => setOpen(r.vak)} />
            ))}
          </View>
        )}
        <Text style={{ color: t.sub, fontSize: 12, marginTop: 8 }}>
          {L(
            `1e tijdvak ${EXAMEN_JAAR}. Het 2e tijdvak (herkansingen) wordt in het voorjaar bekendgemaakt.`,
            `First exam period ${EXAMEN_JAAR}. The second period (resits) is announced in spring.`,
          )}
        </Text>

        <SlaagCheck t={t} inst={inst} overzicht={overzicht} onWijzig={wijzig} onVak={setOpen} />
      </ScrollView>
      {open && <VakDetail t={t} vak={open} inst={inst} overzicht={overzicht} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---------- countdown ----------

function AftelKaart({ t, rooster, nu }: { t: Theme; rooster: Rij[]; nu: number }) {
  const cse = rooster.filter((r) => r.moment.soort === 'cse');
  const volgende =
    cse.find((r) => new Date(r.moment.eind).getTime() > nu) ?? rooster.find((r) => new Date(r.moment.eind).getTime() > nu);
  let groot: string;
  let klein: string;
  let onder = '';
  if (!rooster.length) {
    groot = '🎓';
    klein = L('Kies je examenvakken', 'Choose your exam subjects');
  } else if (!volgende) {
    groot = '🎉';
    klein = L('Je examens zitten erop. Succes met de uitslag!', 'Your exams are done. Good luck with the results!');
  } else {
    const start = new Date(volgende.moment.start).getTime();
    const dagen = Math.round((dagStart(start) - dagStart(nu)) / DAG);
    if (volgende.moment.soort === 'periode' && start <= nu) {
      groot = L('Nu', 'Now');
      klein = `${L('afnameperiode', 'exam period')} ${volgende.vak.naam}`;
    } else if (dagen <= 0) {
      groot = L('Vandaag', 'Today');
      klein = `${volgende.vak.naam} ${L('om', 'at')} ${hhmm(new Date(volgende.moment.start))}`;
    } else {
      groot = String(dagen);
      klein = dagen === 1 ? L('dag tot je volgende examen', 'day until your next exam') : L('dagen tot je volgende examen', 'days until your next exam');
      onder = `${volgende.vak.naam} · ${datumKort(new Date(start))}${volgende.moment.soort === 'cse' ? ` · ${hhmm(new Date(start))}` : ''}`;
    }
  }
  return (
    <View style={{ backgroundColor: t.accent, borderRadius: 20, padding: 18 }}>
      <Text style={{ color: t.accentText, opacity: 0.85, fontWeight: '600' }}>{L('Centraal examen', 'Central exam')} {EXAMEN_JAAR}</Text>
      <View style={[styles.row, { alignItems: 'baseline', marginTop: 4 }]}>
        <Text style={{ color: t.accentText, fontSize: 48, fontWeight: '800' }}>{groot}</Text>
        <Text style={{ color: t.accentText, fontSize: 16, fontWeight: '600', flexShrink: 1 }}>{klein}</Text>
      </View>
      {!!onder && <Text style={{ color: t.accentText, fontWeight: '600', marginTop: 2 }}>{onder}</Text>}
    </View>
  );
}

function RoosterRij({ t, rij, nu, onPress }: { t: Theme; rij: Rij; nu: number; onPress: () => void }) {
  const s = new Date(rij.moment.start);
  const voorbij = new Date(rij.moment.eind).getTime() < nu;
  const periode = rij.moment.soort === 'periode';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? t.line : t.card,
          borderColor: t.line,
          borderWidth: 1,
          borderRadius: 14,
          padding: 10,
          opacity: voorbij ? 0.5 : 1,
        },
      ]}
    >
      <View
        style={{
          width: 48,
          alignItems: 'center',
          borderRadius: 10,
          backgroundColor: periode ? t.warnBg : t.accentBg,
          paddingVertical: 4,
        }}
      >
        <Text style={{ color: periode ? t.warn : t.accent, fontSize: 11, fontWeight: '700' }}>
          {periode ? L('vanaf', 'from') : dagKort(s.getDay())}
        </Text>
        <Text style={{ color: periode ? t.warn : t.accent, fontSize: 18, fontWeight: '800' }}>{s.getDate()}</Text>
        <Text style={{ color: periode ? t.warn : t.accent, fontSize: 11, fontWeight: '700' }}>{maand(s)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.vak, { color: t.text }]} numberOfLines={1}>
          {rij.vak.naam}
        </Text>
        <Text style={{ color: t.sub, marginTop: 2 }} numberOfLines={1}>
          {periode ? `${L('Afnameperiode', 'Exam period')} ${rij.moment.omschrijving ?? ''}`.trim() : momentTekst(rij.moment)}
        </Text>
        {periode && <Text style={{ color: t.sub, fontSize: 12 }}>{momentTekst(rij.moment)}</Text>}
      </View>
      <Text style={{ color: t.sub, fontSize: 20 }}>›</Text>
    </Pressable>
  );
}

// ---------- choosing level and subjects ----------

function Kiezen({
  t,
  begin,
  onKlaar,
  onAnnuleer,
}: {
  t: Theme;
  begin: ExamenInstellingen | null;
  onKlaar: (i: ExamenInstellingen) => void;
  onAnnuleer?: () => void;
}) {
  const [niveau, setNiveau] = useState<Niveau | null>(begin?.niveau ?? null);
  const [vakken, setVakken] = useState<string[]>(begin?.vakken ?? []);
  const [alleenSE, setAlleenSE] = useState<string[]>(begin?.alleenSE ?? []);
  const [nieuw, setNieuw] = useState('');

  const wissel = <T,>(lijst: T[], x: T) => (lijst.includes(x) ? lijst.filter((y) => y !== x) : [...lijst, x]);
  const kiesNiveau = (n: Niveau) => {
    if (n === niveau) return;
    setNiveau(n);
    // Keep subjects that also exist at the new level.
    setVakken((v) => v.filter((id) => EXAMENS[n].some((e) => e.id === id)));
    setAlleenSE([]);
  };
  const extra = niveau ? [...new Set([...ALLEEN_SE[niveau], ...alleenSE])] : [];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 96 }} keyboardShouldPersistTaps="handled">
      <Text style={[styles.h2, { color: t.text }]}>{L('Mijn eindexamen', 'My final exams')}</Text>
      <Text style={{ color: t.sub, marginTop: 4 }}>{L('Kies je niveau en de vakken waarin je examen doet.', 'Choose your level and the subjects you take exams in.')}</Text>

      <Text style={[styles.sectie, { color: t.sub }]}>{L('Niveau', 'Level')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {NIVEAUS.map(([k, label]) => (
          <Chip key={k} t={t} label={label} aan={niveau === k} onPress={() => kiesNiveau(k)} />
        ))}
      </View>

      {niveau && (
        <>
          <Text style={[styles.sectie, { color: t.sub }]}>{L('Vakken met een centraal examen', 'Subjects with a central exam')}</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, paddingVertical: 4 }]}>
            {EXAMENS[niveau].map((v, i) => (
              <VinkRij
                key={v.id}
                t={t}
                label={v.naam}
                sub={v.momenten.some((m) => m.soort === 'cse') ? undefined : L('afnameperiode, datum via school', 'exam period, date set by school')}
                aan={vakken.includes(v.id)}
                lijn={i > 0}
                onPress={() => setVakken(wissel(vakken, v.id))}
              />
            ))}
          </View>

          <Text style={[styles.sectie, { color: t.sub }]}>{L('Alleen schoolexamen', 'School exam only')}</Text>
          <Text style={{ color: t.sub, marginBottom: 8 }}>{L('Tellen mee voor slagen, maar hebben geen centraal examen.', 'Count towards passing, but have no central exam.')}</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, paddingVertical: 4 }]}>
            {extra.map((naam, i) => (
              <VinkRij
                key={naam}
                t={t}
                label={naam}
                aan={alleenSE.includes(naam)}
                lijn={i > 0}
                onPress={() => setAlleenSE(wissel(alleenSE, naam))}
              />
            ))}
            <View style={[styles.row, { borderTopWidth: extra.length ? 1 : 0, borderColor: t.line, paddingVertical: 8 }]}>
              <TextInput
                value={nieuw}
                onChangeText={setNieuw}
                placeholder={L('Ander vak toevoegen', 'Add another subject')}
                placeholderTextColor={t.sub}
                style={{ flex: 1, color: t.text, fontSize: 16, paddingVertical: 4 }}
                onSubmitEditing={() => {
                  const n = nieuw.trim();
                  if (n && !alleenSE.includes(n)) setAlleenSE([...alleenSE, n]);
                  setNieuw('');
                }}
                returnKeyType="done"
              />
            </View>
          </View>
        </>
      )}

      <Pressable
        disabled={!niveau || vakken.length === 0}
        onPress={() =>
          niveau &&
          onKlaar({
            niveau,
            vakken,
            alleenSE,
            se: begin?.se ?? {},
            ce: begin?.ce ?? {},
            voldoende: begin?.voldoende ?? true,
          })
        }
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: t.accent, marginTop: 20, opacity: !niveau || vakken.length === 0 ? 0.4 : pressed ? 0.8 : 1 },
        ]}
      >
        <Text style={[styles.buttonText, { color: t.accentText }]}>{L('Opslaan', 'Save')}</Text>
      </Pressable>
      {onAnnuleer && (
        <Pressable onPress={onAnnuleer} style={{ alignItems: 'center', padding: 14 }}>
          <Text style={{ color: t.sub, fontWeight: '600' }}>{L('Annuleren', 'Cancel')}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Chip({ t, label, aan, onPress }: { t: Theme; label: string; aan: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: aan ? t.accent : t.line,
        backgroundColor: aan ? t.accent : t.card,
      }}
    >
      <Text style={{ color: aan ? t.accentText : t.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function VinkRij({
  t,
  label,
  sub,
  aan,
  lijn,
  onPress,
}: {
  t: Theme;
  label: string;
  sub?: string;
  aan: boolean;
  lijn: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.row, { paddingVertical: 10, borderTopWidth: lijn ? 1 : 0, borderColor: t.line }]}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: aan ? t.accent : t.sub,
          backgroundColor: aan ? t.accent : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {aan && <Text style={{ color: t.accentText, fontSize: 13, fontWeight: '900' }}>✓</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 15 }}>{label}</Text>
        {!!sub && <Text style={{ color: t.sub, fontSize: 12 }}>{sub}</Text>}
      </View>
    </Pressable>
  );
}

// ---------- pass/fail check ----------

/** What an empty CE field counts as. */
const CE_AANNAME = 5.5;

type CheckRij = {
  sleutel: string;
  naam: string;
  vak?: ExamenVak;
  seMagister: number | null;
  se: number | null;
  ce: number | null;
};

function checkRijen(inst: ExamenInstellingen, overzicht: OverzichtCijfer[] | null): CheckRij[] {
  const examen = EXAMENS[inst.niveau].filter((v) => inst.vakken.includes(v.id));
  const rijen: CheckRij[] = [];
  for (const v of examen) {
    const mag = overzicht ? seUitMagister(overzicht, v.naam) : null;
    const se = leesCijfer(inst.se[v.id]) ?? mag?.waarde ?? null;
    rijen.push({
      sleutel: v.id,
      naam: v.naam,
      vak: v,
      seMagister: mag?.waarde ?? null,
      se,
      ce: leesCijfer(inst.ce[v.id]),
    });
  }
  for (const naam of inst.alleenSE) {
    const k = `se:${naam}`;
    const mag = overzicht ? seUitMagister(overzicht, naam) : null;
    rijen.push({
      sleutel: k,
      naam,
      seMagister: mag?.waarde ?? null,
      se: leesCijfer(inst.se[k]) ?? mag?.waarde ?? null,
      ce: null,
    });
  }
  return rijen;
}

function SlaagCheck({
  t,
  inst,
  overzicht,
  onWijzig,
  onVak,
}: {
  t: Theme;
  inst: ExamenInstellingen;
  overzicht: OverzichtCijfer[] | null;
  onWijzig: (i: ExamenInstellingen) => void;
  onVak: (v: ExamenVak) => void;
}) {
  const rijen = checkRijen(inst, overzicht);
  const compleet = rijen.filter((r) => r.se !== null);
  // CE grades that aren't filled in yet count as a 5,5 (the minimum CE average).
  const ceIngevuld = rijen.filter((r) => r.vak && r.ce !== null).map((r) => r.ce!);
  const ceOpen = rijen.filter((r) => r.vak && r.ce === null).length;
  const vakUitslag: VakUitslag[] = compleet.map((r) => ({
    naam: r.naam,
    heeftCE: !!r.vak,
    se: r.se!,
    ce: r.vak ? (r.ce ?? CE_AANNAME) : null,
    eind: eindcijfer(r.se!, r.vak ? (r.ce ?? CE_AANNAME) : null),
  }));
  const uitslag = compleet.length ? bepaalUitslag(inst.niveau, vakUitslag, inst.voldoende) : null;
  const mist = rijen.length - compleet.length;
  const nodigGem = ceOpen > 0 && ceIngevuld.length > 0 ? nodigCEGemiddelde(ceIngevuld, ceOpen) : null;
  const zet = (soort: 'se' | 'ce', k: string, v: string) => onWijzig({ ...inst, [soort]: { ...inst[soort], [k]: v } });

  return (
    <>
      <Text style={[styles.sectie, { color: t.sub, marginTop: 24 }]}>{L('Slaag-zakcheck', 'Pass/fail check')}</Text>
      <Text style={{ color: t.sub, marginBottom: 8, lineHeight: 19 }}>
        {L(
          'SE komt uit Magister (je kunt het aanpassen). Vul bij CE je cijfer in, of wat je verwacht te halen; leeg telt als 5,5.',
          'SE comes from Magister (you can change it). Fill in your CE grade, or what you expect to get; empty counts as 5.5.',
        )}
      </Text>

      {uitslag && (
        <View style={{ backgroundColor: uitslag.geslaagd ? t.goodBg : t.badBg, borderRadius: 16, padding: 14, marginBottom: 10 }}>
          <Text style={{ color: uitslag.geslaagd ? t.good : t.bad, fontSize: 20, fontWeight: '800' }}>
            {uitslag.geslaagd ? L('Geslaagd ✓', 'Passed ✓') : L('Nog niet geslaagd', 'Not passed yet')}
          </Text>
          {uitslag.cumLaude && <Text style={{ color: t.good, fontWeight: '700', marginTop: 2 }}>{L('Op koers voor cum laude 🎓', 'On track for cum laude 🎓')}</Text>}
          <View style={{ marginTop: 8, gap: 6 }}>
            {uitslag.regels.map((r) => (
              <View key={r.naam} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ color: r.ok ? t.good : t.bad, fontWeight: '800', width: 16 }}>{r.ok ? '✓' : '✗'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600' }}>{r.naam}</Text>
                  {!!r.uitleg && <Text style={{ color: t.sub, fontSize: 13 }}>{r.uitleg}</Text>}
                </View>
              </View>
            ))}
          </View>
          {ceOpen > 0 && (
            <Text style={{ color: t.sub, fontSize: 13, marginTop: 8, lineHeight: 18 }}>
              {L(
                `${ceOpen} CE-cijfer${ceOpen === 1 ? '' : 's'} nog niet ingevuld: ${ceOpen === 1 ? 'telt' : 'tellen'} als 5,5.`,
                `${ceOpen} CE grade${ceOpen === 1 ? '' : 's'} not filled in yet: ${ceOpen === 1 ? 'counts' : 'count'} as 5.5.`,
              )}
              {nodigGem !== null &&
                (nodigGem > 10
                  ? L(' Een CE-gemiddelde van 5,5 is niet meer haalbaar.', ' A CE average of 5.5 is no longer possible.')
                  : nodigGem <= 1
                    ? L(' Aan de 5,5-regel voldoe je hoe dan ook.', ' You meet the 5.5 rule either way.')
                    : L(
                        ` Om op een CE-gemiddelde van 5,5 te komen, moeten ${ceOpen === 1 ? 'die' : 'die samen gemiddeld'} minstens ${fmt(nodigGem)} zijn.`,
                        ` To reach a CE average of 5.5, ${ceOpen === 1 ? 'that one needs' : 'those need an average of'} at least ${fmt(nodigGem)}.`,
                      ))}
            </Text>
          )}
          {mist > 0 && (
            <Text style={{ color: t.sub, fontSize: 13, marginTop: 8 }}>
              {L(`${mist} vak(ken) zonder SE-cijfer tellen nog niet mee.`, `${mist} subject(s) without an SE grade don't count yet.`)}
            </Text>
          )}
          <View style={{ marginTop: 10 }}>
            <Link t={t} tekst={L('Hele slaag-zakregeling lezen', 'Read the full pass/fail rules (Dutch)')} onPress={() => Linking.openURL(slaagZakUrl(inst.niveau))} />
          </View>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, paddingVertical: 6 }]}>
        <View style={[styles.row, { paddingVertical: 6 }]}>
          <Text style={{ flex: 1, color: t.sub, fontSize: 12, fontWeight: '700' }}>{L('VAK', 'SUBJECT')}</Text>
          <Text style={{ width: 56, color: t.sub, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>SE</Text>
          <Text style={{ width: 56, color: t.sub, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>CE</Text>
          <Text style={{ width: 36, color: t.sub, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{L('EIND', 'FINAL')}</Text>
        </View>
        {rijen.map((r) => {
          const eind = r.se !== null ? eindcijfer(r.se, r.vak ? (r.ce ?? CE_AANNAME) : null) : null;
          const geschat = !!r.vak && r.ce === null;
          const zes = r.vak && r.se !== null ? nodigCE(r.se, 6) : undefined;
          return (
            <View key={r.sleutel} style={{ borderTopWidth: 1, borderColor: t.line, paddingVertical: 8 }}>
              <View style={styles.row}>
                <Pressable style={{ flex: 1 }} onPress={() => r.vak && onVak(r.vak)} disabled={!r.vak}>
                  {/* Long single words ("Maatschappijleer") shrink a little instead of breaking mid-word. */}
                  <Text style={{ color: t.text, fontWeight: '600' }} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {r.naam}
                  </Text>
                  {zes !== undefined && (
                    <Text style={{ color: t.sub, fontSize: 12 }}>
                      {zes === null
                        ? L('Een 6 is niet meer haalbaar', 'A 6 is no longer possible')
                        : zes <= 1
                          ? L('Een 6 heb je al binnen', 'You already have a 6')
                          : `${L('Voor een 6', 'For a 6')}: CE ≥ ${fmt(zes)}`}
                    </Text>
                  )}
                </Pressable>
                <TextInput
                  value={inst.se[r.sleutel] ?? ''}
                  onChangeText={(v) => zet('se', r.sleutel, v)}
                  placeholder={r.seMagister !== null ? fmt(r.seMagister) : '–'}
                  placeholderTextColor={t.sub}
                  keyboardType="decimal-pad"
                  style={[styles.veld, { width: 56, minWidth: 0, color: t.text, borderColor: t.line, paddingHorizontal: 4 }]}
                />
                {r.vak ? (
                  <TextInput
                    value={inst.ce[r.sleutel] ?? ''}
                    onChangeText={(v) => zet('ce', r.sleutel, v)}
                    placeholder={fmt(CE_AANNAME)}
                    placeholderTextColor={t.sub}
                    keyboardType="decimal-pad"
                    style={[styles.veld, { width: 56, minWidth: 0, color: t.text, borderColor: t.line, paddingHorizontal: 4 }]}
                  />
                ) : (
                  <Text style={{ width: 56, textAlign: 'center', color: t.sub }}>–</Text>
                )}
                <Text
                  style={{
                    width: 36,
                    textAlign: 'center',
                    fontSize: 17,
                    fontWeight: '800',
                    color: eind === null || geschat ? t.sub : eind >= 6 ? t.text : t.bad,
                  }}
                >
                  {eind ?? '–'}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      <View style={[styles.row, { marginTop: 12 }]}>
        <Text style={{ flex: 1, color: t.text }}>
          {isVmbo(inst.niveau)
            ? L('LO, kunstvakken (ckv) en profielwerkstuk zijn voldoende', 'PE, arts (ckv) and profile project are passed')
            : L('LO is voldoende', 'PE is passed')}
        </Text>
        <Switch
          value={inst.voldoende}
          onValueChange={(v) => onWijzig({ ...inst, voldoende: v })}
          trackColor={{ true: t.accent, false: t.line }}
          thumbColor={inst.voldoende ? '#FFFFFF' : t.sub}
        />
      </View>
      <Text style={{ color: t.sub, fontSize: 12, marginTop: 10, lineHeight: 17 }}>
        {L(
          'Een indicatie: je kunt er geen rechten aan ontlenen. Je school stelt de uitslag vast. Het combinatiecijfer en extra vakken reken je het beste na met je mentor.',
          'An indication only: no rights can be derived from it. Your school decides the result. Best check the combined grade and extra subjects with your mentor.',
        )}
      </Text>
    </>
  );
}

// ---------- subject detail ----------

function VakDetail({
  t,
  vak,
  inst,
  overzicht,
  onClose,
}: {
  t: Theme;
  vak: ExamenVak;
  inst: ExamenInstellingen;
  overzicht: OverzichtCijfer[] | null;
  onClose: () => void;
}) {
  const { bottom } = useInsets();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  const se = leesCijfer(inst.se[vak.id]) ?? (overzicht ? seUitMagister(overzicht, vak.naam)?.waarde : undefined) ?? null;
  const open = (url?: string) => url && Linking.openURL(url);

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} />
      <View
        style={{
          backgroundColor: t.bg,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          maxHeight: '85%',
          paddingBottom: bottom + 12,
        }}
      >
        <ScrollView contentContainerStyle={{ padding: 20 }}>
          <View
            style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.line, marginBottom: 12 }}
          />
          <Text style={[styles.h2, { color: t.text }]}>{vak.naam}</Text>
          {vak.momenten.map((m, i) => (
            <Text key={i} style={{ color: t.sub, marginTop: 4, fontSize: 15 }}>
              {m.soort === 'cse'
                ? `${datumKort(new Date(m.start))} ${new Date(m.start).getFullYear()} · ${momentTekst(m)}`
                : `${L('Afnameperiode', 'Exam period')}: ${momentTekst(m)}`}
            </Text>
          ))}

          {se !== null && (
            <>
              <Text style={[styles.sectie, { color: t.sub }]}>{L('Wat moet ik halen?', 'What do I need?')}</Text>
              <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
                <Text style={{ color: t.sub, marginBottom: 8 }}>{L(`Met een SE van ${fmt(se)}:`, `With an SE of ${fmt(se)}:`)}</Text>
                {[5, 6, 7, 8, 9].map((doel) => {
                  const n = nodigCE(se, doel);
                  return (
                    <View key={doel} style={[styles.row, { paddingVertical: 4 }]}>
                      <Text style={{ color: t.text, flex: 1 }}>{L('Eindcijfer', 'Final grade')} {doel}</Text>
                      <Text style={{ color: n === null ? t.bad : t.text, fontWeight: '700' }}>
                        {n === null ? L('niet haalbaar', 'not possible') : n <= 1 ? L('al binnen', 'already there') : `CE ≥ ${fmt(n)}`}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </>
          )}

          <Text style={[styles.sectie, { color: t.sub }]}>{L('Voorbereiden', 'Prepare')}</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line, gap: 12 }]}>
            {vak.info?.oefen?.length ? (
              <View>
                <Text style={{ color: t.text, fontWeight: '700', marginBottom: 6 }}>{L('Oefenexamens', 'Practice exams')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {vak.info.oefen.map((url, i) => (
                    <Pressable
                      key={url}
                      onPress={() => open(url)}
                      style={{ backgroundColor: t.accentBg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 }}
                    >
                      <Text style={{ color: t.accent, fontWeight: '700' }}>{EXAMEN_JAAR - vak.info!.oefen!.length + i}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : (
              <Text style={{ color: t.sub }}>{L('Oefenexamens en de syllabus vind je op Examenblad.nl.', 'You can find practice exams and the syllabus on Examenblad.nl.')}</Text>
            )}
            <Link
              t={t}
              tekst={L('Syllabus en vakinformatie', 'Syllabus and subject info')}
              onPress={() => open(vak.info?.syllabus ?? 'https://www.examenblad.nl/')}
            />
            <Link t={t} tekst={L('Toegestane hulpmiddelen', 'Allowed tools')} onPress={() => open(vak.info?.hulp ?? 'https://www.examenblad.nl/')} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Link({ t, tekst, onPress }: { t: Theme; tekst: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6}>
      <Text style={{ color: t.accent, fontWeight: '600' }}>{tekst} ↗</Text>
    </Pressable>
  );
}
