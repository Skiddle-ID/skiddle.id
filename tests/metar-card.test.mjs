// The METAR card (src/pages/metar.svg.ts): an SVG image of the station, the raw observation and
// the decoded numbers, or a "no report" card when the station or the API can't answer.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { BASE } from './lib/preview.mjs';

describe('/metar.svg', () => {
  it('is a valid SVG for a station', async () => {
    const res = await fetch(`${BASE}/metar.svg?station=VTBS`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^image\/svg\+xml/);
    const svg = await res.text();
    assert.doesNotThrow(() => new Resvg(svg));
    assert.match(svg, /VTBS/);
  });

  it('takes a theme', async () => {
    const svg = await (await fetch(`${BASE}/metar.svg?station=VTBS&theme=light`)).text();
    assert.match(svg, /--bg:#ffffff/);
  });

  it('a bad station still answers 200 with a no-report card', async () => {
    const res = await fetch(`${BASE}/metar.svg?station=nope!`);
    assert.equal(res.status, 200);
    const svg = await res.text();
    assert.doesNotThrow(() => new Resvg(svg));
    assert.match(svg, /No report/);
  });
});
