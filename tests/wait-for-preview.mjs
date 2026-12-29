// CI: waits until Cloudflare has deployed a preview of this PR's head commit, then writes its URL
// to $GITHUB_OUTPUT (url=…). Cloudflare's bot keeps one comment on the PR with a row per commit
// and a line with the branch's preview URL and the commit it shows. The row's shape has changed
// over time: today it has a Status column whose link text says "Deployed" or "Failed"; older
// comments carried bold "Build:"/"Deployment:" labels. Both are parsed. The version URL is used
// if it answers; otherwise the branch URL, once it shows the head commit.
//
// Cloudflare doesn't always post or update that comment, though the preview is deployed. So after a
// few minutes without a row for the head commit, the branch's preview URL is used too, once its
// pages say they were built from the head commit (<meta name="build">, src/components/base-head.astro).
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA, GITHUB_OUTPUT, GITHUB_HEAD_REF } = process.env;
// The Worker and its workers.dev subdomain: a branch's preview is https://<branch>-skiddle-id.skiddle.workers.dev
const WORKER = 'skiddle-id';
const SUBDOMAIN = 'skiddle';
const FALLBACK_AFTER_MS = 3 * 60 * 1000;
const BOT = 'cloudflare-workers-and-pages[bot]';
const TIMEOUT_MS = 20 * 60 * 1000;
const started = Date.now();

async function botComment() {
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments?per_page=100`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return (await res.json()).filter((c) => c.user?.login === BOT).pop()?.body ?? '';
}

/** { url, build, deployment, status } for the head commit's row, if there is one */
export function headRow(body, headSha = HEAD_SHA) {
  for (const [, row] of body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const sha = /<td>([0-9a-f]{7,40})<\/td>/.exec(row)?.[1];
    if (!sha || !headSha.startsWith(sha)) continue;
    return {
      url: /href="(https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev)"/.exec(row)?.[1],
      build: /Build:<\/b>\s*([^<]+)/.exec(row)?.[1]?.trim() ?? '',
      deployment: /Deployment:<\/b>\s*([^<]+)/.exec(row)?.[1]?.trim() ?? '',
      status: /deployments\/[a-z0-9-]+\/?">([^<]+)<\/a>/.exec(row)?.[1]?.trim() ?? '',
    };
  }
  return undefined;
}

/** A row's outcome: 'failed', 'success', or 'pending' while the build runs */
export function rowOutcome(row) {
  const all = `${row.build} ${row.deployment} ${row.status}`.toLowerCase();
  if (/fail|cancel/.test(all)) return 'failed';
  if (/success|deployed/.test(all)) return 'success';
  return 'pending';
}

/** The branch's preview URL, if the comment says it shows the head commit */
function branchUrl(body) {
  const m = /Preview URL:\s*(https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev)\s*\(commit ([0-9a-f]{7,40})\)/.exec(body);
  return m && HEAD_SHA.startsWith(m[2]) ? m[1] : undefined;
}

/** The branch's preview URL, if its home page was built from the head commit */
async function branchPreviewAtHead() {
  if (!GITHUB_HEAD_REF) return undefined;
  const slug = GITHUB_HEAD_REF.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const url = `https://${slug}-${WORKER}.${SUBDOMAIN}.workers.dev`;
  const page = await fetch(`${url}/?build=${Date.now()}`).then((r) => (r.ok ? r.text() : ''), () => '');
  const build = /<meta name="build" content="([0-9a-f]{7,40})"/.exec(page)?.[1];
  return build && HEAD_SHA.startsWith(build) ? url : undefined;
}

async function main() {
  let last = '';
  while (Date.now() - started < TIMEOUT_MS) {
    const body = await botComment().catch((e) => (console.log(e.message), ''));
    const row = headRow(body);
    const outcome = row ? rowOutcome(row) : 'pending';
    const status = row ? `build ${row.build || '…'}, deployment ${row.deployment || '…'}, status ${row.status || '…'}` : 'no preview row for this commit yet';
    if (status !== last) console.log(`${HEAD_SHA.slice(0, 7)}: ${status}`);
    last = status;
    if (outcome === 'failed') {
      console.error('Cloudflare could not build or deploy the preview: see "Workers Builds: skiddle-id".');
      process.exit(1);
    }
    if (outcome === 'success') {
      for (const url of [row.url, branchUrl(body)].filter(Boolean)) {
        if (await fetch(url).then((r) => r.ok, () => false)) {
          console.log(`Preview: ${url}`);
          if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `url=${url}\n`);
          process.exit(0);
        }
      }
    }
    if (!row && Date.now() - started > FALLBACK_AFTER_MS) {
      const url = await branchPreviewAtHead();
      if (url) {
        console.log(`No row from Cloudflare's bot, but ${url} was built from ${HEAD_SHA.slice(0, 7)}.\nPreview: ${url}`);
        if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `url=${url}\n`);
        process.exit(0);
      }
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
  console.error(`No preview of ${HEAD_SHA.slice(0, 7)} after ${TIMEOUT_MS / 60000} minutes.`);
  process.exit(1);
}

// Run only as a script, not when the tests import the parser.
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
