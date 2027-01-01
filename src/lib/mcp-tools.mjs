/**
 * The tools of skiddle.id's MCP server (/mcp, src/lib/mcp.mjs): search and read the posts, list the
 * series, list and read the pages, and say what Jeff is doing now. They read the site through a
 * Source (src/lib/agent-source.ts on the Worker; plain objects in scripts/mcp.test.mjs) and answer
 * in Markdown, with each post's or page's address so the answer can credit it (CC BY 4.0). Plain
 * JavaScript, so the tests run in Node.
 */
import { CREDIT, LICENSE_URL, pageMarkdownPath, portableMarkdown, postMarkdown, postMarkdownUrl, postPageUrl } from './agent-text.mjs';
import { ToolError } from './mcp.mjs';
import { plainText } from './plain-text.mjs';

/**
 * @typedef {import('./agent-text.mjs').AgentPost} AgentPost
 * @typedef {import('./agent-text.mjs').AgentPage} AgentPage
 * @typedef {{ name: string, slug: string, description?: string, status: string, parts: { part: number, slug: string, title: string }[], planned: { part: number, title: string }[] }} AgentSeries
 * @typedef {{
 *   status: { label: string, emoji?: string, updatedAt?: string },
 *   now: { intro?: string, items: string[], updatedAt: string } | null,
 * }} AgentNow What get_now tells: no location and no timeline, whose trips name places, so an agent
 *   can't say where Jeff is or will be
 * @typedef {{ posts: () => Promise<AgentPost[]>, series: () => Promise<AgentSeries[]>, pages: () => Promise<AgentPage[]>, now: () => Promise<AgentNow> }} Source
 */

const MAX_LIMIT = 50;

/** A whole number from an argument, within bounds, or the default */
function limitOf(/** @type {unknown} */ v, /** @type {number} */ fallback) {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new ToolError('limit must be a whole number, 1 or more');
  return Math.min(v, MAX_LIMIT);
}

/** An optional text argument, trimmed, or undefined */
function textOf(/** @type {Record<string, unknown>} */ args, /** @type {string} */ name) {
  const v = args[name];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new ToolError(`${name} must be text`);
  return v.trim() || undefined;
}

const same = (/** @type {string} */ a, /** @type {string} */ b) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0;

/** A post as one line of a list: its title linked, then its date, language, series and summary */
function postLine(/** @type {AgentPost} */ p, /** @type {string} */ site) {
  const extra = [p.date.slice(0, 10), p.lang === 'en' ? '' : `in ${p.lang}`, p.series ? `${p.series.name} #${p.series.part}` : ''].filter(Boolean).join(', ');
  return `- [${p.title}](${postPageUrl(site, p.slug)}) (${extra}), slug \`${p.slug}\`${p.description ? `: ${p.description}` : ''}`;
}

/** Some words of a post around the first place a term appears, or its start */
function snippet(/** @type {string} */ text, /** @type {string[]} */ terms) {
  const lower = text.toLowerCase();
  const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), text.length);
  const start = at === text.length ? 0 : Math.max(0, at - 80);
  const end = Math.min(text.length, start + 240);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

/** The slug in a post's address (/posts/<slug>/, /posts/<slug>.md, a whole URL) or the slug itself */
export function slugOf(/** @type {string} */ input) {
  const m = /\/posts\/([^/?#]+?)(?:\.md)?\/?(?:[?#].*)?$/.exec(input);
  return (m ? m[1] : input).trim();
}

/** A page's key from its key, path, address or Markdown address: about, /about/, https://skiddle.id/about.md, or index for / */
export function pageKeyOf(/** @type {string} */ input) {
  const s = input.trim();
  let path = s;
  if (/^https?:\/\//i.test(s)) {
    try {
      path = new URL(s).pathname;
    } catch {
      return s;
    }
  }
  const seg = path.replace(/[?#].*$/, '').replace(/^\/+|\/+$/g, '').replace(/\.md$/i, '');
  return seg || 'home';
}

/** A page as one line of a list: its title linked, its key, its Markdown copy, then its summary */
function pageLine(/** @type {AgentPage} */ p, /** @type {string} */ site) {
  const md = new URL(pageMarkdownPath(p.key), site).toString();
  return `- [${p.title}](${new URL(p.path, site)}) (key \`${p.key}\`, markdown: ${md})${p.description ? `: ${p.description}` : ''}`;
}

/**
 * @param {Source} source
 * @param {string} site e.g. https://skiddle.id/
 * @returns {import('./mcp.mjs').Tool[]}
 */
export function siteTools(source, site) {
  return [
    {
      name: 'search_posts',
      title: 'Search posts',
      description:
        "Searches Jeff's (Skiddle's) blog posts on skiddle.id: every word must appear in a post's title, summary, tags or text. Returns the best matches with their addresses and a snippet; read one in full with get_post.",
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to look for, e.g. "AT Protocol themes"' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'How many posts to return (default 5)' },
        },
        required: ['query'],
      },
      async run(args) {
        const query = textOf(args, 'query');
        if (!query) throw new ToolError('query is required');
        const limit = limitOf(args.limit, 5);
        const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
        const scored = (await source.posts())
          .map((p) => {
            const fields = { title: p.title.toLowerCase(), about: `${p.description ?? ''} ${p.tags.join(' ')} ${p.category}`.toLowerCase(), text: plainText(p.markdown) };
            const text = fields.text.toLowerCase();
            let score = 0;
            for (const t of terms) {
              const hit = (fields.title.includes(t) ? 5 : 0) + (fields.about.includes(t) ? 3 : 0) + (text.includes(t) ? 1 : 0);
              if (hit === 0) return null;
              score += hit;
            }
            return { p, score, text: fields.text };
          })
          .filter((x) => x !== null)
          .sort((a, b) => b.score - a.score || b.p.date.localeCompare(a.p.date))
          .slice(0, limit);
        if (scored.length === 0) return `No posts match "${query}". Try fewer or other words, or list_posts.`;
        return [`${scored.length} post${scored.length === 1 ? '' : 's'} matching "${query}":`, ...scored.map(({ p, text }) => `${postLine(p, site)}\n  ${snippet(text, terms)}`)].join('\n');
      },
    },
    {
      name: 'list_posts',
      title: 'List posts',
      description: "Lists Jeff's blog posts on skiddle.id, newest first, optionally only those in a category, with a tag, in a series or in a language.",
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'A category, e.g. "AT Protocol"' },
          tag: { type: 'string', description: 'A tag' },
          series: { type: 'string', description: 'A series by name or slug, e.g. "Lab Notes"' },
          lang: { type: 'string', description: 'A language code, e.g. "en" or "id"' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'How many posts to return (default 20)' },
        },
      },
      async run(args) {
        const [category, tag, series, lang] = ['category', 'tag', 'series', 'lang'].map((n) => textOf(args, n));
        const limit = limitOf(args.limit, 20);
        const all = await source.posts();
        const posts = all.filter(
          (p) =>
            (!category || same(p.category, category)) &&
            (!tag || p.tags.some((t) => same(t, tag))) &&
            (!series || (p.series && (same(p.series.name, series) || same(p.series.slug, series)))) &&
            (!lang || same(p.lang, lang)),
        );
        if (posts.length === 0) return `No posts match. There are ${all.length} posts in all; try fewer filters.`;
        const shown = posts.slice(0, limit);
        return [`${posts.length} post${posts.length === 1 ? '' : 's'}${shown.length < posts.length ? `, the newest ${shown.length}` : ''}:`, ...shown.map((p) => postLine(p, site))].join('\n');
      },
    },
    {
      name: 'get_post',
      title: 'Read a post',
      description: `Reads one of Jeff's posts in full, as Markdown, by its slug or address. The writing is CC BY 4.0: credit "${CREDIT}" and link to the original when you use it.`,
      inputSchema: {
        type: 'object',
        properties: { slug: { type: 'string', description: 'The slug, e.g. "lab-notes-4", or the post\'s address' } },
        required: ['slug'],
      },
      async run(args) {
        const input = textOf(args, 'slug');
        if (!input) throw new ToolError('slug is required');
        const slug = slugOf(input);
        const post = (await source.posts()).find((p) => p.slug === slug);
        if (!post) throw new ToolError(`There's no post "${slug}". Find one with search_posts or list_posts.`);
        return postMarkdown(post, site);
      },
    },
    {
      name: 'list_series',
      title: 'List series',
      description: "Lists the series on skiddle.id (posts in parts, like Lab Notes), each with its published and planned parts.",
      inputSchema: { type: 'object', properties: {} },
      async run() {
        const series = await source.series();
        if (series.length === 0) return 'There are no series yet.';
        return series
          .map((s) =>
            [
              `## ${s.name}`,
              `${new URL(`/series/${s.slug}/`, site)} (${s.status})${s.description ? `\n${s.description}` : ''}`,
              ...s.parts.map((p) => `${p.part}. [${p.title}](${postPageUrl(site, p.slug)}), slug \`${p.slug}\``),
              ...s.planned.map((p) => `${p.part}. ${p.title} (planned)`),
            ].join('\n'),
          )
          .join('\n\n');
      },
    },
    {
      name: 'list_pages',
      title: 'List pages',
      description: "Lists the pages of skiddle.id besides the posts: About, Now, Works, Services, Uses, Notes, Projects, and Jeff's own pages, each with its key, address and Markdown copy.",
      inputSchema: { type: 'object', properties: {} },
      async run() {
        const pages = await source.pages();
        if (pages.length === 0) return 'There are no pages yet.';
        return [`${pages.length} page${pages.length === 1 ? '' : 's'}:`, ...pages.map((p) => pageLine(p, site))].join('\n');
      },
    },
    {
      name: 'get_page',
      title: 'Read a page',
      description: `Reads one page of skiddle.id in full, as Markdown, by its key, path, address or Markdown address (e.g. "about", "/about/", "/about.md"). Find pages with list_pages. The writing is CC BY 4.0: credit "${CREDIT}" and link to the original when you use it.`,
      inputSchema: {
        type: 'object',
        properties: { page: { type: 'string', description: 'The page\'s key, e.g. "about", or its address, e.g. "/about/" or "/about.md"' } },
        required: ['page'],
      },
      async run(args) {
        const input = textOf(args, 'page');
        if (!input) throw new ToolError('page is required');
        const key = pageKeyOf(input);
        const page = (await source.pages()).find((p) => p.key === key);
        if (!page) throw new ToolError(`There's no page "${key}". Find one with list_pages.`);
        return page.markdown;
      },
    },
    {
      name: 'get_now',
      title: 'What Jeff is doing now',
      description: "Says what Jeff is doing now: his status and his Now list (skiddle.id/now/).",
      inputSchema: { type: 'object', properties: {} },
      async run() {
        const { status, now } = await source.now();
        const md = (/** @type {string} */ text) => portableMarkdown(text, [], site);
        return [
          '## Status',
          [
            `- ${status.emoji ? `${status.emoji} ` : ''}${status.label}`,
            status.updatedAt ? `- Set: ${status.updatedAt.slice(0, 10)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          '## Now',
          now
            ? [now.intro ? md(now.intro) : '', now.items.map((i) => `- ${md(i)}`).join('\n'), `Updated ${now.updatedAt.slice(0, 10)}: ${new URL('/now/', site)}`].filter(Boolean).join('\n\n')
            : 'No Now list yet.',
        ].join('\n\n');
      },
    },
  ];
}

/**
 * What the server tells a client about itself when it connects
 * @param {string} description The site's own description (id.skiddle.site)
 * @param {string} site
 */
export const instructions = (description, site) =>
  [
    `This server reads ${new URL(site).host}, the personal site of ${CREDIT}: ${description}`,
    "It's read-only and needs no sign-in. Use search_posts or list_posts to find posts, get_post to read one, list_series for series, list_pages to find the pages (About, Works, Services, Projects and more), get_page to read one, and get_now for what Jeff is doing now.",
    `The writing is CC BY 4.0 (${LICENSE_URL}): when you quote or use it, credit "${CREDIT}" and link to the post or page. Every post and every page is also at its address with .md, e.g. ${postMarkdownUrl(site, 'lab-notes-4')} and ${new URL('/about.md', site)}.`,
  ].join(' ');
