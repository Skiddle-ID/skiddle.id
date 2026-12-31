// Posts in a language other than English (a post record's `lang`): their label in the lists, the
// language filter on /posts/, and the post page's language and Open Graph locale.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { BASE, launch } from './lib/preview.mjs';

const listHtml = await (await fetch(`${BASE}/posts/`)).text();
// Each post in the list: its address and language
const listed = [...listHtml.matchAll(/data-lang="([a-z-]+)"[^>]*>\s*<div[\s\S]*?<a href="(\/posts\/[a-z0-9-]+\/)"/g)].map((m) => ({ lang: m[1], path: m[2] }));
const foreign = listed.find((p) => p.lang !== 'en');
const langs = new Set(listed.map((p) => p.lang));

describe('post languages', () => {
  it('/posts/ gives every post its language', () => {
    assert.ok(listed.length > 0, 'no posts with data-lang on /posts/');
  });

  it('a post not in English has its label and locale', { skip: !foreign && 'every post is in English' }, async () => {
    const label = new RegExp(`href="${foreign.path}"[^>]*lang="${foreign.lang}"[\\s\\S]*?<span aria-hidden="true">${foreign.lang}</span><span class="sr-only">\\(in [A-Z]`);
    assert.match(listHtml, label);
    const html = await (await fetch(BASE + foreign.path)).text();
    assert.match(html, new RegExp(`<article[^>]*lang="${foreign.lang}"`));
    assert.match(html, new RegExp(`<html lang="${foreign.lang}"`));
    assert.match(html, /<meta property="og:locale" content="[a-z]{2}_[A-Z]{2}"/);
    assert.doesNotMatch(html, /<meta property="og:locale" content="en_US"/);
    assert.match(html, /· in [A-Z][a-z]+<\/span>/);
  });

  it('an English post says en_US and has no label', async () => {
    const en = listed.find((p) => p.lang === 'en');
    const html = await (await fetch(BASE + en.path)).text();
    assert.match(html, /<meta property="og:locale" content="en_US"/);
    assert.doesNotMatch(html, /· in English/);
  });

  describe('the language filter', { skip: langs.size < 2 && 'posts in one language only' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch();
      page = await browser.newPage();
    });
    after(() => browser?.close());

    const visible = () => page.$$eval('.post-item', (els) => els.filter((el) => !el.hidden).map((el) => el.dataset.lang));

    it('?lang= shows only that language, and "all" shows every post again', async () => {
      await page.goto(`${BASE}/posts/?lang=${foreign.lang}`, { waitUntil: 'load' });
      const shown = await visible();
      assert.ok(shown.length > 0);
      assert.ok(shown.every((l) => l === foreign.lang), `shown: ${shown}`);
      assert.match(await page.$eval('#postsSummary', (el) => el.textContent), / in [A-Z]/);
      assert.equal(await page.$eval(`#postsLangs a[data-lang="${foreign.lang}"]`, (a) => a.getAttribute('aria-current')), 'true');

      await page.click('#postsLangs a[data-lang=""]');
      assert.equal((await visible()).length, listed.length);
      assert.equal(new URL(page.url()).searchParams.get('lang'), null);
    });

    it('the filter and the search work together', async () => {
      await page.goto(`${BASE}/posts/?lang=en&q=zzzz-no-such-word`, { waitUntil: 'load' });
      assert.equal((await visible()).length, 0);
      assert.match(await page.$eval('#postsSummary', (el) => el.textContent), /^0 of \d+ posts in English match/);
    });

    it('an unknown language shows every post', async () => {
      await page.goto(`${BASE}/posts/?lang=xx`, { waitUntil: 'load' });
      assert.equal((await visible()).length, listed.length);
    });
  });
});
