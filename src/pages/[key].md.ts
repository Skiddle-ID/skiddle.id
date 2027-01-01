import type { APIRoute } from 'astro';
import { agentPage } from '~/lib/agent-pages';
import { feedSite } from '~/lib/feed';
import { PAGES_TAG } from '~/lib/page-content';
import { POSTS_CACHE } from '~/lib/site-posts';

export const prerender = false;

/**
 * A page as Markdown, for AI agents and anyone who wants the text: /about.md, /projects.md,
 * /index.md for the home page, and /<key>.md for a page of Jeff's own. Linked from each page
 * (rel="alternate"). The header says where the page is and how to credit it (CC BY 4.0).
 * Cached with the posts and the pages.
 */
export const GET: APIRoute = async (context) => {
  context.cache.set({ ...POSTS_CACHE, tags: [...POSTS_CACHE.tags, PAGES_TAG] });
  const site = feedSite(context);
  const key = context.params.key ?? '';
  const page = await agentPage(key, site);
  if (!page) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(page.markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Link: `<${new URL(page.path, site)}>; rel="canonical"`,
      'X-Robots-Tag': 'noindex',
    },
  });
};
