// The site as text for AI agents (src/lib/agent-text.mjs): a post's Markdown with its images and
// links made absolute and its credit, and /llms.txt.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { llmsTxt, pageMarkdown, pageMarkdownPath, portableMarkdown, postMarkdown } from '../src/lib/agent-text.mjs';

const site = 'https://skiddle.id/';
const images = [{ name: 'shot', alt: 'The admin app', image: { ref: { $link: 'bafkcid' } } }];
const post = {
  slug: 'lab-notes-4',
  title: 'Lab Notes #4',
  description: 'v4.1 turns my repo into a CMS',
  date: '2026-11-29T01:00:00.000Z',
  lang: 'en',
  tags: ['atproto', 'cms'],
  category: 'AT Protocol',
  series: { name: 'Lab Notes', slug: 'lab-notes', part: 4 },
  markdown: 'Intro, see [the timeline](/timeline/).\n\n![shot](image:shot "Admin")\n\n![gone](image:missing)',
  images,
};

describe('a post as Markdown', () => {
  it('points images at /media/<cid> with their alt text, and makes site links absolute', () => {
    const md = portableMarkdown(post.markdown, images, site);
    assert.match(md, /\[the timeline\]\(https:\/\/skiddle\.id\/timeline\/\)/);
    assert.match(md, /!\[The admin app\]\(https:\/\/skiddle\.id\/media\/bafkcid "Admin"\)/);
    assert.match(md, /\*\[image: gone\]\*/);
    assert.doesNotMatch(md, /\(image:/);
  });

  it('leaves other sites’ links and protocol-relative ones alone', () => {
    assert.equal(portableMarkdown('[a](https://x.org/) [b](//cdn.x/)', [], site), '[a](https://x.org/) [b](//cdn.x/)');
  });

  it('starts with the title, summary, details and the CC BY credit', () => {
    const md = postMarkdown(post, site);
    assert.ok(md.startsWith('# Lab Notes #4\n\n> v4.1 turns my repo into a CMS\n\n- Author: Laurensius Jeffrey (Skiddle)'));
    assert.match(md, /- Series: Lab Notes, part 4 \(https:\/\/skiddle\.id\/series\/lab-notes\/\)/);
    assert.match(md, /- Original: https:\/\/skiddle\.id\/posts\/lab-notes-4\//);
    assert.match(md, /- License: CC BY 4\.0 \(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)/);
    assert.match(md, /\n---\n\nIntro, see/);
    assert.doesNotMatch(md, /Updated:/);
  });

  it('says when a post was updated on another day', () => {
    assert.match(postMarkdown({ ...post, updated: '2026-12-02T00:00:00.000Z' }, site), /- Updated: 2026-12-02/);
    assert.doesNotMatch(postMarkdown({ ...post, updated: '2026-11-29T09:00:00.000Z' }, site), /Updated:/);
  });
});

describe('llms.txt', () => {
  const txt = llmsTxt({
    site,
    name: 'Skiddle',
    description: 'Jeff (Skiddle), protocol engineer.',
    pages: [{ key: 'about', title: 'About', path: '/about/', description: 'who Jeff is' }, { key: 'home', title: 'Home', path: '/' }],
    posts: [post],
    series: [{ name: 'Lab Notes', slug: 'lab-notes', description: 'Weekly\nnotes' }],
  });

  it('has the llmstxt.org shape: a title, a summary, then sections of links', () => {
    assert.ok(txt.startsWith('# Skiddle\n\n> Jeff (Skiddle), protocol engineer.\n\n'));
    for (const h of ['## Posts', '## Series', '## Pages', '## Optional']) assert.ok(txt.includes(`\n${h}\n`), h);
  });

  it('links each post’s Markdown copy, the MCP server and the license', () => {
    assert.match(txt, /- \[Lab Notes #4\]\(https:\/\/skiddle\.id\/posts\/lab-notes-4\.md\): v4\.1 turns my repo into a CMS/);
    assert.match(txt, /https:\/\/skiddle\.id\/mcp/);
    assert.match(txt, /CC BY 4\.0/);
  });
  it('links each page’s Markdown copy, llms-full.txt and the page tools', () => {
    assert.match(txt, /- \[About\]\(https:\/\/skiddle\.id\/about\.md\): who Jeff is/);
    assert.match(txt, /- \[Home\]\(https:\/\/skiddle\.id\/index\.md\)/);
    assert.match(txt, /- \[All pages and posts\]\(https:\/\/skiddle\.id\/llms-full\.txt\)/);
    assert.match(txt, /list_pages/);
    assert.match(txt, /get_page/);
  });
  it('pageMarkdown starts with the title, summary, original and license', () => {
    const md = pageMarkdown({ page: { title: 'About', description: 'who Jeff is' }, markdown: '# About\n\nHi.\n', site, path: '/about/' });
    assert.ok(md.startsWith('# About\n\n> who Jeff is\n\n- Original: https://skiddle.id/about/\n- License: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit "Laurensius Jeffrey (Skiddle)" and link to the original.\n\n---\n\n'));
    assert.ok(md.endsWith('Hi.\n'));
  });

  it('makes the home page’s Markdown path /index.md, others /<key>.md', () => {
    assert.equal(pageMarkdownPath('home'), '/index.md');
    assert.equal(pageMarkdownPath('about'), '/about.md');
  });
  it('keeps each entry on one line', () => {
    assert.match(txt, /- \[Lab Notes\]\(https:\/\/skiddle\.id\/series\/lab-notes\/\): Weekly notes\n/);
  });
});
