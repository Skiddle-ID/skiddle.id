// The status badge (src/pages/status.svg.ts): an SVG with the current status and local time.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { BASE } from './lib/preview.mjs';

describe('/status.svg', () => {
  it('is a valid SVG with the status and local time', async () => {
    const res = await fetch(`${BASE}/status.svg`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^image\/svg\+xml/);
    const svg = await res.text();
    assert.doesNotThrow(() => new Resvg(svg));
    assert.match(svg, /local time/);
  });

  it('takes a theme', async () => {
    const svg = await (await fetch(`${BASE}/status.svg?theme=light`)).text();
    assert.match(svg, /--bg:#ffffff/);
  });
});
