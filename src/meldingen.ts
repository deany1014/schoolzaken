/**
 * Notifications for cancelled/changed lessons and new grades.
 *
 * There is no server: Android wakes this app roughly every 15 minutes (often less often with
 * battery saving), the app asks Magister itself, compares with what it saw last time and
 * shows a local notification. Stored between runs: only lesson ids and grade column ids
 * that were already reported, never grades, names or texts.
 */
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { Les, MagisterClient } from './api';
import { restoreSession } from './auth';
import { herlaadTaal, L, locale } from './taal';

export const TAAK = 'schoolzaken-controle';
const KEY_INSTELLINGEN = 'meldingen.instellingen';
const KEY_GEZIEN = 'meldingen.gezien';
const KEY_LAATST = 'meldingen.laatst';

export type MeldInstellingen = { uitval: boolean; cijfers: boolean; cijferTonen: boolean };
const STANDAARD: MeldInstellingen = { uitval: false, cijfers: false, cijferTonen: false };

/** What was already seen/reported. null = not tracked yet (then we only take a baseline). */
type Gezien = { lessen: string[] | null; cijfers: number[] | null };

export async function leesInstellingen(): Promise<MeldInstellingen> {
  try {
    return { ...STANDAARD, ...JSON.parse((await SecureStore.getItemAsync(KEY_INSTELLINGEN)) ?? '{}') };
  } catch {
    return STANDAARD;
  }
}

async function leesGezien(): Promise<Gezien> {
  try {
    const g = JSON.parse((await SecureStore.getItemAsync(KEY_GEZIEN)) ?? 'null');
    return { lessen: g?.lessen ?? null, cijfers: g?.cijfers ?? null };
  } catch {
    return { lessen: null, cijfers: null };
  }
}

export async function laatsteControle(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_LAATST);
}

// ---------- notifications ----------

let kanalenKlaar = false;
async function kanalen() {
  if (kanalenKlaar || Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('rooster', {
    name: L('Roosterwijzigingen', 'Schedule changes'),
    description: L('Als een les vervalt of verandert', 'When a lesson is cancelled or changed'),
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync('cijfers', {
    name: L('Nieuwe cijfers', 'New grades'),
    importance: AndroidImportance.HIGH,
  });
  kanalenKlaar = true;
}

async function stuur(kanaal: 'rooster' | 'cijfers', title: string, body: string, tab: string) {
  await kanalen();
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { tab } },
    trigger: Platform.OS === 'android' ? { channelId: kanaal } : null,
  });
}

/** Ask for permission (Android 13+ shows a pop-up). Returns whether notifications may be shown. */
export async function vraagToestemming(): Promise<boolean> {
  const huidig = await Notifications.getPermissionsAsync();
  if (huidig.granted) return true;
  const nieuw = await Notifications.requestPermissionsAsync();
  return nieuw.granted;
}

// Show notifications as a banner too while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// ---------- the check itself ----------

const dagTekst = (d: Date) => {
  const vandaag = new Date();
  const morgen = new Date(vandaag.getFullYear(), vandaag.getMonth(), vandaag.getDate() + 1);
  if (d.toDateString() === vandaag.toDateString()) return L('Vandaag', 'Today');
  if (d.toDateString() === morgen.toDateString()) return L('Morgen', 'Tomorrow');
  const s = d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const uurTekst = (l: Les) =>
  `${l.lesuur ? L(`${l.lesuur}e uur`, `period ${l.lesuur}`) : ''}${l.lesuur ? ' · ' : ''}${l.start.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`;

/**
 * Look in Magister for new cancellations/changes and new grades, and notify about them.
 * Returns a short summary (also stored, shown in Instellingen).
 */
export async function controleer(): Promise<string> {
  // May run in the background, apart from the app: pick up the current language choice.
  herlaadTaal();
  const inst = await leesInstellingen();
  let samenvatting: string;
  try {
    samenvatting = await controleerIntern(inst);
  } catch (e: any) {
    samenvatting = `${L('mislukt', 'failed')}: ${e?.message ?? e}`;
  }
  const tijd = new Date().toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  await SecureStore.setItemAsync(KEY_LAATST, `${tijd}: ${samenvatting}`);
  return samenvatting;
}

async function controleerIntern(inst: MeldInstellingen): Promise<string> {
  if (!inst.uitval && !inst.cijfers) return L('meldingen staan uit', 'notifications are off');
  const session = await restoreSession();
  if (!session) return L('niet ingelogd', 'not logged in');
  const client = new MagisterClient(session, () => {});
  const vorig = await leesGezien();
  const nieuw: Gezien = { lessen: null, cijfers: null };
  let aantal = 0;

  if (inst.uitval) {
    const nu = new Date();
    const van = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate());
    const tot = new Date(van.getFullYear(), van.getMonth(), van.getDate() + 7);
    const lessen = (await client.afspraken(van, tot)).filter(
      (l) => l.einde.getTime() > nu.getTime() && (l.vervallen || l.gewijzigd),
    );
    if (client.verouderd != null) throw new Error(L('Magister niet bereikbaar', "Magister can't be reached"));
    const sleutel = (l: Les) => `${l.id}:${l.vervallen ? 'v' : 'g'}:${l.lokaal}`;
    if (vorig.lessen) {
      const bekend = new Set(vorig.lessen);
      for (const l of lessen.filter((x) => !bekend.has(sleutel(x))).slice(0, 5)) {
        await stuur(
          'rooster',
          `${l.vervallen ? L('Les vervalt', 'Lesson cancelled') : L('Roosterwijziging', 'Schedule change')}: ${l.vak || l.omschrijving}`,
          `${dagTekst(l.start)}, ${uurTekst(l)}${!l.vervallen && l.lokaal ? ` · ${L('lokaal', 'room')} ${l.lokaal}` : ''}`,
          'rooster',
        );
        aantal++;
      }
    }
    nieuw.lessen = lessen.map(sleutel);
  }

  if (inst.cijfers) {
    const cijfers = (await client.laatsteCijfers()).slice(0, 25).filter((c) => c.kolomId);
    if (client.verouderd != null) throw new Error(L('Magister niet bereikbaar', "Magister can't be reached"));
    if (vorig.cijfers) {
      const bekend = new Set(vorig.cijfers);
      const nieuwe = cijfers.filter((c) => !bekend.has(c.kolomId));
      if (nieuwe.length > 3) {
        await stuur('cijfers', L(`${nieuwe.length} nieuwe cijfers`, `${nieuwe.length} new grades`), [...new Set(nieuwe.map((c) => c.vak))].join(', '), 'cijfers');
        aantal++;
      } else {
        for (const c of nieuwe) {
          await stuur(
            'cijfers',
            `${L('Nieuw cijfer', 'New grade')}: ${c.vak}`,
            inst.cijferTonen ? `${c.waarde}${c.omschrijving ? ` · ${c.omschrijving}` : ''}` : c.omschrijving || L('Tik om te bekijken', 'Tap to view'),
            'cijfers',
          );
          aantal++;
        }
      }
    }
    nieuw.cijfers = cijfers.map((c) => c.kolomId);
  }

  await SecureStore.setItemAsync(KEY_GEZIEN, JSON.stringify(nieuw));
  const eersteKeer = (inst.uitval && !vorig.lessen) || (inst.cijfers && !vorig.cijfers);
  if (eersteKeer && aantal === 0) return L('beginstand opgeslagen', 'baseline saved');
  if (!aantal) return L('niets nieuws', 'nothing new');
  return L(`${aantal} melding${aantal > 1 ? 'en' : ''} gestuurd`, `${aantal} notification${aantal > 1 ? 's' : ''} sent`);
}

// ---------- background task ----------

// Must be defined when the JS bundle loads, also when Android starts the app only for this task.
TaskManager.defineTask(TAAK, async () => {
  try {
    await controleer();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Save settings and switch the background check on or off accordingly. */
export async function zetInstellingen(inst: MeldInstellingen) {
  const vorig = await leesInstellingen();
  await SecureStore.setItemAsync(KEY_INSTELLINGEN, JSON.stringify(inst));
  // Something switched off: forget what we saw, so switching it on later starts with a fresh baseline.
  const gezien = await leesGezien();
  await SecureStore.setItemAsync(
    KEY_GEZIEN,
    JSON.stringify({ lessen: inst.uitval ? gezien.lessen : null, cijfers: inst.cijfers ? gezien.cijfers : null }),
  );
  const aan = inst.uitval || inst.cijfers;
  const geregistreerd = await TaskManager.isTaskRegisteredAsync(TAAK);
  if (aan && !geregistreerd) await BackgroundTask.registerTaskAsync(TAAK, { minimumInterval: 15 });
  if (!aan && geregistreerd) await BackgroundTask.unregisterTaskAsync(TAAK);
  // Newly switched on: take a baseline right away, so the first background run can already notify.
  if ((inst.uitval && !vorig.uitval) || (inst.cijfers && !vorig.cijfers)) await controleer();
}

/** On logout: stop everything and forget what was seen. */
export async function meldingenUit() {
  await SecureStore.deleteItemAsync(KEY_GEZIEN);
  await SecureStore.deleteItemAsync(KEY_LAATST);
  await SecureStore.setItemAsync(KEY_INSTELLINGEN, JSON.stringify(STANDAARD));
  if (await TaskManager.isTaskRegisteredAsync(TAAK)) await BackgroundTask.unregisterTaskAsync(TAAK);
}

/** Show a test notification, to check that notifications arrive. */
export async function testMelding() {
  await stuur('rooster', L('Testmelding', 'Test notification'), L('Zo zien meldingen van Schoolzaken eruit 👋', 'This is what Schoolzaken notifications look like 👋'), 'rooster');
}
