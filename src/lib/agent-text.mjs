/**
 * The site as plain text for AI agents: each post as Markdown (/posts/<slug>.md) and the site's
 * index for language models (/llms.txt, llmstxt.org). The MCP server (/mcp, src/lib/mcp.mjs) gives
 * the same Markdown. Plain JavaScript, so the tests run it in Node (scripts/agent-text.test.mjs).
 *
 * The writing is CC BY 4.0 (LICENSE-CONTENT.md), so every post says how to credit it.
 */

export const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const CREDIT = 'Laurensius Jeffrey (Skiddle)';

/**
 * A post as agents read it: the fields the site shows, with its Markdown
 * @typedef {{
 *   slug: string,
 *   title: string,
 *   description?: string,
 *   date: string,
 *   updated?: string,
 *   lang: string,
 *   tags: string[],
 *   category: string,
 *   series?: { name: string, slug: string, part: number },
 *   markdown: string,
 *   images: { name: string, alt?: string, image?: { ref?: { $link?: string } } }[],
 * }} AgentPost
 */

/** A post's address on the site, and its Markdown copy's */
export const postPageUrl = (/** @type {string} */ site, /** @type {string} */ slug) => new URL(`/posts/${slug}/`, site).toString();
export const postMarkdownUrl = (/** @type {string} */ site, /** @type {string} */ slug) => new URL(`/posts/${slug}.md`, site).toString();

/**
 * A page as agents read it: the fields the site shows, with its Markdown
 * @typedef {{
 *   key: string,
 *   path: string,
 *   title: string,
 *   description?: string,
 *   updatedAt?: string,
 *   markdown: string,
 * }} AgentPage
 */

/** A page's Markdown copy's address: /index.md for the home page, else /<key>.md */
export const pageMarkdownPath = (/** @type {string} */ key) => (key === 'home' ? '/index.md' : `/${key}.md`);

/**
 * A post's Markdown with its images (`![alt](image:NAME)`) pointing at /media/<cid>, and the site's
 * own links (`](/…)`, `src="/…"`) made absolute, so it reads the same wherever it's copied to
 * @param {string} markdown
 * @param {AgentPost['images']} images
 * @param {string} site e.g. https://skiddle.id/
 */
export function portableMarkdown(markdown, images, site) {
  const byName = new Map(images.map((i) => [i.name, i]));
  return markdown
    .replace(/!\[([^\]]*)\]\(image:([^)\s]+)((?:\s+"[^"]*")?)\)/g, (whole, alt, name, title) => {
      const image = byName.get(name);
      const cid = image?.image?.ref?.$link;
      return cid ? `![${image?.alt || alt}](${new URL(`/media/${cid}`, site)}${title})` : alt ? `*[image: ${alt}]*` : '';
    })
    .replace(/\]\(\/(?!\/)/g, `](${new URL('/', site)}`)
    .replace(/\s(href|src)="\/(?!\/)/g, (_, attr) => ` ${attr}="${new URL('/', site)}`);
}

/**
 * The whole post as one Markdown file: a heading, a few lines about it, the credit, then the post
 * @param {AgentPost} post
 * @param {string} site
 */
export function postMarkdown(post, site) {
  const url = postPageUrl(site, post.slug);
  const about = [
    `- Author: ${CREDIT}`,
    `- Published: ${post.date.slice(0, 10)}`,
    post.updated && post.updated.slice(0, 10) !== post.date.slice(0, 10) ? `- Updated: ${post.updated.slice(0, 10)}` : '',
    `- Language: ${post.lang}`,
    `- Category: ${post.category}`,
    post.tags.length ? `- Tags: ${post.tags.join(', ')}` : '',
    post.series ? `- Series: ${post.series.name}, part ${post.series.part} (${new URL(`/series/${post.series.slug}/`, site)})` : '',
    `- Original: ${url}`,
    `- License: CC BY 4.0 (${LICENSE_URL}). Credit "${CREDIT}" and link to the original.`,
  ].filter(Boolean);
  return [`# ${post.title}`, post.description ? `> ${post.description}` : '', about.join('\n'), '---', portableMarkdown(post.markdown, post.images, site).trim()]
    .filter(Boolean)
    .join('\n\n')
    .concat('\n');
}

/**
 * The whole page as one Markdown file: a heading, its summary, the credit, then its blocks
 * @param {{ page: { title: string, description?: string }, markdown: string, site: string, path: string }} input
 */
export function pageMarkdown({ page, markdown, site, path }) {
  const about = [
    `- Original: ${new URL(path, site).toString()}`,
    `- License: CC BY 4.0 (${LICENSE_URL}). Credit "${CREDIT}" and link to the original.`,
  ];
  return [`# ${page.title}`, page.description ? `> ${page.description}` : '', about.join('\n'), '---', markdown.trim()]
    .filter(Boolean)
    .join('\n\n')
    .concat('\n');
}

/** One line of a Markdown list, with nothing in it that would break the list */
const oneLine = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim();

/**
 * /llms.txt: who the site is by, its posts (linking the Markdown copies), its pages (linking theirs),
 * and the ways to read it as data
 * @param {{
 *   site: string,
 *   name: string,
 *   description: string,
 *   pages: { key: string, title: string, path: string, description?: string }[],
 *   posts: AgentPost[],
 *   series: { name: string, slug: string, description?: string }[],
 * }} input
 */
export function llmsTxt({ site, name, description, pages, posts, series }) {
  const abs = (/** @type {string} */ path) => new URL(path, site).toString();
  const item = (/** @type {string} */ title, /** @type {string} */ href, /** @type {string | undefined} */ note) =>
    `- [${oneLine(title)}](${href})${note ? `: ${oneLine(note)}` : ''}`;
  return [
    `# ${name}`,
    `> ${oneLine(description)}`,
    [
      `The personal site of ${CREDIT}. Every post and every page is also served as Markdown: add \`.md\` to its address (/posts/<slug>.md, /about.md; the home page is /index.md).`,
      `An MCP server at ${abs('/mcp')} (Streamable HTTP, no sign-in) can search and read the posts, list and read the pages (list_pages, get_page), and say what Jeff is doing now.`,
      `The writing is CC BY 4.0 (${LICENSE_URL}): use it for anything, AI training included, and credit "${CREDIT}" with a link to the original.`,
    ].join('\n'),
    ['## Posts', ...posts.map((p) => item(p.title, postMarkdownUrl(site, p.slug), p.description))].join('\n'),
    series.length ? ['## Series', ...series.map((s) => item(s.name, abs(`/series/${s.slug}/`), s.description))].join('\n') : '',
    pages.length ? ['## Pages', ...pages.map((p) => item(p.title, abs(pageMarkdownPath(p.key)), p.description))].join('\n') : '',
    [
      '## Optional',
      item('All pages and posts', abs('/llms-full.txt'), 'every page and post in one file, as Markdown'),
      item('RSS feed', abs('/rss.xml'), 'every post in full'),
      item('Timeline', abs('/timeline/'), 'where Jeff is and will be'),
      item('Changelog', abs('/changelog/'), "the site's releases"),
      item('Source code', 'https://github.com/Skiddle-ID/skiddle.id', 'MIT'),
    ].join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
    .concat('\n');
}
