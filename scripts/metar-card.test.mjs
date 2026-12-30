// The METAR card (src/lib/metar-card.ts): a valid SVG with the station, the raw observation and
// the decoded numbers, and a "no report" card when the API answers nothing.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { renderMetarCard } from '../src/lib/metar-card.ts';
import { getMetar } from '../src/lib/metar.ts';

const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** The text nodes inside a <text> element, around its <tspan>s, joined */
const textNodes = (inner) => [...`>${inner}<`.matchAll(/>([^<]*)</g)].map((m) => m[1]).join('');
/** The text of each <text> element with `cls`, unescaped */
const texts = (svg, cls) => [...svg.matchAll(new RegExp(`<text [^>]*class="${cls}"[^>]*>(.*?)</text>`, 'g'))].map((m) => unescape(textNodes(m[1])));
/** Parses the SVG as XML (resvg's parser is strict) and fails the test if it isn't valid */
const parse = (svg) => assert.doesNotThrow(() => new Resvg(svg), svg);

const VTBS = {
  icaoId: 'VTBS',
  name: 'Bangkok/Suvarnabhumi Arpt, 20, TH',
  rawOb: 'METAR VTBS 300600Z 07005KT 030V160 9999 FEW030 31/13 Q1013 NOSIG',
  temp: 31,
  dewp: 13,
  wdir: 70,
  wspd: 5,
  visib: '6+',
  cover: 'FEW',
  base: 3000,
  fltCat: 'VFR',
  obsTime: 1798610400,
};

describe('renderMetarCard', () => {
  it('shows the station, the raw observation and the decoded numbers', () => {
    const svg = renderMetarCard(VTBS);
    parse(svg);
    assert.match(texts(svg, 'acc')[0], /^VTBS — Bangkok/);
    assert.equal(texts(svg, 'fg')[0], VTBS.rawOb);
    const row = texts(svg, 'mute')[0];
    assert.match(row, /wind 070° 5kt/);
    assert.match(row, /31°\/13°/);
    assert.match(row, /vis 6\+SM/);
    assert.match(row, /FEW 3000ft/);
    assert.equal(texts(svg, 'ok')[0], 'VFR');
  });

  it('a LIFR report colours its category as an error', () => {
    const svg = renderMetarCard({ ...VTBS, fltCat: 'LIFR' });
    assert.equal(texts(svg, 'err')[0], 'LIFR');
  });

  it('a missing report shows the fallback card', () => {
    const svg = renderMetarCard(null);
    parse(svg);
    assert.equal(texts(svg, 'mute')[0], 'No report for that station.');
  });
});

describe('getMetar', () => {
  it('parses the API answer, keeping only the fields the card shows', async () => {
    const answer = [{ icaoId: 'VTBS', rawOb: 'METAR VTBS 300600Z 07005KT 9999 FEW030 31/13 Q1013 NOSIG', temp: 31, dewp: 13, wdir: 70, wspd: 5, visib: '6+', cover: 'FEW', clouds: [{ cover: 'FEW', base: 3000 }], fltCat: 'VFR', name: 'Bangkok/Suvarnabhumi Arpt, 20, TH' }];
    const m = await getMetar('vtbs', async () => new Response(JSON.stringify(answer)));
    assert.equal(m?.icaoId, 'VTBS');
    assert.equal(m?.cover, 'FEW');
    assert.equal(m?.base, 3000);
  });

  it('rejects a station id that is not one, and a failed fetch', async () => {
    assert.equal(await getMetar('../../etc', async () => { throw new Error('must not fetch'); }), null);
    assert.equal(await getMetar('VTBS', async () => new Response('not json', { status: 500 })), null);
  });
});
