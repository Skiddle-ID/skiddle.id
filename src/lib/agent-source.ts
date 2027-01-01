/**
 * The site's data as the agent-facing parts read it (/llms.txt, /posts/<slug>.md, the MCP server at
 * /mcp): the posts with their Markdown, the series, and what Jeff is doing now, all from Jeff's AT
 * Protocol repo, read the same way the pages read them.
 */
import type { AgentPage, AgentPost } from '~/lib/agent-text.mjs';
import { agentPages } from '~/lib/agent-pages';
import { getStatus } from '~/lib/at-status';
import { categoryLabel } from '~/lib/categories.mjs';
import type { AgentSeries, Source } from '~/lib/mcp-tools.mjs';
import { getNow } from '~/lib/page-content';
import { groupSeries, seriesStatus } from '~/lib/posts';
import { getCategories } from '~/lib/site-categories';
import { pdsData, sitePosts, type SitePosts } from '~/lib/site-posts';

export interface AgentSite {
  posts: AgentPost[];
  series: AgentSeries[];
}

/** Every post and series, newest post first */
export async function agentSite(given?: SitePosts): Promise<AgentSite> {
  const [{ posts, seriesInfo }, categories] = await Promise.all([given ?? sitePosts(), getCategories()]);
  const groups = groupSeries(posts, seriesInfo);
  const seriesOf = new Map(groups.flatMap((s) => s.entries.flatMap((e) => (e.post ? [[e.post.id, { name: s.name, slug: s.slug, part: e.order }] as const] : []))));
  return {
    posts: posts.map((p) => ({
      slug: p.id,
      title: p.data.title,
      description: p.data.description,
      date: p.data.pubDate.toISOString(),
      updated: p.data.updatedDate?.toISOString(),
      lang: p.data.lang,
      tags: p.data.tags,
      category: categoryLabel(categories, p.data.category),
      series: seriesOf.get(p.id),
      markdown: p.body ?? '',
      images: pdsData(p).images ?? [],
    })),
    series: groups.map((s) => ({
      name: s.name,
      slug: s.slug,
      description: s.description,
      status: seriesStatus(s),
      parts: s.entries.flatMap((e) => (e.post ? [{ part: e.order, slug: e.post.id, title: e.post.data.title }] : [])),
      planned: s.planned.map((p) => ({ part: p.order, title: p.title })),
    })),
  };
}

/** The MCP tools' source: each list read once per request, however many tools ask */
export function agentSource(siteUrl = 'https://skiddle.id/'): Source {
  let site: Promise<AgentSite> | undefined;
  const read = () => (site ??= agentSite());
  return {
    posts: async () => (await read()).posts,
    series: async () => (await read()).series,
    pages: () => agentPages(siteUrl),
    now: async () => {
      const [status, now] = await Promise.all([getStatus(), getNow()]);
      return {
        // No city or time zone: get_now doesn't say where Jeff is (AgentNow)
        status: { label: status.label, emoji: status.emoji, updatedAt: status.updatedAt },
        now,
      };
    },
  };
}
