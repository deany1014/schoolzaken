/**
 * Toegang tot de Magister API van je school. Alles is alleen-lezen, op één ding na: je eigen
 * (persoonlijke) afspraken toevoegen en verwijderen, net als in de officiële app.
 */
import { ensureFresh, Session, TokenGeweigerd } from './auth';
import { bewaar, lees } from './cache';
import { log, maskeer, vorm } from './log';
import { L } from './taal';

export class SessionExpired extends Error {}

export type Les = {
  id: number;
  start: Date;
  einde: Date;
  lesuur: string; // "3" of "3-4", leeg als onbekend
  vak: string;
  omschrijving: string;
  lokaal: string;
  docent: string;
  vervallen: boolean;
  gewijzigd: boolean;
  heleDag: boolean;
  infoType: number; // 0 geen, 1 huiswerk, 2 proefwerk, 3 tentamen, 4 SO, 5 MO, 6 info
  huiswerk: string; // platte tekst, uit Inhoud (HTML)
  afgerond: boolean;
  /** Your own (personal) appointment, made in Magister or in this app; you can delete it. */
  eigen?: boolean;
  /** When the teacher added the homework/test to this lesson, and last changed it. */
  taakToegevoegd?: Date | null;
  taakGewijzigd?: Date | null;
};

/** Magister date, or null when missing or a placeholder like 0001-01-01. */
function datumOfNull(v: unknown): Date | null {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) || d.getFullYear() < 2000 ? null : d;
}

/** A new personal appointment, as filled in on the form. */
export type NieuweAfspraak = {
  titel: string;
  start: Date;
  einde: Date;
  heleDag: boolean;
  locatie: string;
  beschrijving: string;
};

const htmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export type Cijfer = {
  kolomId: number;
  vak: string;
  vakCode: string;
  omschrijving: string;
  waarde: string;
  weegfactor: number | null;
  ingevoerdOp: Date | null;
  voldoende: boolean | null;
  teltMee: boolean;
};

const INFO_LABEL: Record<number, [string, string]> = {
  1: ['Huiswerk', 'Homework'],
  2: ['Proefwerk', 'Test'],
  3: ['Tentamen', 'Exam'],
  4: ['SO', 'Quiz'],
  5: ['MO', 'Oral test'],
  6: ['Info', 'Info'],
  7: ['Aantekening', 'Note'],
};
/** Label for a lesson's info type ("Huiswerk", "Proefwerk", …). */
export const infoLabel = (type: number) => {
  const l = INFO_LABEL[type];
  return l ? L(l[0], l[1]) : 'Info';
};

const tijdstip = (d: Date) => new Date(d).getTime();

/** This week and next week (Monday 00:00 up to two weeks later): the lessons kept offline. */
function lesVenster(): [number, number] {
  const nu = new Date();
  const maandag = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - ((nu.getDay() + 6) % 7));
  return [maandag.getTime(), new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + 14).getTime()];
}
const eindVanDag = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();

/** Houdt de sessie bij en ververst tokens automatisch. */
export class MagisterClient {
  private persoonId: number | null = null;
  constructor(
    private session: Session,
    private onSession: (s: Session) => void,
  ) {}

  // ---------- offline ----------

  /** null = live data; a timestamp = Magister unreachable, showing the copy from that moment. */
  verouderd: number | null = null;
  private luisteraars = new Set<(v: number | null) => void>();
  onVerouderd(cb: (v: number | null) => void): () => void {
    this.luisteraars.add(cb);
    return () => {
      this.luisteraars.delete(cb);
    };
  }
  private zetVerouderd(v: number | null) {
    if (v === this.verouderd) return;
    this.verouderd = v;
    this.luisteraars.forEach((cb) => cb(v));
  }

  /** Fetch live and keep a copy; when Magister can't be reached, return the copy instead. */
  private async metCache<T>(sleutel: string, haal: () => Promise<T>, gebruik?: (oud: T) => T): Promise<T> {
    try {
      const data = await haal();
      bewaar(sleutel, data);
      this.zetVerouderd(null);
      return data;
    } catch (e) {
      if (e instanceof SessionExpired) throw e;
      const c = await lees<T>(sleutel);
      if (!c) throw e;
      log(`Offline: ${sleutel} uit opgeslagen kopie`);
      this.zetVerouderd(c.tijd);
      return gebruik ? gebruik(c.data) : c.data;
    }
  }

  /** Name from the stored copy, so the header isn't empty while Magister loads (or is down). */
  async naamUitCache(): Promise<string> {
    return (await lees<{ id: number; roepnaam: string }>('account'))?.data.roepnaam ?? '';
  }

  private get<T>(path: string): Promise<T> {
    return this.verzoek<T>('GET', path);
  }

  /**
   * One request to Magister. Only GET is used for reading; POST/DELETE only for your own
   * appointments. The log gets the method, path (ids masked) and status, never the body.
   */
  private async verzoek<T>(methode: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const naam = maskeer(path.split('?')[0]);
    try {
      this.session = await ensureFresh(this.session);
      this.onSession(this.session);
    } catch (e: any) {
      log(`Token verversen mislukt: ${e?.message ?? e}`, true);
      if (e instanceof TokenGeweigerd) throw new SessionExpired(L('Je sessie is verlopen, log opnieuw in', 'Your session has expired, please log in again'));
      throw new Error(L('Magister is even niet bereikbaar. Probeer het later opnieuw.', "Magister can't be reached right now. Please try again later."));
    }
    const t0 = Date.now();
    let res: Response;
    try {
      res = await fetch(`https://${this.session.schoolHost}/api/${path}`, {
        method: methode,
        headers: {
          Authorization: `Bearer ${this.session.accessToken}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e: any) {
      log(`${methode} ${naam} → netwerkfout: ${e?.message ?? e}`, true);
      throw new Error(L('Geen verbinding met Magister', 'No connection to Magister'));
    }
    const ms = Date.now() - t0;
    if (!res.ok) {
      log(`${methode} ${naam} → ${res.status} (${ms} ms)`, true);
      if (res.status === 401) throw new SessionExpired(L('Je sessie is verlopen, log opnieuw in', 'Your session has expired, please log in again'));
      if (res.status === 403)
        throw new Error(L('Magister staat dit niet toe voor jouw account.', "Magister doesn't allow this for your account."));
      if (res.status >= 500)
        throw new Error(
          L(
            `Magister is even niet bereikbaar (fout ${res.status}), waarschijnlijk onderhoud. Probeer het later opnieuw.`,
            `Magister can't be reached right now (error ${res.status}), probably maintenance. Please try again later.`,
          ),
        );
      throw new Error(L(`Magister gaf fout ${res.status} op ${naam}`, `Magister returned error ${res.status} for ${naam}`));
    }
    if (methode !== 'GET') {
      log(`${methode} ${naam} → ${res.status} (${ms} ms)`);
      const tekst = await res.text();
      return (tekst ? JSON.parse(tekst) : null) as T;
    }
    const data = await res.json();
    log(`GET ${naam} → ${res.status} (${ms} ms) ${vorm(data)}`);
    return data;
  }

  async naam(): Promise<string> {
    const acc = await this.account();
    return acc.roepnaam;
  }

  /** Person id, first name and whether you may make appointments (null = Magister doesn't say). */
  private async account() {
    const acc = await this.metCache('account', async () => {
      const a = await this.get<any>('account');
      const groepen: any[] = a?.Groep ?? a?.Groepen ?? [];
      const privileges: any[] = groepen.flatMap((g) => g?.Privileges ?? []);
      const afspraken = privileges.find((p) => String(p?.Naam ?? '').toLowerCase() === 'afspraken');
      return {
        id: (a?.Persoon?.Id ?? null) as number | null,
        roepnaam: (a?.Persoon?.Roepnaam ?? '') as string,
        afspraakMaken: privileges.length
          ? ((afspraken?.AccessType ?? []) as string[]).some((t) => String(t).toLowerCase() === 'create')
          : null,
      };
    });
    this.persoonId = acc.id;
    return acc;
  }

  /** Whether the + button for your own appointments should show. Unknown counts as yes. */
  async magAfsprakenMaken(): Promise<boolean> {
    try {
      return (await this.account()).afspraakMaken !== false;
    } catch {
      return true;
    }
  }

  /** Add a personal appointment, the way the official Magister app does it. */
  async maakAfspraak(a: NieuweAfspraak): Promise<void> {
    const id = await this.pid();
    const begin = a.heleDag ? new Date(a.start.getFullYear(), a.start.getMonth(), a.start.getDate()) : a.start;
    const einde = a.heleDag ? new Date(a.einde.getFullYear(), a.einde.getMonth(), a.einde.getDate() + 1) : a.einde;
    const inhoud = a.beschrijving.trim()
      ? `<p>${htmlEscape(a.beschrijving.trim()).replace(/\r?\n/g, '<br>')}</p>`
      : null;
    await this.verzoek('POST', `personen/${id}/afspraken`, {
      Id: -1,
      Start: begin.toISOString(),
      Einde: einde.toISOString(),
      DuurtHeleDag: a.heleDag,
      Omschrijving: a.titel.trim(),
      Lokatie: a.locatie.trim(),
      Inhoud: inhoud,
      // Persoonlijk, handmatig geroosterd, geen huiswerk, weergave "vrij": as in the official app.
      Type: 1,
      Status: 2,
      InfoType: 0,
      WeergaveType: 1,
      Subtype: 0,
      HeeftBijlagen: false,
      Aantekening: null,
      Afgerond: false,
      Vakken: [],
      Docenten: [],
      Bijlagen: [],
      OpdrachtId: 0,
      IsOnlineDeelname: false,
    });
  }

  /** Delete one of your own appointments. */
  /**
   * When the homework/test of one lesson was added and changed. The schedule list may leave these
   * out, so they're asked from the lesson itself. Logs only which fields exist, no values.
   */
  async taakMomenten(afspraakId: number): Promise<{ taakToegevoegd: Date | null; taakGewijzigd: Date | null }> {
    const id = await this.pid();
    const a = await this.verzoek<any>('GET', `personen/${id}/afspraken/${afspraakId}`);
    const velden = Object.keys(a ?? {}).filter((k) => /taak|aangemaakt|gewijzigd|toegevoegd|datum/i.test(k));
    log(`Afspraak-detail: velden met tijden: ${velden.join(', ') || 'geen'}`);
    return { taakToegevoegd: datumOfNull(a?.TaakAangemaaktOp), taakGewijzigd: datumOfNull(a?.TaakGewijzigdOp) };
  }

  async verwijderAfspraak(afspraakId: number): Promise<void> {
    const id = await this.pid();
    await this.verzoek('DELETE', `personen/${id}/afspraken/${afspraakId}`);
  }

  private async pid(): Promise<number> {
    if (this.persoonId == null) await this.naam();
    if (this.persoonId == null) throw new Error(L('Kon je leerling-ID niet vinden', "Couldn't find your student ID"));
    return this.persoonId;
  }

  /** Rooster + huiswerk tussen twee datums (inclusief). Deze en volgende week blijven offline bewaard. */
  async afspraken(van: Date, tot: Date): Promise<Les[]> {
    const vanT = van.getTime();
    const totT = eindVanDag(tot);
    try {
      const lessen = await this.haalAfspraken(van, tot);
      this.bewaarLessen(vanT, totT, lessen);
      this.zetVerouderd(null);
      return lessen;
    } catch (e) {
      if (e instanceof SessionExpired) throw e;
      const [ws, we] = lesVenster();
      const c = await lees<Les[]>('lessen');
      // Only answer from the copy when the asked period lies (partly) in the stored weeks.
      if (!c || totT <= ws || vanT >= we) throw e;
      log('Offline: rooster uit opgeslagen kopie');
      this.zetVerouderd(c.tijd);
      return c.data.filter((l) => tijdstip(l.start) >= vanT && tijdstip(l.start) < totT);
    }
  }

  /** Replace the stored lessons of the fetched period, keep only this week and next week. */
  private async bewaarLessen(vanT: number, totT: number, lessen: Les[]) {
    const [ws, we] = lesVenster();
    if (totT <= ws || vanT >= we) return;
    const binnen = (l: Les) => tijdstip(l.start) >= ws && tijdstip(l.start) < we;
    const oud = (await lees<Les[]>('lessen'))?.data ?? [];
    const blijft = oud.filter((l) => binnen(l) && !(tijdstip(l.start) >= vanT && tijdstip(l.start) < totT));
    const alles = [...blijft, ...lessen.filter(binnen)].sort((a, b) => tijdstip(a.start) - tijdstip(b.start));
    await bewaar('lessen', alles);
  }

  private async haalAfspraken(van: Date, tot: Date): Promise<Les[]> {
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/afspraken?van=${ymd(van)}&tot=${ymd(tot)}`);
    const items: any[] = data?.Items ?? data?.items ?? [];
    if (items[0]) log(`Afspraken: velden met tijden: ${Object.keys(items[0]).filter((k) => /taak|aangemaakt|gewijzigd|toegevoegd/i.test(k)).join(', ') || 'geen'}`);
    return items
      .map((a): Les => {
        const status: number = a.Status ?? 0;
        const van = a.LesuurVan, totMet = a.LesuurTotMet;
        return {
          id: a.Id,
          start: new Date(a.Start),
          einde: new Date(a.Einde ?? a.Eind),
          lesuur: van ? (totMet && totMet !== van ? `${van}-${totMet}` : `${van}`) : '',
          vak: a.Vakken?.[0]?.Naam ?? a.Omschrijving ?? '',
          omschrijving: a.Omschrijving ?? '',
          lokaal: a.Lokalen?.map((l: any) => l.Naam).join(', ') || a.Lokatie || '',
          docent: a.Docenten?.map((d: any) => d.Docentcode || d.Naam).join(', ') ?? '',
          // 4 = vervallen (handmatig), 5 = vervallen (automatisch)
          vervallen: status === 4 || status === 5,
          // 3 gewijzigd, 8 verplaatst, 9 gewijzigd + verplaatst
          gewijzigd: status === 3 || status === 8 || status === 9,
          heleDag: !!a.DuurtHeleDag,
          infoType: a.InfoType ?? 0,
          huiswerk: htmlNaarTekst(a.Inhoud ?? ''),
          afgerond: !!a.Afgerond,
          // Type 1 = Persoonlijk
          eigen: a.Type === 1,
          taakToegevoegd: datumOfNull(a.TaakAangemaaktOp),
          taakGewijzigd: datumOfNull(a.TaakGewijzigdOp),
        };
      })
      .sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  async laatsteCijfers(): Promise<Cijfer[]> {
    return this.metCache('cijfers-laatste', () => this.haalLaatsteCijfers());
  }

  private async haalLaatsteCijfers(): Promise<Cijfer[]> {
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/cijfers/laatste?top=50&skip=0`);
    const items: any[] = data?.items ?? data?.Items ?? [];
    return items.map((c): Cijfer => {
      const vak = c.vak ?? c.Vak ?? {};
      const datum = c.ingevoerdOp ?? c.IngevoerdOp ?? c.behaaldOp;
      return {
        kolomId: c.kolomId ?? c.KolomId ?? 0,
        vak: vak.omschrijving ?? vak.Omschrijving ?? vak.code ?? '',
        vakCode: (vak.code ?? vak.Code ?? '').toUpperCase(),
        omschrijving: c.omschrijving ?? c.Omschrijving ?? '',
        waarde: String(c.waarde ?? c.Waarde ?? '').trim(),
        weegfactor: c.weegfactor ?? c.Weegfactor ?? null,
        ingevoerdOp: datum ? new Date(datum) : null,
        voldoende: c.isVoldoende ?? c.IsVoldoende ?? null,
        teltMee: c.teltMee ?? c.TeltMee ?? true,
      };
    });
  }

  /** Alle inschrijvingen (één per schooljaar), oudste eerst. */
  async aanmeldingen(): Promise<Aanmelding[]> {
    if (this.aanmeldingenCache) return this.aanmeldingenCache;
    const items = await this.metCache('aanmeldingen', () => this.haalAanmeldingen());
    if (this.verouderd == null) this.aanmeldingenCache = items;
    return items;
  }
  private aanmeldingenCache: Aanmelding[] | null = null;

  private async haalAanmeldingen(): Promise<Aanmelding[]> {
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/aanmeldingen?begin=2000-01-01&einde=2100-01-01`);
    const items: Aanmelding[] = (data?.Items ?? data?.items ?? []).map((a: any): Aanmelding => ({
      id: a.Id ?? a.id,
      begin: new Date(a.Start ?? a.Begin ?? a.begin),
      einde: new Date(a.Einde ?? a.einde),
      naam: a.Studie?.Omschrijving ?? a.Lesperiode ?? '',
      groep: a.Groep?.Omschrijving ?? a.Groep?.Code ?? '',
    }));
    if (!items.length) throw new Error(L('Geen inschrijving gevonden', 'No enrolment found'));
    items.sort((x, y) => x.begin.getTime() - y.begin.getTime());
    return items;
  }

  /** De huidige inschrijving (dit schooljaar). */
  async aanmelding(): Promise<Aanmelding> {
    const items = await this.aanmeldingen();
    const nu = Date.now();
    return items.find((a) => a.begin.getTime() <= nu && nu <= a.einde.getTime()) ?? items[items.length - 1];
  }

  /**
   * Cijferoverzicht zoals in Magister: dit schooljaar plus vorige jaren, omdat de losse PTA-cijfers
   * van vorig jaar in de vorige inschrijving staan. Bij dezelfde kolom wint het nieuwste jaar.
   */
  async cijferOverzicht(): Promise<OverzichtCijfer[]> {
    return this.metCache('cijferoverzicht', () => this.haalCijferOverzicht());
  }

  private async haalCijferOverzicht(): Promise<OverzichtCijfer[]> {
    const id = await this.pid();
    const huidig = await this.aanmelding();
    const jaren = (await this.aanmeldingen()).filter((a) => a.begin.getTime() <= huidig.begin.getTime());
    const perJaar = await Promise.all(
      jaren.map((a) =>
        this.get<any>(
          `personen/${id}/aanmeldingen/${a.id}/cijfers/cijferoverzichtvooraanmelding?actievePerioden=false&alleenBerekendeKolommen=false&alleenPTAKolommen=false`,
        )
          .then((data) => ({ a, items: (data?.Items ?? data?.items ?? []) as any[] }))
          // Een oud jaar dat niet laadt mag het overzicht niet breken.
          .catch((e) => {
            if (a.id === huidig.id) throw e;
            return { a, items: [] as any[] };
          }),
      ),
    );
    const uit = new Map<string, OverzichtCijfer>();
    for (const { a, items } of perJaar) {
      for (const c of items) {
        const k = c.CijferKolom ?? {};
        const v = c.Vak ?? {};
        const p = c.CijferPeriode ?? {};
        const soort = k.KolomSoort ?? 1;
        const nummer = String(k.KolomNummer ?? '').trim() || String(k.KolomNaam ?? '').replace(/^[A-Za-z]+/, '');
        const cijfer: OverzichtCijfer = {
          aanmeldingId: a.id,
          kolomId: k.Id ?? 0,
          kolomNummer: nummer,
          kolomNaam: String(k.KolomNaam ?? ''),
          kolomKop: String(k.KolomKop ?? ''),
          kolomOmschrijving: k.KolomOmschrijving ?? '',
          // KolomSoort 1 = cijfer (ook als het uit deelcijfers bestaat), de rest berekent Magister (gemiddelde, SE).
          berekend: soort !== 1,
          pta: !!k.IsPTAKolom,
          herkansing: !!k.IsHerkansingKolom,
          periodeNaam: p.Naam ?? '',
          vakCode: String(v.Afkorting ?? '').toLowerCase(),
          vak: v.Omschrijving ?? v.Afkorting ?? '',
          vakVolgnummer: v.Volgnr ?? 0,
          waarde: String(c.CijferStr ?? '').trim(),
          voldoende: c.IsVoldoende ?? null,
          teltMee: c.TeltMee ?? true,
          inhalen: !!c.Inhalen,
          vrijstelling: !!c.Vrijstelling,
          datum: c.DatumIngevoerd ? new Date(c.DatumIngevoerd) : null,
        };
        uit.set(`${cijfer.vakCode}|${nummer || cijfer.kolomId}`, cijfer);
      }
    }
    return [...uit.values()];
  }

  /** Weging en omschrijving van één cijferkolom. */
  async kolomInfo(kolomId: number, aanmeldingId: number): Promise<KolomInfo> {
    const cached = this.kolomCache.get(kolomId);
    if (cached) return cached;
    // Weights rarely change: keep all of them in one stored list, so the calculator works offline.
    this.opgeslagenKolommen ??= lees<Record<string, KolomInfo>>('kolominfo').then((c) => c?.data ?? {});
    const opgeslagen = await this.opgeslagenKolommen;
    let info: KolomInfo;
    try {
      const id = await this.pid();
      const k = await this.get<any>(`personen/${id}/aanmeldingen/${aanmeldingId}/cijfers/extracijferkolominfo/${kolomId}`);
      info = {
        weging: Number(k?.Weging ?? k?.weging ?? 0) || 0,
        omschrijving: k?.WerkInformatieOmschrijving || k?.KolomOmschrijving || '',
      };
      opgeslagen[kolomId] = info;
      this.kolomOpslaan();
    } catch (e) {
      if (e instanceof SessionExpired || !opgeslagen[kolomId]) throw e;
      info = opgeslagen[kolomId];
    }
    this.kolomCache.set(kolomId, info);
    return info;
  }
  private kolomCache = new Map<number, KolomInfo>();
  private opgeslagenKolommen: Promise<Record<string, KolomInfo>> | null = null;
  private kolomTimer: ReturnType<typeof setTimeout> | null = null;
  /** The calculator asks for many columns at once: write the list once, shortly after. */
  private kolomOpslaan() {
    if (this.kolomTimer) clearTimeout(this.kolomTimer);
    this.kolomTimer = setTimeout(async () => {
      if (this.opgeslagenKolommen) bewaar('kolominfo', await this.opgeslagenKolommen);
    }, 1000);
  }

  /** Absenties (te laat, ziek, absent ...) tussen twee datums. */
  async absenties(van: Date, tot: Date): Promise<Absentie[]> {
    const vanT = van.getTime();
    const totT = eindVanDag(tot);
    return this.metCache('absenties', () => this.haalAbsenties(van, tot), (oud) =>
      oud.filter((a) => tijdstip(a.start) >= vanT && tijdstip(a.start) < totT),
    );
  }

  private async haalAbsenties(van: Date, tot: Date): Promise<Absentie[]> {
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/absenties?van=${ymd(van)}&tot=${ymd(tot)}`);
    const items: any[] = data?.Items ?? data?.items ?? [];
    return items
      .map((a): Absentie => {
        const af = a.Afspraak ?? {};
        const uur = af.LesuurVan ?? a.Lesuur;
        return {
          id: a.Id,
          start: new Date(a.Start ?? af.Start),
          lesuur: uur ? String(uur) : '',
          vak: af.Vakken?.[0]?.Naam ?? af.Omschrijving ?? '',
          soort: a.Omschrijving ?? a.Code ?? '',
          code: a.Code ?? '',
          type: a.Verantwoordingtype ?? a.VerantwoordingType ?? 0,
          geoorloofd: !!a.Geoorloofd,
          afgehandeld: a.Afgehandeld ?? true,
        };
      })
      .sort((a, b) => b.start.getTime() - a.start.getTime());
  }
}

export type Aanmelding = { id: number; begin: Date; einde: Date; naam: string; groep: string };

export type OverzichtCijfer = {
  aanmeldingId: number;
  kolomId: number;
  kolomNummer: string; // "200", "401", "900"
  kolomNaam: string; // "AK200"
  kolomKop: string; // "PTA2", "TW", "SE"
  kolomOmschrijving: string;
  berekend: boolean;
  pta: boolean;
  herkansing: boolean;
  periodeNaam: string;
  vakCode: string;
  vak: string;
  vakVolgnummer: number;
  waarde: string;
  voldoende: boolean | null;
  teltMee: boolean;
  inhalen: boolean;
  vrijstelling: boolean;
  datum: Date | null;
};

export type KolomInfo = { weging: number; omschrijving: string };

export type Absentie = {
  id: number;
  start: Date;
  lesuur: string;
  vak: string;
  soort: string; // "Absent", "Ziek", "Te laat", ...
  code: string;
  type: number;
  geoorloofd: boolean;
  afgehandeld: boolean;
};

function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function htmlNaarTekst(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Parse "7,5" / "7.5" → 7.5; letters als "V" of "G" → null */
export function cijferGetal(w: string): number | null {
  const n = parseFloat(w.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

