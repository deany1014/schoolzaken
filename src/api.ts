/**
 * Alleen-lezen toegang tot de Magister API van je school.
 * Deze app schrijft nooit iets naar Magister.
 */
import { ensureFresh, Session } from './auth';
import { log, maskeer, vorm } from './log';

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
};

export type Cijfer = {
  vak: string;
  vakCode: string;
  omschrijving: string;
  waarde: string;
  weegfactor: number | null;
  ingevoerdOp: Date | null;
  voldoende: boolean | null;
  teltMee: boolean;
};

export const INFO_LABEL: Record<number, string> = {
  1: 'Huiswerk',
  2: 'Proefwerk',
  3: 'Tentamen',
  4: 'SO',
  5: 'MO',
  6: 'Info',
  7: 'Aantekening',
};

/** Houdt de sessie bij en ververst tokens automatisch. */
export class MagisterClient {
  private persoonId: number | null = null;
  constructor(
    private session: Session,
    private onSession: (s: Session) => void,
  ) {}

  private async get<T>(path: string): Promise<T> {
    const naam = maskeer(path.split('?')[0]);
    try {
      this.session = await ensureFresh(this.session);
      this.onSession(this.session);
    } catch (e: any) {
      log(`Token verversen mislukt: ${e?.message ?? e}`, true);
      throw new SessionExpired('Je sessie is verlopen, log opnieuw in');
    }
    const t0 = Date.now();
    let res: Response;
    try {
      res = await fetch(`https://${this.session.schoolHost}/api/${path}`, {
        headers: { Authorization: `Bearer ${this.session.accessToken}`, Accept: 'application/json' },
      });
    } catch (e: any) {
      log(`GET ${naam} → netwerkfout: ${e?.message ?? e}`, true);
      throw new Error('Geen verbinding met Magister');
    }
    const ms = Date.now() - t0;
    if (!res.ok) {
      log(`GET ${naam} → ${res.status} (${ms} ms)`, true);
      if (res.status === 401) throw new SessionExpired('Je sessie is verlopen, log opnieuw in');
      throw new Error(`Magister gaf fout ${res.status} op ${naam}`);
    }
    const data = await res.json();
    log(`GET ${naam} → ${res.status} (${ms} ms) ${vorm(data)}`);
    return data;
  }

  async naam(): Promise<string> {
    const acc = await this.get<any>('account');
    this.persoonId = acc?.Persoon?.Id ?? null;
    return acc?.Persoon?.Roepnaam ?? '';
  }

  private async pid(): Promise<number> {
    if (this.persoonId == null) await this.naam();
    if (this.persoonId == null) throw new Error('Kon je leerling-ID niet vinden');
    return this.persoonId;
  }

  /** Rooster + huiswerk tussen twee datums (inclusief). */
  async afspraken(van: Date, tot: Date): Promise<Les[]> {
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/afspraken?van=${ymd(van)}&tot=${ymd(tot)}`);
    const items: any[] = data?.Items ?? data?.items ?? [];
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
        };
      })
      .sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  async laatsteCijfers(): Promise<Cijfer[]> {
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/cijfers/laatste?top=50&skip=0`);
    const items: any[] = data?.items ?? data?.Items ?? [];
    return items.map((c): Cijfer => {
      const vak = c.vak ?? c.Vak ?? {};
      const datum = c.ingevoerdOp ?? c.IngevoerdOp ?? c.behaaldOp;
      return {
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
    const id = await this.pid();
    const data = await this.get<any>(`personen/${id}/aanmeldingen?begin=2000-01-01&einde=2100-01-01`);
    const items: Aanmelding[] = (data?.Items ?? data?.items ?? []).map((a: any): Aanmelding => ({
      id: a.Id ?? a.id,
      begin: new Date(a.Start ?? a.Begin ?? a.begin),
      einde: new Date(a.Einde ?? a.einde),
      naam: a.Studie?.Omschrijving ?? a.Lesperiode ?? '',
      groep: a.Groep?.Omschrijving ?? a.Groep?.Code ?? '',
    }));
    if (!items.length) throw new Error('Geen inschrijving gevonden');
    items.sort((x, y) => x.begin.getTime() - y.begin.getTime());
    this.aanmeldingenCache = items;
    return items;
  }
  private aanmeldingenCache: Aanmelding[] | null = null;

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
    const id = await this.pid();
    const k = await this.get<any>(`personen/${id}/aanmeldingen/${aanmeldingId}/cijfers/extracijferkolominfo/${kolomId}`);
    const info: KolomInfo = {
      weging: Number(k?.Weging ?? k?.weging ?? 0) || 0,
      omschrijving: k?.WerkInformatieOmschrijving || k?.KolomOmschrijving || '',
    };
    this.kolomCache.set(kolomId, info);
    return info;
  }
  private kolomCache = new Map<number, KolomInfo>();

  /** Absenties (te laat, ziek, absent ...) tussen twee datums. */
  async absenties(van: Date, tot: Date): Promise<Absentie[]> {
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

