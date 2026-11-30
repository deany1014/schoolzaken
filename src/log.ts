/**
 * In-app log for troubleshooting, viewable under Instellingen → Logs.
 * Only stores in memory (gone when the app closes) and never stores grades, names or tokens:
 * just endpoints (with ids masked), status codes, timings and the *shape* of responses.
 */
export type LogRegel = { tijd: Date; fout: boolean; tekst: string };

const MAX = 300;
const regels: LogRegel[] = [];

export function log(tekst: string, fout = false) {
  regels.push({ tijd: new Date(), fout, tekst });
  if (regels.length > MAX) regels.splice(0, regels.length - MAX);
  // Only in development: release builds write nothing to logcat.
  if (__DEV__) console.log(`[Schoolzaken]${fout ? 'FOUT ' : ''}${tekst}`);
}

export const logs = () => [...regels];
export const wisLogs = () => {
  regels.length = 0;
};

/** Replace long numbers (person ids etc.) in a path with "…". */
export const maskeer = (path: string) => path.replace(/\d{4,}/g, '…');

/** Describe the structure of a response: keys and types, no values. */
export function vorm(data: unknown): string {
  const shape = (o: any, diepte: number): any => {
    if (Array.isArray(o)) return o.length ? [`${o.length}x`, shape(o[0], diepte)] : [];
    if (o && typeof o === 'object') {
      if (diepte > 2) return '{…}';
      return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v, diepte + 1)]));
    }
    return o === null ? 'null' : typeof o;
  };
  const s = JSON.stringify(shape(data, 0));
  return s.length > 1500 ? s.slice(0, 1500) + '…' : s;
}

export function logsAlsTekst() {
  return regels
    .map((r) => `${r.tijd.toLocaleTimeString('nl-NL')} ${r.fout ? 'FOUT ' : ''}${r.tekst}`)
    .join('\n');
}

// Also catch crashes in JS code.
const g = globalThis as any;
const vorige = g.ErrorUtils?.getGlobalHandler?.();
g.ErrorUtils?.setGlobalHandler?.((e: any, fataal?: boolean) => {
  log(`${fataal ? 'Crash' : 'Fout'}: ${e?.message ?? e}`, true);
  vorige?.(e, fataal);
});
