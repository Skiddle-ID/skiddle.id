// Pages made of blocks as Markdown (src/lib/agent-blocks.mjs): every kind of block in BLOCKS has
// a renderer, and a few renderings say what the page shows.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BLOCK_MARKDOWN, blocksMarkdown } from '../src/lib/agent-blocks.mjs';
import { pageMarkdown } from '../src/lib/agent-text.mjs';
import { BLOCKS, PAGE_COLLECTION, blockType, pageFromRecord } from '../src/lib/page-blocks.mjs';
const site = 'https://skiddle.id/';
const at = '2026-11-28T00:00:00.000Z';
const block = (kind, options = {}) => ({ block: { $type: blockType(kind), ...options } });
const page = (...blocks) => pageFromRecord({ $type: PAGE_COLLECTION, title: 'T', description: 'D', blocks, updatedAt: at });
// The site's data as the pages' blocks read it, each read answering what the test gives
const data = (over = {}) => ({
  status: async () => ({ state: 'available', label: 'open to consulting', emoji: '☕', city: 'Bangkok', timeZone: 'Asia/Bangkok', source: 'fallback' }),
  now: async () => null,
  projects: async () => [],
  posts: async () => ({ posts: [], seriesInfo: {} }),
  services: async () => ({ services: [], testimonials: [] }),
  week: async () => null,
  notes: async () => null,
  ...over,
});
const md = async (kinds, over) => blocksMarkdown(page(...kinds), data(over), site);
describe('every kind of block renders as Markdown', () => {
  it('has a renderer for each kind in BLOCKS, and none for anything else', () => {
    assert.deepEqual(Object.keys(BLOCK_MARKDOWN).sort(), Object.keys(BLOCKS).sort());
  });
  it('a kind it does not know contributes nothing', () => {
    const p = pageFromRecord({ $type: PAGE_COLLECTION, title: 'T', blocks: [{ block: { $type: 'id.skiddle.page#poll' } }, block('facts', { facts: [{ label: 'Role', value: 'Protocol engineer' }] })] });
    return blocksMarkdown(p, data(), site).then((text) => assert.equal(text, '- Role: Protocol engineer'));
  });
});
describe('blocks as Markdown', () => {
  it('facts: its heading, then one line each', async () => {
    const text = await md([block('facts', { heading: 'About', facts: [{ label: 'Role', value: 'Protocol engineer' }, { label: 'Base', value: 'Bangkok' }] })]);
    assert.equal(text, '# About\n\n- Role: Protocol engineer\n- Base: Bangkok');
  });
  it('jobs: company, its years, each role with its highlights', async () => {
    const text = await md([
      block('jobs', {
        title: 'Experience',
        jobs: [
          {
            company: 'Skiddle Labs Pte. Ltd.',
            positions: [
              { role: 'Founder', start: '2025', employment: 'Full-time', highlights: ['Ran client work'] },
              { role: 'Engineer', start: '2024', end: '2025', client: 'Acme', highlights: [] },
            ],
          },
        ],
      }),
    ]);
    assert.equal(
      text,
      '## Experience\n\n### Skiddle Labs Pte. Ltd.\n\n2024 – Present\n\n#### Founder (full-time)\n\n2025 – Present\n\n- Ran client work\n\n#### Engineer\n\n2024 – 2025 · for Acme, via Skiddle Labs',
    );
  });
  it('uses: heading, lead, count and update, then sections, groups and items with absolute links', async () => {
    const text = await md(
      [
        block('uses', {
          heading: 'Uses',
          text: 'What I use.',
          sections: [{ id: 'dev', title: 'Dev', groups: [{ title: 'Editors', items: [{ name: 'Neovim' }, { name: 'Zed', note: 'trying', href: '/posts/zed/' }] }] }],
          outro: 'That is all.',
        }),
      ],
    );
    assert.equal(text, '# Uses\n\nWhat I use.\n\n2 things · last updated November 2026\n\n## Dev\n\n### Editors\n\n- Neovim\n- [Zed](https://skiddle.id/posts/zed/): trying\n\nThat is all.');
  });
  it('links: a line with the label, site paths absolute, anchors and mailto kept', async () => {
    const text = await md([
      block('links', {
        label: 'Elsewhere',
        links: [
          { label: 'Bluesky', href: 'https://bsky.app/profile/skiddle.blue' },
          { label: 'RSS', href: '/rss.xml' },
          { label: 'Email', href: 'mailto:jeff@skiddle.id' },
          { label: 'Work', href: '#work' },
        ],
      }),
    ]);
    assert.equal(text, 'Elsewhere: [Bluesky](https://bsky.app/profile/skiddle.blue) · [RSS](https://skiddle.id/rss.xml) · [Email](mailto:jeff@skiddle.id) · [Work](#work)');
  });
  it('links as buttons: a list under its label', async () => {
    const text = await md([block('links', { label: 'Quick links', buttons: true, links: [{ label: 'Posts', href: '/posts/' }] })]);
    assert.equal(text, '**Quick links**\n\n- [Posts](https://skiddle.id/posts/)');
  });
  it('markdown: passed through, site links absolute, raw HTML escaped', async () => {
    const text = await md([block('markdown', { text: 'Read [the blog](/posts/) or <b>this</b>.' })]);
    assert.equal(text, 'Read [the blog](https://skiddle.id/posts/) or &lt;b&gt;this&lt;/b&gt;.');
  });
  it('profile: greeting, tagline and the status with its history link', async () => {
    const text = await md([block('profile', { greeting: 'Hi, I am Jeff.', tagline: 'Protocol engineer · Bangkok' })]);
    assert.equal(text, '# Hi, I am Jeff.\n\nProtocol engineer · Bangkok\n\nStatus: ☕ Open to consulting (https://skiddle.id/status/)');
  });
  it('nowFull: heading, lead, update date, intro and the items', async () => {
    const text = await md([block('nowFull', { heading: 'Now', text: 'What I am focused on.' })], {
      now: async () => ({ intro: 'Intro [link](/now/).', items: ['Writing', 'Flying [how](/topics/tag/aviation/)'], updatedAt: at }),
    });
    assert.equal(
      text,
      '# Now\n\nWhat I am focused on.\n\nLast updated 2026-11-28\n\nIntro [link](https://skiddle.id/now/).\n\n- Writing\n- Flying [how](https://skiddle.id/topics/tag/aviation/)',
    );
  });
});
describe('a page as one Markdown file', () => {
  it('starts with the title, summary, original, license, then the blocks', () => {
    const text = pageMarkdown({ page: { title: 'About', description: 'Who Jeff is.' }, markdown: 'Body.', site, path: '/about/' });
    assert.equal(
      text,
      '# About\n\n> Who Jeff is.\n\n- Original: https://skiddle.id/about/\n- License: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit "Laurensius Jeffrey (Skiddle)" and link to the original.\n\n---\n\nBody.\n',
    );
  });
});
