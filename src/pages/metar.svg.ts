/*
  /metar.svg: live airport weather as a card, from aviationweather.gov's METAR API
  (src/lib/metar.ts). Made for embedding (a GitHub profile README, other sites):
    <img src="https://skiddle.id/metar.svg?station=VTBS" alt="Weather at VTBS" width="540">
  Optional query params:
    - station: the airport's ICAO code (default VTBS, Bangkok Suvarnabhumi)
    - theme:   auto (default, follows the viewer's light/dark setting) | dark | light
    - accent:  blue (default) | teal | purple | pink | green
  On any error it still returns 200 with a "no report" card, so embeds never show a broken image.
*/
import type { APIRoute } from 'astro';
import { ACCENTS, THEMES, pick, svgResponse, type CardAccent, type CardTheme } from '~/lib/embed-card';
import { getMetar } from '~/lib/metar';
import { renderMetarCard } from '~/lib/metar-card';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const theme = pick<CardTheme>(url.searchParams.get('theme'), THEMES, 'auto');
  const accent = pick<CardAccent>(url.searchParams.get('accent'), ACCENTS, 'blue');
  const station = url.searchParams.get('station') ?? 'VTBS';
  const metar = await getMetar(station).catch((err) => {
    console.error('metar.svg:', err);
    return null;
  });
  return svgResponse(request, renderMetarCard(metar, { theme, accent }));
};
