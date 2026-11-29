import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = ({ request }) => {
  const { origin, hostname } = new URL(request.url);
  // Only skiddle.id itself may be indexed: previews (*.workers.dev, which can show drafts) may not
  const live = hostname === 'skiddle.id' || hostname === 'www.skiddle.id';
  const body = live ? liveRobots(origin) : 'User-agent: *\nDisallow: /\n';
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};

/**
 * Every crawler is welcome, AI ones included: the writing is CC BY 4.0, free to use for anything
 * with credit (see LICENSE-CONTENT.md). Content-Signal is Cloudflare's Content Signals Policy
 * (contentsignals.org) and says the same: search, AI answers and AI training are all allowed.
 */
function liveRobots(origin: string): string {
  return [
    '# The writing on skiddle.id is CC BY 4.0: use it for anything, AI training included, and credit',
    '# Laurensius Jeffrey (Skiddle) with a link to the original.',
    '# https://github.com/Skiddle-ID/skiddle.id/blob/v4/LICENSE-CONTENT.md',
    'User-agent: *',
    'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    'Allow: /',
    'Disallow: /admin/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}
