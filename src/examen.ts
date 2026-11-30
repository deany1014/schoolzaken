/**
 * Exam logic: the user's choices, final grades and the pass/fail rules per level.
 * Rules follow the official regulations as explained on mijneindexamen.nl (CvTE), 2027.
 */
import * as SecureStore from 'expo-secure-store';
import type { OverzichtCijfer } from './api';
import { appTaal, L } from './taal';

/** Two decimals, with a comma in Dutch. */
const twee = (n: number) => (appTaal() === 'en' ? n.toFixed(2) : n.toFixed(2).replace('.', ','));

export type Niveau = 'bb' | 'kb' | 'gl' | 'tl' | 'havo' | 'vwo';
export const NIVEAUS: readonly (readonly [Niveau, string])[] = [
  ['bb', 'vmbo bb'],
  ['kb', 'vmbo kb'],
  ['gl', 'vmbo gl'],
  ['tl', 'vmbo tl'],
  ['havo', 'havo'],
  ['vwo', 'vwo'],
];
/** Official explanation of the pass/fail rules on mijneindexamen.nl. Only the level matters in the URL, not the subject. */
const SITE_NIVEAU: Record<Niveau, string> = {
  bb: 'vmbo-bb-digitaal',
  kb: 'vmbo-kb-digitaal',
  gl: 'vmbo-gl',
  tl: 'vmbo-tl',
  havo: 'havo',
  vwo: 'vwo',
};
export const slaagZakUrl = (n: Niveau) => `https://www.mijneindexamen.nl/${SITE_NIVEAU[n]}/nederlands/content/slaag-zakregeling/`;

export const isVmbo =(n: Niveau) => n !== 'havo' && n !== 'vwo';

export type Moment = { soort: 'cse' | 'periode'; start: string; eind: string; omschrijving?: string };
export type ExamenVak = {
  id: string;
  naam: string;
  momenten: Moment[];
  info?: { hulp?: string; oefen?: string[]; syllabus?: string };
};

/** Subjects without a central exam that still count for passing. */
export const ALLEEN_SE: Record<Niveau, string[]> = {
  bb: ['Maatschappijleer', 'Combinatiecijfer keuzevakken'],
  kb: ['Maatschappijleer', 'Combinatiecijfer keuzevakken'],
  gl: ['Maatschappijleer', 'Combinatiecijfer beroepsgericht'],
  tl: ['Maatschappijleer'],
  havo: ['Combinatiecijfer'],
  vwo: ['Combinatiecijfer'],
};

// ---------- choices, stored on the phone ----------

export type ExamenInstellingen = {
  niveau: Niveau;
  /** Ids of exam subjects (see examen-data) */
  vakken: string[];
  /** Names of subjects with only a school exam */
  alleenSE: string[];
  /** Typed grades per subject id / "se:Name" (strings as typed, "7,4") */
  se: Record<string, string>;
  ce: Record<string, string>;
  /** LO, art subjects (ckv) and profielwerkstuk judged 'voldoende' */
  voldoende: boolean;
};

const KEY = 'examen.instellingen';

export async function leesExamen(): Promise<ExamenInstellingen | null> {
  try {
    const s = await SecureStore.getItemAsync(KEY);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export async function bewaarExamen(inst: ExamenInstellingen) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(inst));
}

export async function wisExamen() {
  await SecureStore.deleteItemAsync(KEY);
}

// ---------- grades ----------

/** "7,4" / "7.4" → 7.4 (1 to 10), otherwise null. */
export function leesCijfer(s: string | undefined): number | null {
  if (!s) return null;
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 1 && n <= 10 ? n : null;
}

const eenDecimaal = (n: number) => Math.round(n * 10 + 1e-9) / 10;
/** Half up, as in the exam rules (5,5 → 6). */
const heel = (n: number) => Math.floor(n + 0.5 + 1e-9);

/** Final grade: average of SE and CE rounded to a whole number; without CE the rounded SE. */
export function eindcijfer(se: number, ce: number | null): number {
  return ce === null ? heel(eenDecimaal(se)) : heel((eenDecimaal(se) + eenDecimaal(ce)) / 2);
}

/** Lowest CE grade (1 decimal) for at least final grade `doel`; null when even a 10 isn't enough. */
export function nodigCE(se: number, doel: number): number | null {
  const n = Math.ceil((2 * doel - 1 - eenDecimaal(se)) * 10 - 1e-9) / 10;
  if (n > 10) return null;
  return Math.max(1, n);
}

/**
 * The 5,5 rule while not every CE grade is known: the average the `open` remaining CE grades need
 * so that all CE grades together average at least 5,5 (1 decimal, rounded up).
 */
export function nodigCEGemiddelde(ingevuld: number[], open: number): number {
  const som = ingevuld.reduce((a, b) => a + b, 0);
  return Math.ceil(((5.5 * (ingevuld.length + open) - som) / open) * 10 - 1e-9) / 10;
}

export type Regel ={ naam: string; ok: boolean; uitleg: string };
export type Uitslag = {
  geslaagd: boolean;
  regels: Regel[];
  ceGemiddelde: number | null;
  eindGemiddelde: number;
  /** Rough check: average of all final grades ≥ 8 and none below 6 (vwo: 7). */
  cumLaude: boolean;
};

export type VakUitslag = { naam: string; heeftCE: boolean; se: number; ce: number | null; eind: number };

const isKernvak = (naam: string) => /^(nederlands|engels|wiskunde)/i.test(naam);

export function bepaalUitslag(niveau: Niveau, vakken: VakUitslag[], voldoende: boolean): Uitslag {
  const eind = vakken.map((v) => v.eind);
  const ce = vakken.filter((v) => v.heeftCE && v.ce !== null).map((v) => v.ce!);
  const ceGemiddelde = ce.length ? ce.reduce((a, b) => a + b, 0) / ce.length : null;
  const eindGemiddelde = eind.length ? eind.reduce((a, b) => a + b, 0) / eind.length : 0;
  const vijven = eind.filter((e) => e === 5).length;
  const vieren = eind.filter((e) => e === 4).length;
  const onder6 = eind.filter((e) => e < 6).length;
  const zeven = eind.some((e) => e >= 7);
  const regels: Regel[] = [];

  regels.push({
    naam: L('Gemiddeld CE-cijfer 5,5 of hoger', 'Average CE grade 5.5 or higher'),
    ok: ceGemiddelde !== null && ceGemiddelde >= 5.5 - 1e-9,
    uitleg:
      ceGemiddelde === null
        ? L('Nog geen CE-cijfers', 'No CE grades yet')
        : L(`Jouw gemiddelde: ${twee(ceGemiddelde)} (wordt niet afgerond, telt los van je SE)`, `Your average: ${twee(ceGemiddelde)} (not rounded, counts apart from your SE)`),
  });

  if (isVmbo(niveau)) {
    const ne = vakken.find((v) => /^nederlands/i.test(v.naam));
    regels.push({
      naam: L('Nederlands 5 of hoger', 'Dutch 5 or higher'),
      ok: !ne || ne.eind >= 5,
      uitleg: ne ? L(`Eindcijfer Nederlands: ${ne.eind}`, `Final grade Dutch: ${ne.eind}`) : L('Nederlands staat niet in je vakken', "Dutch isn't one of your subjects"),
    });
  } else {
    const kern = vakken.filter((v) => isKernvak(v.naam));
    const kernOnder6 = kern.filter((v) => v.eind < 6);
    regels.push({
      naam: L('Kernvakkenregel (Nederlands, Engels, wiskunde)', 'Core subjects rule (Dutch, English, maths)'),
      ok: kernOnder6.length <= 1 && kernOnder6.every((v) => v.eind === 5),
      uitleg: kern.length ? kern.map((v) => `${v.naam} ${v.eind}`).join(', ') : L('Geen kernvakken gekozen', 'No core subjects chosen'),
    });
  }

  let combinatie: boolean;
  let uitleg: string;
  if (onder6 === 0) {
    combinatie = true;
    uitleg = L('Alles 6 of hoger', 'Everything 6 or higher');
  } else if (onder6 === 1 && vijven === 1) {
    combinatie = true;
    uitleg = L('Eén 5, de rest 6 of hoger', 'One 5, the rest 6 or higher');
  } else if (isVmbo(niveau)) {
    combinatie = zeven && ((onder6 === 1 && vieren === 1) || (onder6 === 2 && vijven === 2));
    uitleg = combinatie
      ? L('Gecompenseerd met een 7 of hoger', 'Compensated with a 7 or higher')
      : L('Te veel onvoldoendes, of geen 7 om te compenseren', 'Too many fails, or no 7 to compensate');
  } else {
    const ok = (onder6 === 1 && vieren === 1) || (onder6 === 2 && vijven + vieren === 2 && vieren <= 1);
    combinatie = ok && eindGemiddelde >= 6 - 1e-9;
    uitleg = combinatie
      ? L('Gecompenseerd: gemiddelde 6,0 of hoger', 'Compensated: average 6.0 or higher')
      : L(`Te veel onvoldoendes of gemiddelde onder 6,0 (${twee(eindGemiddelde)})`, `Too many fails or average below 6.0 (${twee(eindGemiddelde)})`);
  }
  regels.push({ naam: L('Eindcijfers', 'Final grades'), ok: combinatie, uitleg });

  regels.push({
    naam: L('Geen eindcijfer lager dan 4', 'No final grade below 4'),
    ok: eind.every((e) => e >= 4),
    uitleg: eind.length ? L(`Laagste eindcijfer: ${Math.min(...eind)}`, `Lowest final grade: ${Math.min(...eind)}`) : '',
  });

  regels.push({
    naam: isVmbo(niveau)
      ? L('LO, kunstvakken en profielwerkstuk voldoende', 'PE, arts and profile project passed')
      : L('LO voldoende', 'PE passed'),
    ok: voldoende,
    uitleg: voldoende ? L('Aangegeven als voldoende', 'Marked as passed') : L('Aangegeven als nog niet voldoende', 'Marked as not passed yet'),
  });

  const min = niveau === 'vwo' ? 7 : 6;
  return {
    geslaagd: regels.every((r) => r.ok),
    regels,
    ceGemiddelde,
    eindGemiddelde,
    cumLaude: eind.length > 0 && eindGemiddelde >= 8 - 1e-9 && eind.every((e) => e >= min),
  };
}

// ---------- SE grades from Magister ----------

/** "Nederlandse taal" and "Nederlands" → "neder|"; "Wiskunde A" → "wisku|a"; "Natuur- en scheikunde II" → "natuu|2". */
function sleutel(naam: string) {
  const woorden = naam
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!woorden.length) return '';
  let laatste = woorden.length > 1 ? woorden[woorden.length - 1] : '';
  laatste = laatste === 'ii' ? '2' : laatste === 'i' ? '1' : laatste;
  return `${woorden[0].slice(0, 5)}|${/^([a-c]|[12])$/.test(laatste) ? laatste : ''}`;
}
const CODES: Record<string, string> = { nask1: 'natuu|1', nask2: 'natuu|2' };

/** The SE average Magister shows for this subject (the "SE" column), if it can be matched. */
export function seUitMagister(overzicht: OverzichtCijfer[], naam: string): { waarde: number; vak: string } | null {
  const doel = sleutel(naam);
  const kandidaten = overzicht.filter((c) => c.kolomKop.trim().toUpperCase() === 'SE' && leesCijfer(c.waarde) !== null);
  const hit = kandidaten.find((c) => sleutel(c.vak) === doel) ?? kandidaten.find((c) => CODES[c.vakCode.toLowerCase()] === doel);
  return hit ? { waarde: leesCijfer(hit.waarde)!, vak: hit.vak } : null;
}
