// skiddle.id for AI agents, on a running build (PREVIEW_URL): /llms.txt, /llms-full.txt, the
// pages as Markdown (/<key>.md), the HTML link to each page's copy, and the /mcp tools that read
// the pages.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASE } from './lib/preview.mjs';

/** The JSON reply to one JSON-RPC message to /mcp */
async function rpc(method, params) {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  assert.equal(res.status, 200, `${method} answered ${res.status}`);
  return (await res.json()).result;
}
const call = (name, args) => rpc('tools/call', { name, arguments: args });

describe('agent', () => {
  it('/llms.txt lists the pages as Markdown and /llms-full.txt', async () => {
    const res = await fetch(`${BASE}/llms.txt`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/plain/);
    const text = await res.text();
    assert.match(text, /\]\(https?:\/\/[^)]+\/about\.md\)/);
    assert.match(text, /\/llms-full\.txt/);
  });
  it('/llms-full.txt holds every page and post as one document', async () => {
    const res = await fetch(`${BASE}/llms-full.txt`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/plain/);
    const text = await res.text();
    assert.match(text, /## Pages/);
    assert.match(text, /## Posts/);
    assert.match(text, /\n# About\n/);
    assert.match(text, /\n# .+\n\n> /); // a post's heading and summary
  });
  it('/about.md is the About page as Markdown, with its canonical link', async () => {
    const res = await fetch(`${BASE}/about.md`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/markdown/);
    assert.match(res.headers.get('link') ?? '', /rel="canonical"/);
    const text = await res.text();
    assert.ok(text.startsWith('# '), 'starts with a heading');
    assert.match(text, /- License: CC BY 4\.0/);
  });
  it('/index.md is the home page as Markdown', async () => {
    const res = await fetch(`${BASE}/index.md`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/markdown/);
    assert.match(await res.text(), /^# /);
  });
  it('/posts/<slug>.md is a post as Markdown', async () => {
    const list = await (await fetch(`${BASE}/posts/`)).text();
    const slug = /href="\/posts\/([a-z0-9-]+)\/"/.exec(list)?.[1];
    assert.ok(slug, 'a post slug on /posts/');
    const res = await fetch(`${BASE}/posts/${slug}.md`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/markdown/);
    assert.match(await res.text(), /^# /);
  });
  it('an address with no page is 404', async () => {
    const res = await fetch(`${BASE}/zzz-not-a-page.md`);
    assert.equal(res.status, 404);
  });
  it('/about/ links its Markdown copy with rel="alternate"', async () => {
    const html = await (await fetch(`${BASE}/about/`)).text();
    assert.match(html, /<link rel="alternate" type="text\/markdown" href="[^"]*\/about\.md"/);
  });
  it('/mcp lists its seven tools and reads pages', async () => {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.match(init.instructions, /get_page/);
    const { tools } = await rpc('tools/list', {});
    assert.deepEqual(tools.map((t) => t.name), ['search_posts', 'list_posts', 'get_post', 'list_series', 'list_pages', 'get_page', 'get_now']);
    const about = await call('get_page', { page: 'about' });
    assert.notEqual(about.isError, true);
    assert.ok(about.content[0].text.startsWith('# '), 'the page as Markdown');
    assert.match(about.content[0].text, /License: CC BY 4\.0/);
    const list = await call('list_pages', {});
    assert.notEqual(list.isError, true);
    assert.match(list.content[0].text, /Works/);
  });
});
