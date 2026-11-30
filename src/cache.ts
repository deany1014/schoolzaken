/**
 * Copy of the last Magister data on the phone, so the app still shows something when
 * Magister is down or there is no internet. Stored in the app's private folder (no backup,
 * other apps can't read it) and wiped on logout.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { log } from './log';

const map = () => new Directory(Paths.document, 'cache');
const bestand = (sleutel: string) => new File(map(), `${sleutel.replace(/[^a-z0-9-]/gi, '_')}.json`);

type Opgeslagen<T> = { tijd: number; data: T };

// Others (the widget) can react when something is stored.
const luisteraars = new Map<string, Set<() => void>>();
export function naOpslaan(sleutel: string, cb: () => void) {
  if (!luisteraars.has(sleutel)) luisteraars.set(sleutel, new Set());
  luisteraars.get(sleutel)!.add(cb);
}

// Dates become strings in JSON; turn ISO timestamps back into Date.
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const reviver = (_k: string, v: unknown) => (typeof v === 'string' && ISO.test(v) ? new Date(v) : v);

export async function bewaar<T>(sleutel: string, data: T): Promise<void> {
  try {
    const d = map();
    if (!d.exists) d.create({ idempotent: true, intermediates: true });
    const f = bestand(sleutel);
    if (!f.exists) f.create();
    await f.write(JSON.stringify({ tijd: Date.now(), data } satisfies Opgeslagen<T>));
    luisteraars.get(sleutel)?.forEach((cb) => cb());
  } catch (e: any) {
    log(`Cache opslaan mislukt (${sleutel}): ${e?.message ?? e}`, true);
  }
}

export async function lees<T>(sleutel: string): Promise<Opgeslagen<T> | null> {
  try {
    const f = bestand(sleutel);
    if (!f.exists) return null;
    return JSON.parse(await f.text(), reviver);
  } catch {
    return null;
  }
}

/** On logout: remove everything. */
export function wisCache() {
  try {
    const d = map();
    if (d.exists) d.delete();
  } catch {}
}
