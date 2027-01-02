import type { APIRoute } from 'astro';
import { agentPages } from '~/lib/agent-pages';
import { agentSite } from '~/lib/agent-source';
import { CREDIT, LICENSE_URL, postMarkdown } from '~/lib/agent-text.mjs';
import { feedSite } from '~/lib/feed';
import { PAGES_TAG, getSiteMeta } from '~/lib/page-content';
import { POSTS_CACHE } from '~/lib/site-posts';

export const prerender = false;

/**
 * /llms-full.txt: every page and every post as one Markdown document for language models. Cached
 * like /llms.txt, with the posts and the pages.
 */
export const GET: APIRoute = async (context) => {
  context.cache.set({ ...POSTS_CACHE, tags: [...POSTS_CACHE.tags, PAGES_TAG] });
  const site = feedSite(context);
  const [pages, { posts }, meta] = await Promise.all([agentPages(site), agentSite(), getSiteMeta()]);
  const head = [
    `# ${meta.name}`,
    `> ${meta.description}`,
    `- Author: ${CREDIT}\n- License: CC BY 4.0 (${LICENSE_URL}). Credit "${CREDIT}" and link to the original.`,
  ].join('\n\n');
  const pageDocs = pages.map((p) => p.markdown.trim()).join('\n\n---\n\n');
  const postDocs = posts.map((p) => postMarkdown(p, site).trim()).join('\n\n---\n\n');
  const body = [head, `## Pages\n\n${pageDocs}`, `## Posts\n\n${postDocs}`].join('\n\n').concat('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
