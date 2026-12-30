/**
 * A METAR weather report from aviationweather.gov's API, for the card at /metar.svg
 * (src/lib/metar-card.ts draws it). The API answers JSON with the decoded fields; the raw
 * observation line is kept as the card's main text. Anything missing stays undefined and the
 * card shows what it has.
 */
export interface Metar {
  /** The station's ICAO code, e.g. VTBS */
  icaoId: string;
  /** The station's name, e.g. "Bangkok/Suvarnabhumi Arpt, 20, TH" */
  name?: string;
  /** The raw observation, e.g. "METAR VTBS 300600Z 07005KT 9999 FEW030 31/13 Q1013 NOSIG" */
  rawOb: string;
  /** Temperature in °C */
  temp?: number;
  /** Dew point in °C */
  dewp?: number;
  /** Wind direction in degrees; 0 with a variable wind (wspd 0 means calm) */
  wdir?: number;
  /** Wind speed in knots */
  wspd?: number;
  /** Visibility in statute miles, as the API spells it: "6+", "1/2" */
  visib?: string;
  /** Cloud cover: the lowest layer's cover (FEW, SCT, BKN, OVC) */
  cover?: string;
  /** The lowest cloud base in feet */
  base?: number;
  /** Flight category: VFR, MVFR, IFR or LIFR */
  fltCat?: string;
  /** Observation time, Unix seconds */
  obsTime?: number;
}

const API = 'https://aviationweather.gov/api/data/metar';

/** A station id: 4-8 letters, so the URL can't be pointed elsewhere */
const isStation = (s: string) => /^[A-Z0-9]{4,8}$/.test(s);

/**
 * The latest METAR for a station, or null when there is none. The wait is bounded; a failure
 * returns null so the card can still say "no report" instead of breaking the embed.
 */
export async function getMetar(station: string, fetcher: typeof fetch = fetch): Promise<Metar | null> {
  const id = station.trim().toUpperCase();
  if (!isStation(id)) return null;
  try {
    const res = await fetcher(`${API}?ids=${id}&format=json`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const [report] = (await res.json()) as Record<string, unknown>[];
    if (!report || typeof report.rawOb !== 'string' || !report.rawOb) return null;
    const m = report as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    return {
      icaoId: String(m.icaoId ?? id),
      name: str(m.name),
      rawOb: String(m.rawOb ?? ''),
      temp: num(m.temp),
      dewp: num(m.dewp),
      wdir: num(m.wdir),
      wspd: num(m.wspd),
      visib: str(m.visib),
      cover: str(m.cover),
      base: num(m.clouds && Array.isArray(m.clouds) && m.clouds[0]?.base),
      fltCat: str(m.fltCat),
      obsTime: num(m.obsTime),
    };
  } catch {
    return null;
  }
}
