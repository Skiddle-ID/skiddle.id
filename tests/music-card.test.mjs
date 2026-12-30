// The now-playing card (src/pages/music.svg.ts): an SVG naming the current or last teal.fm track,
// or a "nothing playing" card when the records can't be read.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { BASE } from './lib/preview.mjs';

const HEADINGS = /(Now playing|Last played|Nothing playing)[^<]*teal\.fm|Nothing playing right now/;

describe('/music.svg', () => {
  it('is a valid SVG about teal.fm', async () => {
    const res = await fetch(`${BASE}/music.svg`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^image\/svg\+xml/);
    const svg = await res.text();
    assert.doesNotThrow(() => new Resvg(svg));
    assert.match(svg, HEADINGS);
  });

  it('takes a theme', async () => {
    const svg = await (await fetch(`${BASE}/music.svg?theme=light`)).text();
    assert.match(svg, /--bg:#ffffff/);
  });
});
