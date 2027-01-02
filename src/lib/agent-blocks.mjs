/**
 * Pages made of blocks as Markdown (/<key>.md, /llms-full.txt, the MCP server): one renderer per kind
 * of block, mirroring the component of the same name in src/components/blocks/. A renderer gets the
 * block and a context `{ site, page, data }` (site: e.g. https://skiddle.id/; data: the PageData of
 * src/lib/page-data.ts) and returns Markdown, sync or async. Unknown kinds contribute nothing.
 * Plain JavaScript, so the tests run it in Node (scripts/agent-blocks.test.mjs).
 */
import { FALLBACK_NOW } from '../data/now.ts';
import { groupSeries, seriesStatus, seriesUrl } from './posts.ts';
import { portableMarkdown } from './agent-text.mjs';
import { spanLabel } from './timeline.mjs';

/** @typedef {import('./page-blocks.mjs').KnownBlock} KnownBlock */
/** @typedef {import('./page-blocks.mjs').BlockKind} BlockKind */
/** @typedef {import('./page-blocks.mjs').Link} Link */
/**
 * @typedef {object} BlockContext
 * @property {string} site
 * @property {import('./page-blocks.mjs').Page} page
 * @property {import('./page-data.ts').PageData} data
 */

/**
 * Markdown text as the site shows it: raw HTML shows as text there, so escape HTML tags rather than
 * emit them, and make site links absolute
 * @param {string} text
 * @param {string} site
 */
const md = (text, site) => portableMarkdown(text.replace(/<\/?[a-zA-Z][^>]*>/g, (tag) => tag.replace(/</g, '&lt;').replace(/>/g, '&gt;')), [], site).trim();
/** A link's address made absolute; anchors and mailto: stay as they are */
function abs(/** @type {string} */ href, /** @type {string} */ site) {
  if (href.startsWith('#') || /^mailto:/i.test(href) || /^https?:\/\//i.test(href)) return href;
  return new URL(href, site).toString();
}
const linkMd = (/** @type {Link} */ l, /** @type {string} */ site) => `[${l.label}](${abs(l.href, site)})`;
const linkList = (/** @type {Link[]} */ links, /** @type {string} */ site) => links.map((l) => `- ${linkMd(l, site)}`).join('\n');
/** Join the parts of a block, leaving out the empty ones */
const parts = (...xs) => xs.filter(Boolean).join('\n\n');
const day = (/** @type {string} */ iso) => iso.slice(0, 10);
const monthYear = (/** @type {string} */ iso) => {
  const d = new Date(iso);
  return `${d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })} ${d.getUTCFullYear()}`;
};
const capitalise = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);

/** One project as a list item or card */
function projectLines(/** @type {{ name: string, year?: number, category?: string, impact?: string, description: string, writeup?: string, homepage?: string, github?: string }} */ p, site) {
  const meta = [p.year, p.category].filter(Boolean).join(' · ');
  const links = [
    p.writeup ? `[read the story](${abs(p.writeup, site)})` : '',
    p.homepage ? `[live](${abs(p.homepage, site)})` : '',
    p.github ? `[source](${abs(p.github, site)})` : '',
  ].filter(Boolean);
  return parts(`### ${p.name}`, meta, p.impact ?? p.description, links.join(' · '));
}

/**
 * A renderer per kind of block in BLOCKS (src/lib/page-blocks.mjs)
 * @type {{ [K in BlockKind]: (block: Extract<KnownBlock, { kind: K }>, ctx: BlockContext) => string | Promise<string> }}
 */
export const BLOCK_MARKDOWN = {
  profile: async (b, { site, data }) => {
    const status = b.hideStatus ? null : await data.status();
    return parts(
      `# ${b.greeting}`,
      b.tagline,
      status && `Status: ${status.emoji ? `${status.emoji} ` : ''}${capitalise(status.label)} (${abs('/status/', site)})`,
    );
  },
  markdown: (b, { site }) => md(b.text, site),
  links: (b, { site }) => {
    if (b.buttons) return parts(b.label && `**${b.label}**`, linkList(b.links, site));
    const line = b.links.map((l) => linkMd(l, site)).join(' · ');
    return b.label ? `${b.label}: ${line}` : line;
  },
  now: async (_b, { site, data }) => {
    const now = await data.now();
    const items = now?.items ?? FALLBACK_NOW;
    return parts(
      `## Now`,
      now && `Updated ${day(now.updatedAt)}: ${abs('/now/', site)}`,
      items.map((i) => `- ${md(i, site)}`).join('\n'),
    );
  },
  thisWeek: async (_b, { site, data }) => {
    const week = await data.week();
    if (!week) return '';
    const events = week.events.map((e) => {
      const meta = [spanLabel(e.startsOn, e.endsOn), e.city].filter(Boolean).join(' · ');
      return `- ${e.title ?? e.label}${meta ? ` (${meta})` : ''}`;
    });
    return parts(`## This week`, week.week.label, [...events, week.activity && `- ${week.activity}`].filter(Boolean).join('\n'), `Timeline: ${abs('/timeline/', site)}`);
  },
  projects: async (b, { site, data }) => {
    const all = await data.projects();
    const selected = b.projects.map((id) => all.find((p) => p.id === id)).filter((p) => !!p);
    return parts(`## Selected work`, `All projects: ${abs('/projects/', site)}`, selected.map((p) => projectLines(p, site)).join('\n\n'));
  },
  recentPosts: async (b, { site, data }) => {
    const { posts, seriesInfo } = await data.posts();
    const series = b.hideSeries ? [] : groupSeries(posts, seriesInfo);
    const seen = new Set();
    const recent = posts
      .filter((p) => {
        if (b.hideSeries || !p.data.series) return true;
        if (seen.has(p.data.series)) return false;
        seen.add(p.data.series);
        return true;
      })
      .slice(0, b.limit);
    const seriesMd = series.map((s) => `- [${s.name}](${abs(seriesUrl(s.slug), site)}): ${seriesStatus(s)}`);
    const postsMd = recent.map((p) => `- [${p.data.title}](${abs(`/posts/${p.id}/`, site)}) (${day(p.data.pubDate.toISOString())})${p.data.description ? `: ${p.data.description}` : ''}`);
    return parts(`## Writing`, `All posts: ${abs('/posts/', site)}`, seriesMd.length ? `### series\n\n${seriesMd.join('\n')}` : '', `### recent\n\n${postsMd.join('\n')}`);
  },
  testimonials: async (_b, { data }) => {
    const { testimonials } = await data.services();
    const shown = testimonials.slice(0, 5);
    if (!shown.length) return '';
    return parts(
      '## What people say',
      shown.map((t) => `> “${t.quote}”\n>\n> — ${t.author}${t.role ? `, ${t.role}` : ''}`).join('\n\n'),
    );
  },
  callToAction: (b, { site }) =>
    parts(`## ${b.title}`, b.text, b.links.length ? linkList(b.links, site) : ''),
  facts: (b) =>
    parts(b.heading && `# ${b.heading}`, b.facts.length ? b.facts.map((f) => `- ${f.label}: ${f.value}`).join('\n') : ''),
  section: (b, { site }) => parts(b.title && `## ${b.title}`, md(b.text, site)),
  principles: (b) =>
    parts(`## ${b.title}`, b.principles.map((p, i) => `${i + 1}. **${p.title}**: ${p.body}`).join('\n')),
  soFar: (b, { site }) =>
    parts(
      `## ${b.title}`,
      [
        ...b.milestones.map((m) => `- ${m.year}: ${m.text}${m.href ? ` ([${m.link ?? 'read the post'}](${abs(m.href, site)}))` : ''}`),
        `- now: ${b.current}`,
      ].join('\n'),
    ),
  contact: (b, { site }) => parts(`## ${b.title}`, b.text, b.links.length ? linkList(b.links, site) : ''),
  nowFull: async (b, { site, data }) => {
    const now = await data.now();
    const items = now?.items ?? FALLBACK_NOW;
    return parts(
      `# ${b.heading}`,
      b.text && md(b.text, site),
      now && `Last updated ${day(now.updatedAt)}`,
      now?.intro && md(now.intro, site),
      items.map((i) => `- ${md(i, site)}`).join('\n'),
    );
  },
  uses: (b, { site, page }) => {
    const count = b.sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0);
    const updated = page.updatedAt && monthYear(new Date(page.updatedAt));
    const sections = b.sections.map((s) =>
      parts(
        `## ${s.title}`,
        s.blurb,
        s.groups
          .map((g) => parts(`### ${g.title}`, g.items.map((i) => `- ${i.href ? `[${i.name}](${abs(i.href, site)})` : i.name}${i.note ? `: ${i.note}` : ''}`).join('\n')))
          .join('\n\n'),
      ),
    );
    return parts(
      `# ${b.heading}`,
      b.text && md(b.text, site),
      `${count} things${updated ? ` · last updated ${updated}` : ''}`,
      sections.join('\n\n'),
      b.outro && md(b.outro, site),
    );
  },
  cvHeader: (b, { site }) => {
    const years = b.since ? new Date().getFullYear() - b.since : 0;
    const contact = [
      b.email && `[${b.email}](mailto:${b.email})`,
      `[skiddle.id](${abs('/', site)})`,
      b.github && `[GitHub](${b.github})`,
      b.bluesky && `[Bluesky](${b.bluesky})`,
    ].filter(Boolean);
    return parts(
      `# ${b.name}`,
      [b.title, b.location].filter(Boolean).join(' · '),
      contact.join(' · '),
      b.summary.join('\n\n'),
      [years > 0 && `${years}+ years in infrastructure`, b.status && md(b.status, site)].filter(Boolean).join(' · '),
      b.highlights.length
        ? `### Highlights\n\n${b.highlights.map((h) => `- **${h.value}**: ${h.label}${h.href ? ` ([story](${abs(h.href, site)}))` : ''}`).join('\n')}`
        : '',
    );
  },
  jobs: (b) => {
    const endOf = (/** @type {{ end?: string }} */ p) => p.end ?? 'Present';
    const range = (/** @type {{ start: string, end?: string }[]} */ ps) => {
      const starts = ps.map((p) => p.start).sort();
      const ends = ps.map(endOf);
      return `${starts[0]} – ${ends.includes('Present') ? 'Present' : ends.sort().at(-1)}`;
    };
    const companies = b.jobs.map((c) =>
      parts(
        `### ${c.company}`,
        `${range(c.positions)}${c.description ? `\n\n${c.description}` : ''}`,
        c.positions
          .map((p) =>
            parts(
              `#### ${p.role}${p.employment ? ` (${p.employment.toLowerCase()})` : ''}`,
              `${p.start} – ${endOf(p)}${p.client ? ` · for ${p.client}, via ${c.company.replace(/ Pte\. Ltd\.$/, '')}` : ''}`,
              p.highlights.length ? p.highlights.map((h) => `- ${h}`).join('\n') : '',
            ),
          )
          .join('\n\n'),
      ),
    );
    return parts(`## ${b.title}`, companies.join('\n\n'));
  },
  skills: (b) => parts(`## ${b.title}`, b.groups.map((g) => `### ${g.title}\n\n${g.items.join(', ')}`).join('\n\n')),
  projectGrid: async (b, { site, data }) => {
    const all = await data.projects();
    const selected = b.projects.map((id) => all.find((p) => p.id === id)).filter((p) => !!p);
    const others = b.others.map(
      (o) =>
        `- **${o.title}**${o.status ? ` (${o.status.toLowerCase()})` : ''}: ${o.description}${o.live ? ` · [live](${o.live})` : ''}${o.source ? ` · [source](${o.source})` : ''}`,
    );
    return parts(
      `## ${b.title}`,
      `All projects: ${abs('/projects/', site)}`,
      selected.map((p) => projectLines(p, site)).join('\n\n'),
      others.length ? `### Other projects\n\n${others.join('\n')}` : '',
    );
  },
  education: (b) =>
    parts(
      `## ${b.title}`,
      b.schools
        .map((e) =>
          parts(
            `### ${e.degree}`,
            `${e.school} · ${e.start ?? ''}${e.end ? ` – ${e.end}` : ''}`,
            e.description,
          ),
        )
        .join('\n\n'),
      b.certifications.length ? parts(`## ${b.certificationsTitle}`, b.certifications.map((c) => `- ${c.title}: ${c.when}`).join('\n')) : '',
    ),
  cvContact: (b, { site }) => parts(`## ${b.title}`, b.text, b.links.length ? linkList(b.links, site) : ''),
  servicesIntro: (b, { site }) =>
    parts(
      `# ${b.heading}`,
      b.tagline,
      b.lines.map((l) => md(l, site)).join('\n\n'),
      b.status,
      b.links.length ? linkList(b.links, site) : '',
    ),
  highlights: (b, { site }) =>
    b.highlights.length
      ? parts(
          `## ${b.label}`,
          b.highlights.map((h) => `- **${h.value}**: ${h.label}${h.href ? ` ([story](${abs(h.href, site)}))` : ''}`).join('\n'),
        )
      : '',
  services: async (b, { site, data }) => {
    const { services } = await data.services();
    const mailto = (/** @type {string} */ subject) =>
      `mailto:${b.email}?subject=${encodeURIComponent(subject)}${b.brief ? `&body=${encodeURIComponent(b.brief)}` : ''}`;
    const cards = services.map((svc) =>
      parts(
        `### ${svc.name}`,
        svc.category,
        svc.description,
        svc.features?.length ? svc.features.map((f) => `- ${f}`).join('\n') : '',
        `[Ask about this](${abs(mailto(`Inquiry: ${svc.name}`), site)})`,
      ),
    );
    return parts(`## ${b.title}`, cards.join('\n\n'));
  },
  steps: (b) => parts(`## ${b.title}`, b.steps.map((s, i) => `${i + 1}. **${s.title}**: ${s.body}`).join('\n')),
  reviews: async (b, { data }) => {
    const { testimonials } = await data.services();
    if (!testimonials.length) return '';
    const avg = (testimonials.reduce((n, t) => n + t.rating, 0) / testimonials.length).toFixed(1);
    const cards = testimonials.map(
      (t) =>
        `> “${t.quote}”\n>\n> — ${t.author}${t.role ? `, ${t.role}` : ''}${t.serviceName ? ` · ${t.serviceName} · ${t.rating}/5` : ` · ${t.rating}/5`}`,
    );
    return parts(`## ${b.title}`, `★ ${avg} average · ${testimonials.length} ${testimonials.length === 1 ? 'review' : 'reviews'}`, cards.join('\n\n'));
  },
  brief: (b, { site }) =>
    parts(`## ${b.title}`, b.text, b.points.length ? b.points.map((p) => `- ${p}`).join('\n') : '', b.links.length ? linkList(b.links, site) : ''),
  blueskyPosts: async (b, { site, data }) => {
    const shown = await data.notes();
    const notes = shown?.notes ?? [];
    const notesMd = notes.map((n) => {
      const extra = n.attachments.flatMap((a) => (a.kind === 'link' ? [a.url] : a.kind === 'video' || a.kind === 'quote' || a.kind === 'record' ? [a.url] : []));
      return `- ${n.text}${extra.length ? `\n  ${extra.join(' ')}` : ''}\n  ${day(n.createdAt)}: ${n.url}`;
    });
    return parts(`# ${b.heading}`, b.text && md(b.text, site), notesMd.length ? notesMd.join('\n') : 'No notes yet.', `Notes: ${abs('/notes/', site)}`);
  },
};

/**
 * A page's blocks as Markdown, in order, joined with blank lines
 * @param {import('./page-blocks.mjs').Page} page
 * @param {import('./page-data.ts').PageData} data
 * @param {string} site
 */
export async function blocksMarkdown(page, data, site) {
  const out = [];
  for (const placed of page.blocks) {
    if (placed.block.kind === 'unknown') continue;
    const render = /** @type {(b: any, ctx: BlockContext) => string | Promise<string>} */ (BLOCK_MARKDOWN[placed.block.kind]);
    const text = (await render(placed.block, { site, page, data })).trim();
    if (text) out.push(text);
  }
  return out.join('\n\n');
}
