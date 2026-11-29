/**
 * Alleen-lezen toegang tot de Magister API van je school.
 * Deze app schrijft nooit iets naar Magister.
 */
import { ensureFresh, Session } from './auth';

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
    try {
      this.session = await ensureFresh(this.session);
      this.onSession(this.session);
    } catch {
      throw new SessionExpired('Je sessie is verlopen, log opnieuw in');
    }
    const res = await fetch(`https://${this.session.schoolHost}/api/${path}`, {
      headers: { Authorization: `Bearer ${this.session.accessToken}`, Accept: 'application/json' },
    });
    if (res.status === 401) throw new SessionExpired('Je sessie is verlopen, log opnieuw in');
    if (!res.ok) throw new Error(`Magister gaf fout ${res.status} op ${path.split('?')[0]}`);
    return res.json();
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
}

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
