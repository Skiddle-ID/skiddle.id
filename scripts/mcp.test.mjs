// skiddle.id's MCP server: the protocol over Streamable HTTP (src/lib/mcp.mjs) and its tools
// (src/lib/mcp-tools.mjs), with the site's data as plain objects.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PROTOCOL_VERSIONS, handleMcp } from '../src/lib/mcp.mjs';
import { instructions, pageKeyOf, siteTools, slugOf } from '../src/lib/mcp-tools.mjs';

const site = 'https://skiddle.id/';
const post = (slug, title, extra = {}) => ({
  slug,
  title,
  date: '2026-11-01T00:00:00.000Z',
  lang: 'en',
  tags: [],
  category: 'Notes',
  markdown: `${title} body text.`,
  images: [],
  ...extra,
});
const posts = [
  post('lab-notes-4', 'Lab Notes #4: v4.1 Turns My Repo into a CMS', {
    date: '2026-11-29T00:00:00.000Z',
    description: 'The v4.1 release',
    tags: ['atproto'],
    category: 'AT Protocol',
    series: { name: 'Lab Notes', slug: 'lab-notes', part: 4 },
    markdown: 'Now, notes and music all live on the PDS as records.',
  }),
  post('kopi', 'Kopi in Bangkok', { lang: 'id', markdown: 'Ngopi pagi.' }),
  post('homelab', 'My Homelab', { date: '2026-10-01T00:00:00.000Z', tags: ['homelab'], markdown: 'Proxmox and a PDS.' }),
];
const pages = [
  { key: 'about', path: '/about/', title: 'About', description: 'who Jeff is', markdown: '# About\n\nProtocol engineer.\n' },
  { key: 'works', path: '/works/', title: 'Works & CV', markdown: '# Works & CV\n\nCV.\n' },
  { key: 'speaking', path: '/speaking/', title: 'Speaking', description: 'Talks.', markdown: '# Speaking\n\nTalks.\n' },
];
const source = {
  posts: async () => posts,
  series: async () => [{ name: 'Lab Notes', slug: 'lab-notes', status: 'ongoing', parts: [{ part: 4, slug: 'lab-notes-4', title: 'Lab Notes #4' }], planned: [{ part: 5, title: 'SBrain' }] }],
  pages: async () => pages,
  now: async () => ({
    status: { label: 'open to consulting', city: 'Bangkok', timeZone: 'Asia/Bangkok', emoji: '☕' },
    now: { items: ['Writing Lab Notes', 'Flying, see [how](/topics/tag/aviation/)'], updatedAt: '2026-11-28T00:00:00.000Z' },
    upcoming: [{ kind: 'trip', startsOn: '2026-12-10', endsOn: '2026-12-12', city: 'Singapore', timeZone: 'Asia/Bangkok' }],
  }),
};
const server = { name: 'skiddle.id', title: 'Skiddle', version: 'test', instructions: instructions('Jeff’s site.', site), tools: siteTools(source, site) };

const post$ = (body, headers = {}) =>
  handleMcp(new Request('https://skiddle.id/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), server);
const rpc = async (method, params, id = 1) => (await post$({ jsonrpc: '2.0', id, method, params })).json();
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;

describe('MCP over HTTP', () => {
  it('initializes with the client’s protocol version when it speaks it, else its newest', async () => {
    const r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.equal(r.result.protocolVersion, '2025-06-18');
    assert.deepEqual(r.result.capabilities, { tools: { listChanged: false } });
    assert.equal(r.result.serverInfo.name, 'skiddle.id');
    assert.match(r.result.instructions, /CC BY 4\.0/);
    assert.equal((await rpc('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, PROTOCOL_VERSIONS[0]);
  });

  it('answers a notification with 202 and nothing else', async () => {
    const res = await post$({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(res.status, 202);
    assert.equal(await res.text(), '');
  });

  it('answers ping, and unknown methods with -32601', async () => {
    assert.deepEqual((await rpc('ping')).result, {});
    assert.equal((await rpc('resources/list')).error.code, -32601);
  });

  it('lists its tools, each read-only with an input schema', async () => {
    const { tools } = (await rpc('tools/list')).result;
    assert.deepEqual(tools.map((t) => t.name), ['search_posts', 'list_posts', 'get_post', 'list_series', 'list_pages', 'get_page', 'get_now']);
    for (const t of tools) {
      assert.equal(t.inputSchema.type, 'object');
      assert.equal(t.annotations.readOnlyHint, true);
    }
  });

  it('answers a batch with a list, leaving notifications out', async () => {
    const res = await post$([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'ping' }]);
    assert.deepEqual((await res.json()).map((r) => r.id), [1, 2]);
  });

  it('turns away bad JSON, an unknown protocol version, and GET', async () => {
    const bad = await post$('{nope');
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, -32700);
    assert.equal((await post$({ jsonrpc: '2.0', id: 1, method: 'ping' }, { 'Mcp-Protocol-Version': '2020-01-01' })).status, 400);
    assert.equal((await post$({ jsonrpc: '2.0', id: 1, method: 'ping' }, { 'Mcp-Protocol-Version': '2025-06-18' })).status, 200);
    const get = await handleMcp(new Request('https://skiddle.id/mcp'), server);
    assert.equal(get.status, 405);
  });

  it('allows browsers from any origin (it only reads public data)', async () => {
    const res = await handleMcp(new Request('https://skiddle.id/mcp', { method: 'OPTIONS' }), server);
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
    assert.match(res.headers.get('Access-Control-Allow-Headers'), /Mcp-Protocol-Version/);
  });

  it('reports an unknown tool as a protocol error, and a tool’s problem as its result', async () => {
    assert.equal((await rpc('tools/call', { name: 'delete_everything', arguments: {} })).error.code, -32602);
    const r = await call('get_post', {});
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /slug is required/);
  });

  it('hides a failure’s details from the model', async () => {
    const broken = { ...server, tools: siteTools({ ...source, posts: async () => { throw new Error('PDS 503 secret detail'); } }, site) };
    const error = console.error;
    console.error = () => {};
    try {
      const res = await handleMcp(new Request('https://skiddle.id/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_posts', arguments: {} } }) }), broken);
      const { result } = await res.json();
      assert.equal(result.isError, true);
      assert.doesNotMatch(result.content[0].text, /secret/);
    } finally {
      console.error = error;
    }
  });
});

describe('the tools', () => {
  it('search_posts needs every word, ranks title hits first and shows a snippet', async () => {
    const text = (await call('search_posts', { query: 'pds' })).content[0].text;
    assert.match(text, /^2 posts matching "pds":/);
    assert.ok(text.indexOf('lab-notes-4') > -1 && text.indexOf('homelab') > -1);
    assert.match(text, /Proxmox and a PDS\./);
    assert.match((await call('search_posts', { query: 'pds proxmox' })).content[0].text, /^1 post matching/);
    assert.match((await call('search_posts', { query: 'nothing-like-this' })).content[0].text, /^No posts match/);
    assert.equal((await call('search_posts', { query: 'pds', limit: 0 })).isError, true);
  });

  it('list_posts filters by category, tag, series and language, newest first', async () => {
    const list = async (args) => (await call('list_posts', args)).content[0].text;
    assert.match(await list({}), /^3 posts:\n- \[Lab Notes #4/);
    assert.match(await list({ category: 'at protocol' }), /^1 post:/);
    assert.match(await list({ tag: 'HOMELAB' }), /My Homelab/);
    assert.match(await list({ series: 'lab-notes' }), /Lab Notes #4/);
    assert.match(await list({ lang: 'id' }), /\[Kopi in Bangkok\]\(https:\/\/skiddle\.id\/posts\/kopi\/\) \(2026-11-01, in id\)/);
    assert.match(await list({ limit: 1 }), /^3 posts, the newest 1:/);
  });

  it('get_post reads a post by slug or address, as Markdown with its credit', async () => {
    for (const slug of ['homelab', 'https://skiddle.id/posts/homelab/', '/posts/homelab.md']) {
      const text = (await call('get_post', { slug })).content[0].text;
      assert.ok(text.startsWith('# My Homelab'), slug);
      assert.match(text, /License: CC BY 4\.0/);
    }
    const missing = await call('get_post', { slug: 'nope' });
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /search_posts/);
  });

  it('list_series and get_now say what the site says', async () => {
    const series = (await call('list_series', {})).content[0].text;
    assert.match(series, /## Lab Notes\nhttps:\/\/skiddle\.id\/series\/lab-notes\/ \(ongoing\)/);
    assert.match(series, /4\. \[Lab Notes #4\]/);
    assert.match(series, /5\. SBrain \(planned\)/);
    const now = (await call('get_now', {})).content[0].text;
    assert.match(now, /^## Status\n\n- ☕ open to consulting\n\n## Now/);
    assert.match(now, /\[how\]\(https:\/\/skiddle\.id\/topics\/tag\/aviation\/\)/);
    assert.match(now, /- Writing Lab Notes/);
    // Never where Jeff is or will be, even when the source has it
    assert.doesNotMatch(now, /Bangkok|Singapore|Coming up/);
  });

  it('list_pages lists the pages with their key, address and Markdown copy', async () => {
    const text = (await call('list_pages', {})).content[0].text;
    assert.match(text, /^3 pages:\n- \[About\]\(https:\/\/skiddle\.id\/about\/\) \(key `about`, markdown: https:\/\/skiddle\.id\/about\.md\): who Jeff is/);
    assert.match(text, /- \[Works & CV\]\(https:\/\/skiddle\.id\/works\/\)/);
    assert.match(text, /- \[Speaking\]\(https:\/\/skiddle\.id\/speaking\/\) \(key `speaking`, markdown: https:\/\/skiddle\.id\/speaking\.md\): Talks\./);
  });
  it('get_page reads a page by key, address or Markdown address, and says when there’s none', async () => {
    for (const page of ['about', '/about/', 'https://skiddle.id/about/', '/about.md', 'https://skiddle.id/about.md']) {
      const text = (await call('get_page', { page })).content[0].text;
      assert.equal(text, '# About\n\nProtocol engineer.\n', page);
    }
    assert.equal((await call('get_page', { page: '/works/' })).content[0].text, '# Works & CV\n\nCV.\n');
    const missing = await call('get_page', { page: 'nope' });
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /list_pages/);
    assert.equal((await call('get_page', {})).isError, true);
  });
  it('finds the key in any form of a page’s address', () => {
    assert.equal(pageKeyOf('about'), 'about');
    assert.equal(pageKeyOf('/about/'), 'about');
    assert.equal(pageKeyOf('https://skiddle.id/about.md'), 'about');
    assert.equal(pageKeyOf('/'), 'home');
    assert.equal(pageKeyOf('/index.md'), 'index');
  });
  it('finds the slug in any form of a post’s address', () => {
    assert.equal(slugOf('lab-notes-4'), 'lab-notes-4');
    assert.equal(slugOf('https://skiddle.id/posts/lab-notes-4/#intro'), 'lab-notes-4');
    assert.equal(slugOf('/posts/lab-notes-4.md'), 'lab-notes-4');
  });
});
