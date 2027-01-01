/**
 * The pages as AI agents read them (/<key>.md, /llms-full.txt and the MCP server): the site's own
 * pages, the projects page and the pages of Jeff's own, each rendered from its blocks as Markdown
 * (src/lib/agent-blocks.mjs) with the same header as a post (pageMarkdown). The pages' blocks read
 * the site's data the way their HTML pages do (src/lib/page-data.ts).
 */
import type { AgentPage } from '~/lib/agent-text.mjs';
import { blocksMarkdown } from '~/lib/agent-blocks.mjs';
import { pageMarkdown } from '~/lib/agent-text.mjs';
import { CONTENT_PAGES } from '~/data/list-pages';
import { FALLBACK_HOME } from '~/data/home';
import { pageFromRecord, readsOf, SITE_PAGES, type Page } from '~/lib/page-blocks.mjs';
import { getPage, getPageRecords, getProjects } from '~/lib/page-content';
import { pageData, preload } from '~/lib/page-data';
import { homePageFromLegacy, notesPageFromLegacy, nowPageFromLegacy, servicesPageFromLegacy } from '~/lib/page-legacy.mjs';
import { isOwnKey, ownPageOf, ownPagesOf } from '~/lib/own-pages.mjs';
import type { Project, ProjectStatus } from '~/types/projects';

/** The site's own pages that have a Markdown copy, in the site's menu order, projects last */
const AGENT_SITE_PAGES = [...SITE_PAGES, 'projects'] as const;
type AgentSitePageKey = (typeof AGENT_SITE_PAGES)[number];

/** The built-in page record for the site pages that render without one (as their routes do) */
function builtInPage(key: AgentSitePageKey): unknown | undefined {
  const now = new Date().toISOString();
  switch (key) {
    case 'home':
      return homePageFromLegacy(FALLBACK_HOME, now);
    case 'now':
      return nowPageFromLegacy(CONTENT_PAGES.now, now);
    case 'services':
      return servicesPageFromLegacy(CONTENT_PAGES.services, now);
    case 'notes':
      return notesPageFromLegacy(CONTENT_PAGES.notes, now);
    default:
      return undefined;
  }
}

/** A page of blocks as Markdown: its blocks read the site's data, started together */
async function pageOfBlocks(key: string, path: string, page: Page, site: string): Promise<AgentPage> {
  const data = pageData();
  await preload(data, readsOf(page));
  const body = await blocksMarkdown(page, data, site);
  return {
    key,
    path,
    title: page.title || key,
    ...(page.description ? { description: page.description } : {}),
    ...(page.updatedAt ? { updatedAt: page.updatedAt } : {}),
    markdown: pageMarkdown({ page: { title: page.title || key, description: page.description || undefined }, markdown: body, site, path }),
  };
}

/** The status labels /projects/ shows */
const PROJECT_STATUS: Record<ProjectStatus, string> = {
  'in-services': 'running',
  completed: 'done',
  'in-progress': 'building',
  planned: 'planned',
  archived: 'archived',
};

const absolute = (href: string, site: string) => (/^https?:\/\//i.test(href) ? href : new URL(href, site).toString());

/** The projects page as Markdown: each project's name, status, year, category, story, highlights and links */
async function projectsPage(site: string): Promise<AgentPage> {
  const { projects } = await getProjects();
  const byYear = (a: Project, b: Project) => (b.year ?? 0) - (a.year ?? 0);
  const featured = projects.filter((p) => p.featured).sort(byYear);
  featured.sort((a, b) => Number(!!b.writeup) - Number(!!a.writeup));
  const others = projects.filter((p) => !p.featured).sort(byYear);
  const block = (p: Project) => {
    const meta = [p.status && PROJECT_STATUS[p.status], p.year, p.category].filter(Boolean).join(' · ');
    const links = [
      p.writeup && `[read the story](${absolute(p.writeup, site)})`,
      p.homepage && `[live](${absolute(p.homepage, site)})`,
      p.github && `[source](${absolute(p.github, site)})`,
    ].filter(Boolean);
    return [
      `### ${p.name}`,
      meta,
      p.impact ?? p.description,
      p.highlights?.length ? p.highlights.map((h) => `- ${h}`).join('\n') : '',
      links.join(' · '),
    ]
      .filter(Boolean)
      .join('\n\n');
  };
  const body = [
    ...featured.map(block),
    others.length ? `## More projects\n\n${others.map(block).join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const title = CONTENT_PAGES.projects.title;
  const description = CONTENT_PAGES.projects.description;
  const path = '/projects/';
  return {
    key: 'projects',
    path,
    title,
    description,
    markdown: pageMarkdown({ page: { title, description }, markdown: body, site, path }),
  };
}

/** A page's record from the PDS, or its built-in record; null when the page has neither */
async function sitePageKey(key: AgentSitePageKey, site: string): Promise<AgentPage | null> {
  if (key === 'projects') return projectsPage(site);
  const page = (await getPage(key)) ?? pageFromRecord(builtInPage(key));
  if (!page) return null;
  return pageOfBlocks(key, `/${key === 'home' ? '' : `${key}/`}`, page, site);
}

/** Every page as Markdown: the site's own (its menu order, then projects), then the pages of Jeff's own */
export async function agentPages(site: string): Promise<AgentPage[]> {
  const [sitePages, records] = await Promise.all([
    Promise.all(AGENT_SITE_PAGES.map((key) => sitePageKey(key, site))),
    getPageRecords().catch((err) => {
      console.error('agent pages: reading the page records failed:', err);
      return [];
    }),
  ]);
  const own = await Promise.all(ownPagesOf(records).map(({ key, path, page }) => pageOfBlocks(key, path, page, site)));
  return [...sitePages.filter((p): p is AgentPage => p !== null), ...own];
}

/**
 * One page as Markdown, by its key (home is also `index`), or null if there's none there. A page
 * of Jeff's own is only served at a key one can have (isOwnKey), like its HTML page.
 */
export async function agentPage(key: string, site: string): Promise<AgentPage | null> {
  const wanted = key === 'index' ? 'home' : key;
  if ((AGENT_SITE_PAGES as readonly string[]).includes(wanted)) return sitePageKey(wanted as AgentSitePageKey, site);
  if (!isOwnKey(wanted)) return null;
  const page = ownPageOf(await getPageRecords(), wanted);
  return page ? pageOfBlocks(wanted, `/${wanted}/`, page, site) : null;
}
