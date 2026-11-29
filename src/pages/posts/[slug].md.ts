import type { APIRoute } from 'astro';
import { agentSite } from '~/lib/agent-source';
import { postMarkdown } from '~/lib/agent-text.mjs';
import { feedSite } from '~/lib/feed';
import { POSTS_CACHE } from '~/lib/site-posts';

export const prerender = false;

/**
 * A post as Markdown, for AI agents and anyone who wants the text: /posts/<slug>.md, linked from
 * the post's page (rel="alternate"). Images point at /media/<cid>, links are absolute, and it says
 * how to credit the post (CC BY 4.0). Cached with the posts.
 */
export const GET: APIRoute = async (context) => {
  context.cache.set(POSTS_CACHE);
  const post = (await agentSite()).posts.find((p) => p.slug === context.params.slug);
  if (!post) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(postMarkdown(post, feedSite(context)), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', Link: `<${new URL(`/posts/${post.slug}/`, feedSite(context))}>; rel="canonical"` },
  });
};
