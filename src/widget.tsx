/**
 * Home screen widget with the lessons of today (or the next school day once today is over).
 *
 * It reads the offline copy of the schedule (this week and next week), so it works without
 * Magister. Android asks for an update every 30 minutes; then it also tries to fetch the
 * schedule live. When the app itself loads the schedule, the widget is refreshed too.
 */
import { FlexWidget, ListWidget, registerWidgetTaskHandler, requestWidgetUpdate, TextWidget } from 'react-native-android-widget';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { Les, MagisterClient } from './api';
import { restoreSession } from './auth';
import { dagRijen, Rij, tussenuurTekst, uitvalTekst } from './dag';
import { lees, naOpslaan } from './cache';
import { log } from './log';
import { herlaadTaal, L, locale } from './taal';
import { widgetThemas } from './thema';
import { Theme } from './ui';

export const WIDGET = 'Rooster';

type Kleur = `#${string}`;
const k = (c: string) => c as Kleur;

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dagStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

type Inhoud = { soort: 'leeg'; tekst: string } | { soort: 'dag'; titel: string; lessen: Les[]; bijgewerkt: number; nu: number };

/** Today if a lesson is still to come, otherwise the next day with lessons in the stored weeks. */
async function bepaalInhoud(): Promise<Inhoud> {
  const c = await lees<Les[]>('lessen');
  if (!c) return { soort: 'leeg', tekst: L('Open Schoolzaken om je rooster op te halen', 'Open Schoolzaken to fetch your schedule') };
  const nu = new Date();
  const vandaag = dagStart(nu).getTime();
  const perDag = new Map<number, Les[]>();
  for (const l of c.data.filter((x) => !x.heleDag)) {
    const dag = dagStart(new Date(l.start)).getTime();
    if (dag < vandaag) continue;
    if (!perDag.has(dag)) perDag.set(dag, []);
    perDag.get(dag)!.push(l);
  }
  const dagen = [...perDag.keys()].sort((a, b) => a - b);
  // Today counts only while a lesson is still going or to come.
  const dag = dagen.find((d) => d > vandaag || perDag.get(d)!.some((l) => new Date(l.einde).getTime() > nu.getTime()));
  if (dag == null) return { soort: 'leeg', tekst: L('Geen lessen meer in de opgeslagen weken', 'No more lessons in the stored weeks') };

  const d = new Date(dag);
  const morgen = dagStart(new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + 1)).getTime();
  const weekdag = d.toLocaleDateString(locale(), { weekday: 'long' });
  const naam =
    dag === vandaag
      ? L('Vandaag', 'Today')
      : dag === morgen
        ? L('Morgen', 'Tomorrow')
        : weekdag.charAt(0).toUpperCase() + weekdag.slice(1);
  return {
    soort: 'dag',
    titel: `${naam} · ${d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }).replace('.', '')}`,
    lessen: perDag.get(dag)!.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()),
    bijgewerkt: c.tijd,
    nu: nu.getTime(),
  };
}

function Label({ tekst, kleur, achter }: { tekst: string; kleur: string; achter: string }) {
  return (
    <TextWidget
      text={tekst}
      style={{
        fontSize: 11,
        fontWeight: '700',
        color: k(kleur),
        backgroundColor: k(achter),
        borderRadius: 8,
        paddingHorizontal: 7,
        paddingVertical: 3,
        marginLeft: 6,
      }}
    />
  );
}

function LesRij({ t, l, actief }: { t: Theme; l: Les; actief: boolean }) {
  const toets = l.infoType >= 2 && l.infoType <= 5;
  const sub = [`${hhmm(new Date(l.start))}–${hhmm(new Date(l.einde))}`, l.lokaal].filter(Boolean).join(' · ');
  return (
    // List items ignore margins, so the gap between rows comes from this outer padding.
    <FlexWidget clickAction="OPEN_APP" style={{ width: 'match_parent', paddingBottom: 6 }}>
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          width: 'match_parent',
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: k(t.card),
          borderRadius: 12,
          paddingVertical: 6,
          paddingHorizontal: 10,
          borderLeftWidth: 3,
          borderLeftColor: k(l.vervallen ? t.bad : l.gewijzigd ? t.warn : actief ? t.accent : t.card),
        }}
      >
        <TextWidget
          text={l.lesuur || '·'}
          style={{
            fontSize: 13,
            fontWeight: '700',
            color: k(t.text),
            backgroundColor: k(t.bg),
            borderRadius: 8,
            width: 34,
            paddingVertical: 4,
            textAlign: 'center',
          }}
        />
        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginLeft: 10 }}>
          <TextWidget
            text={l.vak || l.omschrijving}
            maxLines={1}
            truncate="END"
            style={{ fontSize: 14, fontWeight: '700', color: k(l.vervallen ? t.sub : t.text) }}
          />
          <TextWidget text={sub} maxLines={1} truncate="END" style={{ fontSize: 12, color: k(t.sub) }} />
        </FlexWidget>
        {l.vervallen ? (
          <Label tekst={L('Vervalt', 'Cancelled')} kleur={t.bad} achter={t.badBg} />
        ) : l.gewijzigd ? (
          <Label tekst={L('Gewijzigd', 'Changed')} kleur={t.warn} achter={t.warnBg} />
        ) : toets ? (
          <Label tekst={L('Toets', 'Test')} kleur={t.bad} achter={t.badBg} />
        ) : l.infoType > 0 && l.huiswerk ? (
          <Label tekst={L('Huiswerk', 'Homework')} kleur={t.accent} achter={t.accentBg} />
        ) : null}
      </FlexWidget>
    </FlexWidget>
  );
}

/** Free period (dashed outline) or break (thin line), like in the Rooster tab. */
function GatRij({ t, r }: { t: Theme; r: Exclude<Rij, { soort: 'les' }> }) {
  if (r.soort === 'pauze') {
    return (
      <FlexWidget clickAction="OPEN_APP" style={{ width: 'match_parent', paddingBottom: 6 }}>
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10 }}>
          <TextWidget text="☕" style={{ fontSize: 12, width: 34, textAlign: 'center', color: k(t.sub) }} />
          <TextWidget text={`${L('Pauze', 'Break')} · ${r.minuten} min`} style={{ fontSize: 12, color: k(t.sub), marginLeft: 10 }} />
          <FlexWidget style={{ flex: 1, height: 1, backgroundColor: k(t.line), marginLeft: 10 }} />
        </FlexWidget>
      </FlexWidget>
    );
  }
  const { uur, tekst } = tussenuurTekst(r);
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ width: 'match_parent', paddingBottom: 6 }}>
      <FlexWidget
        style={{
          width: 'match_parent',
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 10,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: k(t.line),
        }}
      >
        <TextWidget text={uur} style={{ fontSize: 13, fontWeight: '700', width: 34, textAlign: 'center', color: k(t.sub) }} />
        <TextWidget text={tekst} style={{ fontSize: 13, color: k(t.sub), marginLeft: 10 }} />
        {r.vervallen.length > 0 && (
          <TextWidget text={` · ${uitvalTekst(r.vervallen)}`} maxLines={1} truncate="END" style={{ fontSize: 12, color: k(t.bad) }} />
        )}
      </FlexWidget>
    </FlexWidget>
  );
}

function RoosterWidget({ t, inhoud }: { t: Theme; inhoud: Inhoud }) {
  const kop = inhoud.soort === 'dag' ? inhoud.titel : L('Rooster', 'Schedule');
  // The lesson that is going on now, or the first one still to come.
  const actief =
    inhoud.soort === 'dag' ? inhoud.lessen.find((l) => !l.vervallen && new Date(l.einde).getTime() > inhoud.nu)?.id : undefined;
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        backgroundColor: k(t.bg),
        borderRadius: 22,
        padding: 12,
      }}
    >
      <FlexWidget
        style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 8, paddingHorizontal: 2 }}
      >
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={kop} maxLines={1} style={{ fontSize: 16, fontWeight: '700', color: k(t.text) }} />
        </FlexWidget>
        {inhoud.soort === 'dag' && (
          <TextWidget text={`${L('bijgewerkt', 'updated')} ${hhmm(new Date(inhoud.bijgewerkt))}`} style={{ fontSize: 11, color: k(t.sub) }} />
        )}
      </FlexWidget>
      {inhoud.soort === 'leeg' ? (
        <TextWidget text={inhoud.tekst} style={{ fontSize: 13, color: k(t.sub), marginTop: 8 }} />
      ) : (
        <ListWidget style={{ height: 'match_parent', width: 'match_parent' }}>
          {dagRijen(inhoud.lessen).map((r, i) =>
            r.soort === 'les' ? (
              <LesRij key={r.les.id} t={t} l={r.les} actief={r.les.id === actief} />
            ) : (
              <GatRij key={`${r.soort}-${i}`} t={t} r={r} />
            ),
          )}
        </ListWidget>
      )}
    </FlexWidget>
  );
}

async function teken() {
  // The widget may run apart from the app: pick up the current language choice.
  herlaadTaal();
  const inhoud = await bepaalInhoud();
  const t = widgetThemas();
  return { light: <RoosterWidget t={t.light} inhoud={inhoud} />, dark: <RoosterWidget t={t.dark} inhoud={inhoud} /> };
}

/** Redraw all placed widgets (no-op when none is placed). */
export async function werkWidgetBij() {
  try {
    await requestWidgetUpdate({ widgetName: WIDGET, renderWidget: teken, widgetNotFound: () => {} });
  } catch (e: any) {
    log(`Widget bijwerken mislukt: ${e?.message ?? e}`, true);
  }
}

/** Fetch this week and next week live; storing them redraws the widget. Gives up after 20 s. */
async function haalLive() {
  const session = await restoreSession();
  if (!session) return;
  const client = new MagisterClient(session, () => {});
  const nu = new Date();
  const maandag = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - ((nu.getDay() + 6) % 7));
  const zondag = new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + 13);
  await Promise.race([
    client.afspraken(maandag, zondag),
    new Promise((_, nee) => setTimeout(() => nee(new Error('time-out')), 20_000)),
  ]);
}

async function widgetTaskHandler({ widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED') return;
  renderWidget(await teken());
  if (widgetAction === 'WIDGET_UPDATE' || widgetAction === 'WIDGET_ADDED') {
    try {
      await haalLive();
      renderWidget(await teken());
    } catch (e: any) {
      log(`Widget: rooster ophalen mislukt: ${e?.message ?? e}`);
    }
  }
}

registerWidgetTaskHandler(widgetTaskHandler);
naOpslaan('lessen', () => {
  werkWidgetBij();
});
