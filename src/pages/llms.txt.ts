import type { APIRoute } from 'astro';
import { agentSite } from '~/lib/agent-source';
import { llmsTxt } from '~/lib/agent-text.mjs';
import { feedSite } from '~/lib/feed';
import { ownPagesOf } from '~/lib/own-pages.mjs';
import { PAGES_TAG, getPageRecords, getSiteMeta } from '~/lib/page-content';
import { POSTS_CACHE } from '~/lib/site-posts';

export const prerender = false;

/** The site's own pages, as the menu names them */
const SITE_PAGES = [
  { key: 'about', title: 'About', path: '/about/', description: 'who Jeff is and what he does' },
  { key: 'now', title: 'Now', path: '/now/', description: "what he's doing now" },
  { key: 'works', title: 'Works', path: '/works/' },
  { key: 'services', title: 'Services', path: '/services/', description: 'consulting' },
  { key: 'uses', title: 'Uses', path: '/uses/', description: 'his tools and setup' },
  { key: 'notes', title: 'Notes', path: '/notes/', description: 'short posts from Bluesky' },
  { key: 'projects', title: 'Projects', path: '/projects/', description: 'open-source projects' },
];

/**
 * /llms.txt (llmstxt.org): the site for language models, with every post's Markdown copy, the
 * series, the pages and the MCP server. Cached with the posts and the pages.
 */
export const GET: APIRoute = async (context) => {
  context.cache.set({ ...POSTS_CACHE, tags: [...POSTS_CACHE.tags, PAGES_TAG] });
  const [{ posts, series }, meta, records] = await Promise.all([
    agentSite(),
    getSiteMeta(),
    getPageRecords().catch((err) => {
      console.error('llms.txt: reading the pages failed:', err);
      return [];
    }),
  ]);
  const own = ownPagesOf(records).map(({ key, path, page }) => ({ key, title: page.title || key, path, description: page.description }));
  const body = llmsTxt({ site: feedSite(context), name: meta.name, description: meta.description, pages: [...SITE_PAGES, ...own], posts, series });
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
