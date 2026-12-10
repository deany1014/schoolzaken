/** Lessons of one day as rows, with free periods and breaks in between. Used by the Rooster tab and the widget. */
import type { Les } from './api';
import { L } from './taal';

/** "3-4" → [3, 4], "5" → [5, 5], "" → null */
export function uren(les: Les): [number, number] | null {
  const m = les.lesuur.match(/^(\d+)(?:-(\d+))?$/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
}

/** Gaps up to this many minutes are a break, longer ones a free period. */
export const MAX_PAUZE = 30;

export type Rij =
  | { soort: 'les'; les: Les }
  /**
   * van/tot = lesson hours, null when the school doesn't give hours.
   * vervallen = cancelled lessons that cause this free period (empty for a normal gap).
   */
  | { soort: 'tussenuur'; van: number | null; tot: number | null; vervallen: Les[] }
  | { soort: 'pauze'; begin: Date; minuten: number };

const ms = (d: Date) => new Date(d).getTime();

/**
 * A cancelled lesson between two lessons that do go ahead becomes a free period: it's shown as a
 * tussenuur that mentions the cancelled lesson. Cancelled lessons at the start or end of the day
 * stay normal rows (you start later or go home earlier).
 */
export function dagRijen(alles: Les[]): Rij[] {
  // Your own appointments don't make breaks or free periods; they're slotted in by time afterwards.
  const eigen = alles.filter((l) => l.eigen);
  const rijen = lesRijen(alles.filter((l) => !l.eigen));
  for (const a of eigen.sort((x, y) => ms(x.start) - ms(y.start))) {
    let i = rijen.findIndex((r) => r.soort === 'les' && !r.les.heleDag && ms(r.les.start) > ms(a.start));
    if (i < 0) i = rijen.length;
    // Before the break/free period that leads up to that lesson, not between it and the lesson.
    while (i > 0 && rijen[i - 1].soort !== 'les') i--;
    rijen.splice(a.heleDag ? 0 : i, 0, { soort: 'les', les: a });
  }
  return rijen;
}

function lesRijen(lessen: Les[]): Rij[] {
  const doorgaand = lessen.filter((l) => !l.heleDag && !l.vervallen);
  const eersteStart = doorgaand.length ? Math.min(...doorgaand.map((l) => ms(l.start))) : 0;
  const laatsteEinde = doorgaand.length ? Math.max(...doorgaand.map((l) => ms(l.einde))) : 0;
  const isGat = (l: Les) => !l.heleDag && l.vervallen && ms(l.start) >= eersteStart && ms(l.einde) <= laatsteEinde;

  const rijen: Rij[] = [];
  let vorigUur: number | null = null;
  let vorigEinde: number | null = null;
  let wacht: Les[] = [];
  for (const les of lessen) {
    if (les.heleDag) {
      rijen.push({ soort: 'les', les });
      continue;
    }
    if (isGat(les)) {
      // Decided once the next lesson that goes ahead is known.
      wacht.push(les);
      continue;
    }
    const u = uren(les);
    // Cancelled lessons whose slot this lesson takes (e.g. moved to that hour): no free period,
    // the cancelled lesson is just shown above it.
    const vervangen = !les.vervallen && wacht.length > 0 && wacht.every((w) => neemtPlek(w, les));
    const oorzaak = vervangen ? [] : wacht;
    let gat: Rij | null = null;
    if (vorigEinde !== null && !les.vervallen) {
      const min = Math.round((ms(les.start) - vorigEinde) / 60000);
      if (u && vorigUur !== null && u[0] > vorigUur + 1) {
        // A lesson hour without a lesson: free period, also when it's shorter than a full hour.
        gat = { soort: 'tussenuur', van: vorigUur + 1, tot: u[0] - 1, vervallen: oorzaak };
      } else if (min > MAX_PAUZE || (min > 0 && oorzaak.length)) {
        gat = { soort: 'tussenuur', van: null, tot: null, vervallen: oorzaak };
      } else if (min > 0) {
        gat = { soort: 'pauze', begin: new Date(vorigEinde), minuten: min };
      }
    }
    if (gat?.soort === 'tussenuur' && gat.van === null && oorzaak.length) {
      // No lesson hours from the gap itself: take them from the cancelled lessons.
      const u2 = oorzaak.map(uren).filter((x): x is [number, number] => !!x);
      if (u2.length) {
        gat.van = Math.min(...u2.map((x) => x[0]));
        gat.tot = Math.max(...u2.map((x) => x[1]));
      }
    }
    // Cancelled lessons that don't leave a free period (e.g. replaced by another lesson) stay normal rows.
    if (vervangen) {
      // Break first, then the cancelled lesson right above the one that took its place.
      if (gat) rijen.push(gat);
      for (const v of wacht) rijen.push({ soort: 'les', les: v });
    } else {
      if (gat?.soort !== 'tussenuur') for (const v of wacht) rijen.push({ soort: 'les', les: v });
      if (gat) rijen.push(gat);
    }
    wacht = [];
    rijen.push({ soort: 'les', les });
    if (!les.vervallen) {
      if (u) vorigUur = Math.max(vorigUur ?? 0, u[1]);
      vorigEinde = Math.max(vorigEinde ?? 0, ms(les.einde));
    }
  }
  for (const v of wacht) rijen.push({ soort: 'les', les: v });
  return rijen;
}

/** Does `les` take the place of cancelled lesson `w`: same lesson hour, or overlapping in time? */
function neemtPlek(w: Les, les: Les) {
  const a = uren(w);
  const b = uren(les);
  if (a && b && a[0] <= b[1] && b[0] <= a[1]) return true;
  return ms(w.start) < ms(les.einde) && ms(les.start) < ms(w.einde);
}

/** Subjects of the cancelled lessons behind a free period: "Wiskunde vervalt". */
export function uitvalTekst(vervallen: Les[]) {
  const vakken = [...new Set(vervallen.map((l) => l.vak || l.omschrijving))];
  if (!vakken.length) return '';
  return `${vakken.join(', ')} ${vakken.length === 1 ? L('vervalt', 'cancelled') : L('vervallen', 'cancelled')}`;
}

/** "Tussenuur" / "Tussenuren" and the hour label ("3", "3-4" or ""). */
export function tussenuurTekst(r: { van: number | null; tot: number | null }) {
  const meer = r.van !== null && r.tot !== null && r.tot > r.van;
  return {
    uur: r.van === null ? '' : meer ? `${r.van}-${r.tot}` : String(r.van),
    tekst: meer ? L('Tussenuren', 'Free periods') : L('Tussenuur', 'Free period'),
  };
}
