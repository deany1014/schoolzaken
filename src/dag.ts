/** Lessons of one day as rows, with free periods and breaks in between. Used by the Rooster tab and the widget. */
import type { Les } from './api';

/** "3-4" → [3, 4], "5" → [5, 5], "" → null */
export function uren(les: Les): [number, number] | null {
  const m = les.lesuur.match(/^(\d+)(?:-(\d+))?$/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
}

/** Gaps up to this many minutes are a break, longer ones a free period. */
export const MAX_PAUZE = 30;

export type Rij =
  | { soort: 'les'; les: Les }
  /** van/tot = lesson hours, null when the school doesn't give hours. */
  | { soort: 'tussenuur'; van: number | null; tot: number | null }
  | { soort: 'pauze'; begin: Date; minuten: number };

const ms = (d: Date) => new Date(d).getTime();

export function dagRijen(lessen: Les[]): Rij[] {
  const rijen: Rij[] = [];
  let vorigUur: number | null = null;
  let vorigEinde: number | null = null;
  for (const les of lessen) {
    if (les.heleDag) {
      rijen.push({ soort: 'les', les });
      continue;
    }
    const u = uren(les);
    if (vorigEinde !== null) {
      const gat = Math.round((ms(les.start) - vorigEinde) / 60000);
      if (u && vorigUur !== null && u[0] > vorigUur + 1) {
        // A lesson hour without a lesson: free period, also when it's shorter than a full hour.
        rijen.push({ soort: 'tussenuur', van: vorigUur + 1, tot: u[0] - 1 });
      } else if (gat > 0 && gat <= MAX_PAUZE) {
        rijen.push({ soort: 'pauze', begin: new Date(vorigEinde), minuten: gat });
      } else if (gat > MAX_PAUZE) {
        rijen.push({ soort: 'tussenuur', van: null, tot: null });
      }
    }
    rijen.push({ soort: 'les', les });
    if (u) vorigUur = Math.max(vorigUur ?? 0, u[1]);
    vorigEinde = Math.max(vorigEinde ?? 0, ms(les.einde));
  }
  return rijen;
}

/** "Tussenuur" / "Tussenuren" and the hour label ("3", "3-4" or ""). */
export function tussenuurTekst(r: { van: number | null; tot: number | null }) {
  const meer = r.van !== null && r.tot !== null && r.tot > r.van;
  return {
    uur: r.van === null ? '' : meer ? `${r.van}-${r.tot}` : String(r.van),
    tekst: meer ? 'Tussenuren' : 'Tussenuur',
  };
}
