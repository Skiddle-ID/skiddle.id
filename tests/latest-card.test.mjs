// The latest post card (src/pages/latest.svg.ts): an SVG image naming the newest post.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { BASE } from './lib/preview.mjs';

describe('/latest.svg', () => {
  it('is a valid SVG about the latest post', async () => {
    const res = await fetch(`${BASE}/latest.svg`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^image\/svg\+xml/);
    const svg = await res.text();
    assert.doesNotThrow(() => new Resvg(svg));
    assert.match(svg, /Latest post on skiddle\.id/);
  });

  it('takes a theme', async () => {
    const svg = await (await fetch(`${BASE}/latest.svg?theme=light`)).text();
    assert.match(svg, /--bg:#ffffff/);
  });
});
