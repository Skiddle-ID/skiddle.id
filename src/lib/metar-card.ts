/**
 * SVG renderer for the METAR card served at /metar.svg: live airport weather from
 * aviationweather.gov (src/lib/metar.ts), made for embedding (a GitHub profile README, other
 * sites). Shows the station, the raw observation, and the decoded numbers: wind, temperature,
 * dew point, visibility, clouds and the flight category. Shares its look with the other cards
 * (./embed-card.ts).
 */
import { CHAR_EM, FONT, cardStyle, clean, colourVars, esc, fit, type CardAccent, type CardTheme } from './embed-card.ts';
import type { Metar } from './metar.ts';

export interface MetarCardOptions {
  theme?: CardTheme;
  accent?: CardAccent;
}

const W = 540;
const H = 96;
const PAD = 16;
const FONT_PX = 12.5;

/** The flight category's colour class */
const catClass = (fltCat?: string) =>
  fltCat === 'LIFR' ? 'err' : fltCat === 'IFR' ? 'warn' : 'ok';

export function renderMetarCard(metar: Metar | null, options: MetarCardOptions = {}): string {
  const { theme, accent } = cardStyle(options);
  const title = metar
    ? `Weather at ${metar.name ?? metar.icaoId}: ${metar.rawOb}`
    : 'No weather report';
  const rows = metar ? decoded(metar) : [];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="mx-title">
<title id="mx-title">${esc(title)}</title>
<style>${colourVars(theme, accent)}
text{font-family:${FONT};font-size:${FONT_PX}px}
.card{fill:var(--bg);stroke:var(--line)}.fg{fill:var(--fg)}.mute{fill:var(--mute)}.acc{fill:var(--acc)}.ok{fill:var(--ok)}.warn{fill:var(--warn)}.err{fill:var(--err)}
</style>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" class="card"/>
${
  metar
    ? `<text x="${PAD}" y="30" class="acc">${esc(fit(`${metar.icaoId} — ${clean(metar.name ?? '')}`, W - PAD * 2))}</text>
<text x="${PAD}" y="52" class="fg">${esc(fit(metar.rawOb, Math.floor((W - PAD * 2) / (FONT_PX * CHAR_EM))))}</text>
<text x="${PAD}" y="76" class="mute">${esc(rows.join('  ·  '))}</text>
<text x="${W - PAD}" y="30" text-anchor="end" class="${catClass(metar.fltCat)}">${esc(metar.fltCat ?? '')}</text>`
    : `<text x="${PAD}" y="${H / 2 + 4}" class="mute">No report for that station.</text>`
}
</svg>`;
}

/** The decoded numbers as one line: wind, temperature, dew point, visibility, clouds */
function decoded(m: Metar): string[] {
  const out: string[] = [];
  if (m.wspd !== undefined) {
    const wind = m.wdir !== undefined && m.wdir > 0 ? `${String(m.wdir).padStart(3, '0')}°` : 'VRB';
    out.push(`wind ${wind} ${m.wspd}kt`);
  }
  if (m.temp !== undefined) out.push(`${m.temp}°/${m.dewp ?? '?'}°`);
  if (m.visib) out.push(`vis ${m.visib}SM`);
  if (m.cover) out.push(`${m.cover}${m.base ? ` ${m.base}ft` : ''}`);
  return out;
}
