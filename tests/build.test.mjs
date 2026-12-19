import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildSite, outDirProblem } from '../src/build.mjs';
import { loadContent, selectContent } from '../src/content.mjs';
import { escapeHtml } from '../src/escape.mjs';
import { renderHome } from '../src/render/home.mjs';
import { bodyImageSources } from '../src/render/parts.mjs';
import { sectionsFor } from '../src/render/sections.mjs';

const run = promisify(execFile);

const REPO = fileURLToPath(new URL('../', import.meta.url));
const REAL = fileURLToPath(new URL('../content/', import.meta.url));
const FIXTURE = fileURLToPath(new URL('./fixtures/content/', import.meta.url));

const tempDirs = [];
after(() => Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

async function tempDir(prefix = 'site-') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

const builds = new Map();
/** Build once per (content, drafts) pair and share the result; tests only read it. */
function build(contentDir, drafts) {
  const key = `${contentDir}|${drafts}`;
  if (!builds.has(key)) {
    builds.set(
      key,
      tempDir().then(async (outDir) => ({ outDir, ...(await buildSite({ contentDir, outDir, drafts })) })),
    );
  }
  return builds.get(key);
}

const read = (outDir, file) => fs.readFile(path.join(outDir, file), 'utf8');
const exists = (file) => fs.access(file).then(() => true, () => false);

async function htmlFiles(outDir) {
  const entries = await fs.readdir(outDir, { recursive: true });
  return entries.filter((file) => file.endsWith('.html')).sort();
}

const sectionIds = (html) => [...html.matchAll(/<section class="panel[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
const panelNumbers = (html) => [...html.matchAll(/<p class="panel-number">([^<]*)<\/p>/g)].map((m) => m[1]);
const mastheadTexts = (html) => {
  const nav = html.match(/<nav class="masthead-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
  return [...nav.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
};

function attributes(tag) {
  const attrs = {};
  for (const m of tag.replace(/^<\w+/, '').replace(/\/?>$/, '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
    attrs[m[1]] = m[2] ?? '';
  }
  return attrs;
}

const imgTags = (html) => html.match(/<img\b[^>]*>/g) ?? [];

const BADGE = '<span class="label label-draft">[ DRAFT ]</span>';
/** The `.meta` line that comes right before a heading with the given class and text. */
const metaBefore = (html, headingClass, title) => {
  // A paper's labels end with its links, then its title opens the paper's text box; paper
  // and work titles are links, and a work title carries the outward arrow.
  const pattern = new RegExp(
    `<p class="meta">((?:(?!</p>)[\\s\\S])*)</p>\\s*` +
      `(?:<p class="paper-source">(?:(?!</p>)[\\s\\S])*</p>\\s*</div>\\s*<div class="paper-body">\\s*)?` +
      `<h([34]) class="${headingClass}">(?:<a href="[^"]*">)?${title}(?: <span aria-hidden="true">↗</span>)?(?:</a>)?</h\\2>`,
  );
  return html.match(pattern)?.[1];
};

let draftsOnly;
/** A copy of the fixture in which every paper, journey and photo group is a draft. */
function draftsOnlyContent() {
  draftsOnly ??= tempDir('drafts-only-').then(async (dir) => {
    await fs.cp(FIXTURE, dir, { recursive: true });
    const file = path.join(dir, 'site.json');
    const site = JSON.parse(await fs.readFile(file, 'utf8'));
    for (const item of [...site.research, ...site.journeys, ...site.photoGroups]) item.draft = true;
    await fs.writeFile(file, JSON.stringify(site, null, 2));
    return dir;
  });
  return draftsOnly;
}

const bracketed = (sections) => sections.filter((s) => s.label).map((s) => `[ ${s.label} ]`);
const numbered = (sections) => sections.map((_, index) => String(index).padStart(2, '0'));

// Tests that read the real content/ folder assert only what stays true as the owner publishes
// journeys and photos, deletes the draft samples, or adds and removes work items. The exact
// shapes (which sections, how many pages, frame counts) are asserted on the fixtures below.

test('real content: builds show the sections the selected content implies, numbered in order', async () => {
  for (const drafts of [false, true]) {
    const selected = selectContent(await loadContent(REAL), { drafts });
    const sections = sectionsFor(selected);
    const { outDir, pages } = await build(REAL, drafts);
    const html = await read(outDir, 'index.html');
    const ids = sectionIds(html);

    assert.deepEqual(ids, sections.map((s) => s.id), `drafts: ${drafts}`);
    assert.deepEqual(panelNumbers(html), numbered(sections));
    assert.deepEqual(mastheadTexts(html), bracketed(sections));
    // Independent of sectionsFor: what must be there, and what is there only when there is content.
    assert.deepEqual([ids[0], ids.at(-1)], ['intro', 'contact']);
    assert.ok(ids.indexOf('about') > ids.indexOf('research') && ids.indexOf('about') > ids.indexOf('work'));
    if (ids.includes('work') && ids.includes('research')) assert.ok(ids.indexOf('work') < ids.indexOf('research'), 'work before research');
    assert.equal(ids.includes('research'), selected.research.length > 0);
    assert.equal(ids.includes('work'), selected.work.length > 0);
    assert.equal(ids.includes('journeys'), selected.journeys.length > 0);
    assert.equal(ids.includes('photos'), selected.photoGroups.length > 0);
    assert.equal(html.includes('intro-sheet'), selected.photoGroups.some((group) => group.photos.length > 0));
    assert.deepEqual(pages, ['index.html', ...selected.journeys.map((j) => `journeys/${j.slug}.html`)]);
    assert.equal(await exists(path.join(outDir, 'journeys')), selected.journeys.length > 0);
    for (const asset of ['assets/css/site.css', 'assets/js/site.mjs']) {
      assert.ok(await exists(path.join(outDir, asset)), asset);
    }
  }
});

/**
 * What only the draft items of a site carry: what a drafts selection has and a public
 * one does not. Texts are work titles, journey titles and excerpts, place names and photo
 * alt texts. A draft text that also occurs inside published content (a draft place "Leh"
 * beside a published "Leh, Ladakh") cannot be told apart in the HTML, so it is left out.
 * @param {import('../src/content.mjs').Site} site
 */
function draftOnly(site) {
  const all = selectContent(site, { drafts: true });
  const pub = selectContent(site, { drafts: false });
  const texts = (s) => [
    ...s.research.map((paper) => paper.title),
    ...s.work.map((item) => item.title),
    ...s.journeys.flatMap((journey) => [journey.title, journey.excerpt, journey.lead.alt]),
    ...s.photoGroups.flatMap((group) => [group.place, ...group.photos.map((photo) => photo.alt)]),
  ];
  const images = (s) => [
    ...s.journeys.flatMap((journey) => [journey.lead.src, ...bodyImageSources(journey.body)]),
    ...s.photoGroups.flatMap((group) => group.photos.map((photo) => photo.src)),
  ];
  const strings = (value) =>
    typeof value === 'string' ? [value] : Object.values(value && typeof value === 'object' ? value : {}).flatMap(strings);
  const published = strings(pub);
  const pubImages = new Set(images(pub));
  const pubSlugs = new Set(pub.journeys.map((journey) => journey.slug));
  return {
    texts: [...new Set(texts(all))].filter((text) => !published.some((string) => string.includes(text))),
    slugs: all.journeys.map((journey) => journey.slug).filter((slug) => !pubSlugs.has(slug)),
    images: [...new Set(images(all))].filter((src) => !pubImages.has(src)),
  };
}

/** Every place a public build in `outDir` shows something that only drafts carry. */
async function draftLeaks(site, outDir) {
  const { texts, slugs, images } = draftOnly(site);
  const leaks = [];
  for (const file of await htmlFiles(outDir)) {
    const html = await read(outDir, file);
    if (html.includes('[ DRAFT ]')) leaks.push(`${file}: a draft label`);
    for (const text of texts) {
      if (html.includes(text) || html.includes(escapeHtml(text))) leaks.push(`${file}: "${text}"`);
    }
    // A slug shows up in the HTML as a link to its page.
    for (const slug of slugs) {
      if (html.includes(`journeys/${slug}.html`) || html.includes(`"${slug}.html`)) leaks.push(`${file}: a link to ${slug}`);
    }
  }
  for (const slug of slugs) {
    if (await exists(path.join(outDir, 'journeys', `${slug}.html`))) leaks.push(`journeys/${slug}.html: a draft page`);
  }
  for (const src of images) {
    if (await exists(path.join(outDir, src))) leaks.push(`${src}: a draft image`);
  }
  return leaks;
}

test('public builds hold no draft label, draft text, draft page or draft image', async () => {
  for (const contentDir of [REAL, FIXTURE]) {
    const site = await loadContent(contentDir);
    const { outDir } = await build(contentDir, false);
    assert.deepEqual(await draftLeaks(site, outDir), [], contentDir);
  }
  // The fixture has drafts of every kind, so the check above had something to find.
  const fixture = draftOnly(await loadContent(FIXTURE));
  assert.ok(fixture.texts.includes('Unfinished work') && fixture.texts.includes('Hidden place'), fixture.texts.join(' | '));
  assert.deepEqual(fixture.slugs, ['unfinished-trip']);
  assert.deepEqual(fixture.images.sort(), ['photos/draft-frame.svg', 'photos/hidden.svg', 'photos/lead-draft.svg']);
});

test('real content: first screen carries name, affiliation and email', async () => {
  for (const drafts of [false, true]) {
    const { outDir } = await build(REAL, drafts);
    const html = await read(outDir, 'index.html');
    const start = html.indexOf('<section class="panel panel-intro"');
    const end = html.indexOf('<section class="panel', start + 1);
    const intro = html.slice(start, end);
    for (const text of ['Ankit Raj', 'Scam AI', 'ankit@scam.ai']) assert.ok(intro.includes(text), text);
    assert.ok(intro.includes('href="mailto:ankit@scam.ai"'));
    assert.ok(intro.includes('href="https://scam.ai"'));
  }
});

test('a public build with only draft papers, journeys and photos renders intro, work, about, contact as 00-03', async () => {
  const { outDir, pages } = await build(await draftsOnlyContent(), false);
  assert.deepEqual(pages, ['index.html']);
  const html = await read(outDir, 'index.html');
  assert.deepEqual(sectionIds(html), ['intro', 'work', 'about', 'contact']);
  assert.deepEqual(panelNumbers(html), ['00', '01', '02', '03']);
  assert.deepEqual(mastheadTexts(html), ['[ WORK ]', '[ ABOUT ]', '[ CONTACT ]']);
  assert.deepEqual(
    [...html.matchAll(/<a class="ticks-major"[^>]* aria-label="([^"]*)">/g)].map((m) => m[1]),
    ['00 Intro', '01 Work', '02 About', '03 Contact'],
  );
  assert.ok(!html.includes('[ DRAFT ]'));
  assert.ok(!html.includes('intro-sheet'), 'no contact sheet without photos');
  assert.equal(await exists(path.join(outDir, 'journeys')), false);
  assert.equal(await exists(path.join(outDir, 'photos')), false, 'draft images are not copied');
  assert.ok(await exists(path.join(outDir, 'assets/css/site.css')));
});

test('drafts build renders seven sections in order with bracket labels', async () => {
  const { outDir, pages } = await build(FIXTURE, true);
  assert.deepEqual(pages, [
    'index.html',
    'journeys/himalaya-trek.html',
    'journeys/unfinished-trip.html',
    'journeys/older-trip.html',
  ]);
  const html = await read(outDir, 'index.html');
  assert.deepEqual(sectionIds(html), ['intro', 'work', 'research', 'about', 'journeys', 'photos', 'contact']);
  assert.deepEqual(panelNumbers(html), ['00', '01', '02', '03', '04', '05', '06']);
  assert.deepEqual(mastheadTexts(html), ['[ WORK ]', '[ RESEARCH ]', '[ ABOUT ]', '[ JOURNEYS ]', '[ PHOTOS ]', '[ CONTACT ]']);
  assert.ok(html.includes('[ DRAFT ]'));
  assert.ok(html.includes('id="place-1"') && html.includes('id="place-2"'));
  const ticks = [
    ...html.matchAll(/<a class="ticks-major" href="#(\w+)" data-section="(\w+)" aria-label="([^"]*)">(\d+)<\/a>/g),
  ];
  assert.deepEqual(
    ticks.map((m) => [m[1], m[2], m[3], m[4]]),
    [
      ['intro', 'intro', '00 Intro', '00'],
      ['work', 'work', '01 Work', '01'],
      ['research', 'research', '02 Research', '02'],
      ['about', 'about', '03 About', '03'],
      ['journeys', 'journeys', '04 Journeys', '04'],
      ['photos', 'photos', '05 Photos', '05'],
      ['contact', 'contact', '06 Contact', '06'],
    ],
  );
  assert.ok(html.includes('<main id="track" class="track">'), 'the page itself scrolls, so the track is plain');
  assert.ok(!html.includes('scroll-hint') && !html.includes('tabindex'), 'nothing hints at or takes over scrolling');
  assert.equal((html.match(/class="ticks-minor"/g) ?? []).length, 28);
  assert.equal((html.match(/<li class="frame">/g) ?? []).length, 2 + 5, 'two intro frames plus five in the photo groups');
});

test('sectionsFor numbers only the sections that render', async () => {
  const site = await loadContent(FIXTURE);
  const all = [
    { id: 'intro', label: null, number: '00' },
    { id: 'work', label: 'WORK', number: '01' },
    { id: 'research', label: 'RESEARCH', number: '02' },
    { id: 'about', label: 'ABOUT', number: '03' },
    { id: 'journeys', label: 'JOURNEYS', number: '04' },
    { id: 'photos', label: 'PHOTOS', number: '05' },
    { id: 'contact', label: 'CONTACT', number: '06' },
  ];
  assert.deepEqual(sectionsFor(selectContent(site, { drafts: false })), all);
  assert.deepEqual(sectionsFor(selectContent(site, { drafts: true })), all);

  const draftsOnly = await loadContent(await draftsOnlyContent());
  assert.deepEqual(sectionsFor(selectContent(draftsOnly, { drafts: false })), [
    { id: 'intro', label: null, number: '00' },
    { id: 'work', label: 'WORK', number: '01' },
    { id: 'about', label: 'ABOUT', number: '02' },
    { id: 'contact', label: 'CONTACT', number: '03' },
  ]);
  assert.deepEqual(
    sectionsFor(selectContent(draftsOnly, { drafts: true })).map((s) => s.id),
    ['intro', 'work', 'research', 'about', 'journeys', 'photos', 'contact'],
  );
});

test('every image is lazy with alt and dimensions, except the lead', async () => {
  let leads = 0;
  for (const [contentDir, drafts] of [[REAL, true], [FIXTURE, true], [FIXTURE, false]]) {
    const { outDir } = await build(contentDir, drafts);
    for (const file of await htmlFiles(outDir)) {
      const tags = imgTags(await read(outDir, file));
      if (contentDir === FIXTURE) assert.ok(tags.length > 0, `${file} has images`);
      const pageLeads = tags.filter((tag) => attributes(tag).class === 'lead');
      assert.equal(pageLeads.length, file.startsWith('journeys/') ? 1 : 0, `${file} lead count`);
      leads += pageLeads.length;
      for (const tag of tags) {
        const attrs = attributes(tag);
        assert.ok(attrs.alt && attrs.alt.trim() !== '', `${file}: alt in ${tag}`);
        assert.match(attrs.width, /^[1-9]\d*$/, `${file}: width in ${tag}`);
        assert.match(attrs.height, /^[1-9]\d*$/, `${file}: height in ${tag}`);
        assert.equal(attrs.decoding, 'async', `${file}: decoding in ${tag}`);
        if (attrs.class === 'lead') {
          assert.equal(attrs.loading, 'eager', tag);
          assert.equal(attrs.fetchpriority, 'high', tag);
        } else {
          assert.equal(attrs.loading, 'lazy', `${file}: loading in ${tag}`);
          assert.equal(attrs.fetchpriority, undefined, `${file}: fetchpriority in ${tag}`);
        }
      }
    }
  }
  assert.ok(leads >= 4, 'lead images were checked');
});

test('every internal link and asset resolves', async () => {
  const external = /^(https?:|mailto:|data:|\/\/)/;
  for (const [contentDir, drafts] of [[REAL, true], [REAL, false], [FIXTURE, true], [FIXTURE, false]]) {
    const { outDir } = await build(contentDir, drafts);
    let checked = 0;
    for (const file of await htmlFiles(outDir)) {
      const html = await read(outDir, file);
      for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
        if (external.test(url)) continue;
        assert.ok(!url.startsWith('/'), `${file}: root-relative URL ${url}`);
        const [target, fragment] = url.split('#');
        // assetUrl encodes each path segment with encodeURIComponent, so decode the same way.
        const decoded = target.split('/').map(decodeURIComponent).join('/');
        const targetFile = target === '' ? path.join(outDir, file) : path.resolve(outDir, path.dirname(file), decoded);
        assert.ok(await exists(targetFile), `${file}: ${url} does not resolve`);
        if (fragment) {
          const targetHtml = await fs.readFile(targetFile, 'utf8');
          assert.ok(targetHtml.includes(`id="${fragment}"`), `${file}: no id="${fragment}" in ${path.basename(targetFile)}`);
        }
        checked += 1;
      }
    }
    assert.ok(checked > 0, `no internal links found in ${contentDir} (drafts: ${drafts})`);
  }
});

test('journey page shows tags, title, date and read time', async () => {
  const { outDir } = await build(FIXTURE, false);
  const html = await read(outDir, 'journeys/himalaya-trek.html');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('<title>Over the pass · Test Owner</title>'));
  assert.ok(html.includes('<body class="page-journey">'));
  assert.ok(html.includes('<li class="label">[ HIMALAYA ]</li>') && html.includes('<li class="label">[ TREK ]</li>'));
  assert.match(html, /<h1 class="article-title">Over the pass<\/h1>/);
  assert.ok(html.includes('<time class="label" datetime="2026-03-14">[ 14 MAR 2026 ]</time>'));
  assert.match(html, /<span class="label">\[ \d+ MIN READ \]<\/span>/);
  const lead = imgTags(html).map(attributes).filter((attrs) => attrs.class === 'lead');
  assert.equal(lead.length, 1);
  assert.ok(lead[0].src.startsWith('../'), lead[0].src);
  assert.ok(html.includes('<figcaption class="caption">2026.03 · <span class="nowrap">28.0000° N, 85.0000° E</span></figcaption>'));
  assert.ok(!html.includes('<script'), 'no script on journey pages');
  assert.ok(!html.includes('id="track"') && !html.includes('class="ticks"'));
  assert.ok(html.includes('<a class="skip-link" href="#main">'));
  assert.ok(html.includes('<main class="article" id="main">'));
  assert.ok(html.includes('<a class="masthead-name" href="../index.html#intro">Test Owner</a>'));
  assert.deepEqual(mastheadTexts(html), ['[ WORK ]', '[ RESEARCH ]', '[ ABOUT ]', '[ JOURNEYS ]', '[ PHOTOS ]', '[ CONTACT ]']);
  assert.ok(html.includes('<a href="../index.html#journeys" data-section="journeys" aria-current="true">[ JOURNEYS ]</a>'));
  assert.equal((html.match(/aria-current/g) ?? []).length, 1);
  assert.ok(
    html.includes(
      '<footer class="site-footer"><p>Test Owner · <a href="https://acme.example">Acme Labs</a> · <a href="mailto:owner@acme.example">owner@acme.example</a></p></footer>',
    ),
  );

  const older = await read(outDir, 'journeys/older-trip.html');
  assert.ok(!older.includes('<figcaption class="caption">'), 'a lead without date or coordinates has no caption');
});

test('journey pager links newer and older journeys', async () => {
  const { outDir } = await build(FIXTURE, false);
  const newest = await read(outDir, 'journeys/himalaya-trek.html');
  const oldest = await read(outDir, 'journeys/older-trip.html');
  assert.ok(!newest.includes('rel="prev"') && !newest.includes('NEWER'));
  assert.ok(newest.includes('<a class="label" rel="next" href="older-trip.html">[ OLDER → ]</a>'));
  assert.ok(newest.includes('<a class="label" href="../index.html#journeys">[ ALL JOURNEYS ]</a>'));
  assert.ok(oldest.includes('<a class="label" rel="prev" href="himalaya-trek.html">[ ← NEWER ]</a>'));
  assert.ok(!oldest.includes('rel="next"') && !oldest.includes('OLDER'));
  assert.ok(oldest.includes('[ ALL JOURNEYS ]'));
});

test('content is escaped', async () => {
  const { outDir } = await build(FIXTURE, false);
  const html = await read(outDir, 'index.html');
  assert.ok(html.includes('&lt;b&gt;Bold &amp; &quot;quoted&quot;&lt;/b&gt;'));
  assert.ok(!html.includes('<b>Bold'));
  assert.ok(
    html.includes(
      '<h3 class="work-title"><a href="https://github.com/test-owner/published">&lt;b&gt;Bold &amp; &quot;quoted&quot;&lt;/b&gt; <span aria-hidden="true">↗</span></a></h3>',
    ),
  );
  assert.ok(html.includes('Second about paragraph with &lt;angle&gt; brackets &amp; an ampersand.'));
});

test('body images are prefixed and lazy', async () => {
  const { outDir } = await build(FIXTURE, false);
  const html = await read(outDir, 'journeys/himalaya-trek.html');
  const tag = imgTags(html).find((t) => t.includes('b.svg'));
  const attrs = attributes(tag);
  assert.equal(attrs.src, '../photos/b.svg');
  assert.equal(attrs.loading, 'lazy', 'an author-set loading attribute is overridden');
  assert.equal(attrs.decoding, 'async');
  assert.equal(attrs.alt, 'A bend in the path');
  assert.equal(tag.match(/loading=/g).length, 1);
  assert.ok(await exists(path.join(outDir, 'photos/b.svg')));
  assert.ok(html.includes('<figcaption>Path · 2026.03 · 28.0000° N, 85.0000° E</figcaption>'), 'rest of the body is untouched');
});

test('filenames with spaces and punctuation are encoded and copied', async () => {
  const { outDir } = await build(FIXTURE, false);
  const html = await read(outDir, 'index.html');
  assert.ok(html.includes('src="photos/Trail%20Head.JPG"'));
  assert.ok(await exists(path.join(outDir, 'photos', 'Trail Head.JPG')));
  assert.ok(html.includes('src="photos/Leh%2C%20Ladakh%20%26%20co%20%231.svg"'));
  assert.ok(await exists(path.join(outDir, 'photos', 'Leh, Ladakh & co #1.svg')));
});

test('a public build leaves out drafts and their files', async () => {
  const { outDir, pages } = await build(FIXTURE, false);
  assert.deepEqual(pages, ['index.html', 'journeys/himalaya-trek.html', 'journeys/older-trip.html']);
  for (const file of pages) {
    const html = await read(outDir, file);
    for (const text of ['[ DRAFT ]', 'Unfinished', 'unfinished', 'Hidden place']) {
      assert.ok(!html.includes(text), `${file} has "${text}"`);
    }
  }
  for (const file of ['photos/hidden.svg', 'photos/draft-frame.svg', 'photos/lead-draft.svg', 'journeys/unfinished-trip.html']) {
    assert.equal(await exists(path.join(outDir, file)), false, file);
  }
  const html = await read(outDir, 'index.html');
  assert.deepEqual(sectionIds(html), ['intro', 'work', 'research', 'about', 'journeys', 'photos', 'contact']);
  assert.deepEqual(panelNumbers(html), ['00', '01', '02', '03', '04', '05', '06']);
  assert.deepEqual(mastheadTexts(html), ['[ WORK ]', '[ RESEARCH ]', '[ ABOUT ]', '[ JOURNEYS ]', '[ PHOTOS ]', '[ CONTACT ]']);
  assert.ok(!html.includes('Other studies'), 'a topic group whose papers are all drafts is left out');
});

test('a drafts build labels every draft item', async () => {
  const { outDir, pages } = await build(FIXTURE, true);
  assert.equal(pages.length, 4);
  const html = await read(outDir, 'index.html');

  assert.ok(metaBefore(html, 'work-title', 'Unfinished work')?.endsWith(` ${BADGE}`), 'draft work item');
  assert.ok(!metaBefore(html, 'work-title', '&lt;b&gt;Bold &amp; &quot;quoted&quot;&lt;/b&gt;').includes('DRAFT'));
  assert.ok(metaBefore(html, 'journey-title', 'An unfinished trip')?.endsWith(` ${BADGE}`), 'draft journey card');
  assert.ok(!metaBefore(html, 'journey-title', 'Over the pass').includes('DRAFT'));
  assert.match(html, /<h3 class="label" id="place-2">\[ HIDDEN PLACE \]<\/h3>\s*<span class="label label-draft">\[ DRAFT \]<\/span>/, 'draft group');
  assert.ok(
    html.includes(`<figcaption class="caption">${BADGE} Valley floor · 2026.03 · <span class="nowrap">28.3000° N, 85.3000° E</span></figcaption>`),
    'draft photo in a published group',
  );
  assert.ok(metaBefore(html, 'paper-title', 'Unfinished Paper')?.endsWith(` ${BADGE}`), 'draft paper');
  assert.equal(
    (html.match(/label-draft/g) ?? []).length,
    6,
    'paper, work item, journey card, group, photo, and the intro frame of the draft group',
  );

  const page = await read(outDir, 'journeys/unfinished-trip.html');
  assert.match(page, /<p class="meta">(?:(?!<\/p>)[\s\S])*label-draft(?:(?!<\/p>)[\s\S])*<\/p>/, 'draft journey page');
  assert.ok(!(await read(outDir, 'journeys/himalaya-trek.html')).includes('[ DRAFT ]'));
  for (const file of ['photos/hidden.svg', 'photos/draft-frame.svg', 'photos/lead-draft.svg']) {
    assert.ok(await exists(path.join(outDir, file)), file);
  }
});

test('the intro contact sheet shows the first photo of up to three groups', async () => {
  const site = selectContent(await loadContent(FIXTURE), { drafts: true });
  const [group] = site.photoGroups;
  site.photoGroups = [0, 1, 2, 3].map((i) => ({ ...group, place: `Place ${i}`, photos: [group.photos[i % 2], group.photos[1]] }));
  const sheet = renderHome(site).match(/<ul class="contact-sheet intro-sheet">([\s\S]*?)<\/ul>/)[1];
  assert.equal((sheet.match(/<li class="frame">/g) ?? []).length, 3);
  assert.ok(sheet.includes('src="photos/a.svg"') && sheet.includes('src="photos/Trail%20Head.JPG"'));
  assert.ok(!sheet.includes('draft-frame'));
});

test('the page head has fonts, stylesheet and search description', async () => {
  const { outDir } = await build(FIXTURE, false);
  const html = await read(outDir, 'index.html');
  assert.ok(html.includes('<title>Test Owner</title>'));
  assert.ok(html.includes('<html lang="en">'));
  assert.ok(html.includes('<meta name="description" content="Test Owner · Engineer at Acme Labs">'));
  assert.ok(
    html.includes(
      '<meta name="claude:search" content="A personal homepage in a field-journal style: research papers, engineering work, travel writing and photographs, laid out as numbered sections down one page. Monospace labels in square brackets, hairline rules and a tick-mark ruler. Also an academic homepage or author page.">',
    ),
  );
  assert.ok(html.includes('<link rel="preconnect" href="https://fonts.googleapis.com">'));
  assert.ok(html.includes('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'));
  assert.ok(
    html.includes(
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400&family=IBM+Plex+Sans:wght@400;500&display=swap">',
    ),
  );
  assert.ok(html.includes('<link rel="stylesheet" href="assets/css/site.css">'));
  assert.ok(html.includes('<script type="module" src="assets/js/site.mjs"></script>'));
  assert.ok(html.includes('<body class="page-home">'));
  assert.ok(html.includes(`<p class="colophon">© ${new Date().getFullYear()} Test Owner</p>`));
  assert.ok(!html.includes('—'), 'no em dashes');
  for (const row of ['NOW', 'MAIL', 'ORCID', 'GITHUB']) {
    assert.ok(html.includes(`<dt class="label">${row}</dt>`), row);
  }
  assert.ok(!html.includes('<dt class="label">LINKEDIN</dt>'), 'contact rows follow the links in the content');
});

test('outDir guard refuses dangerous targets', async () => {
  // Every real build below targets a scratch folder, so a broken guard can only hurt that folder.
  const dir = await tempDir('guard-');
  await fs.writeFile(path.join(dir, 'keep.txt'), 'keep');
  const inner = path.join(dir, 'content');
  await fs.cp(FIXTURE, inner, { recursive: true });

  await assert.rejects(buildSite({ contentDir: dir, outDir: dir }), /Refusing/);
  await assert.rejects(buildSite({ contentDir: inner, outDir: dir }), /Refusing/);
  await assert.rejects(buildSite({ contentDir: inner, outDir: inner }), /Refusing/);

  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await assert.rejects(buildSite({ contentDir: FIXTURE, outDir: '.' }), /Refusing/);
  } finally {
    process.chdir(cwd);
  }

  assert.equal(await fs.readFile(path.join(dir, 'keep.txt'), 'utf8'), 'keep');
  assert.ok(await exists(path.join(inner, 'site.json')));

  // The rule itself, checked on made-up paths so nothing real is at stake.
  const protectedPaths = { cwd: '/home/me/site', content: '/home/me/site/content', assets: '/home/me/site/assets' };
  for (const out of ['/', '/home', '/home/me/site', '/home/me/site/content', '/home/me/site/assets']) {
    assert.match(outDirProblem(out, protectedPaths) ?? '', /Refusing/, out);
  }
  for (const out of ['/home/me/site/dist', '/tmp/site-out']) assert.equal(outDirProblem(out, protectedPaths), null, out);
});

test('a build refuses a non-empty folder that is not a previous build, and leaves it untouched', async () => {
  const outDir = await tempDir('not-a-build-');
  await fs.writeFile(path.join(outDir, 'notes.txt'), 'mine');
  await fs.mkdir(path.join(outDir, 'drafts'));
  await fs.writeFile(path.join(outDir, 'drafts', 'plan.md'), 'also mine');
  const real = await fs.realpath(outDir);
  await assert.rejects(buildSite({ contentDir: FIXTURE, outDir }), (err) => {
    assert.match(err.message, /^Refusing/);
    assert.ok(err.message.includes(real), `names the folder: ${err.message}`);
    assert.match(err.message, /not a previous build output/);
    return true;
  });
  assert.deepEqual((await fs.readdir(outDir, { recursive: true })).sort(), ['drafts', 'drafts/plan.md', 'notes.txt']);
  assert.equal(await fs.readFile(path.join(outDir, 'notes.txt'), 'utf8'), 'mine');
  assert.equal(await fs.readFile(path.join(outDir, 'drafts', 'plan.md'), 'utf8'), 'also mine');

  // A file in place of the folder is not emptied either.
  const file = path.join(outDir, 'notes.txt');
  await assert.rejects(buildSite({ contentDir: FIXTURE, outDir: file }), /Refusing/);
  assert.equal(await fs.readFile(file, 'utf8'), 'mine');
});

test('an empty or missing output folder is built into and marked', async () => {
  const empty = await tempDir('empty-out-');
  await buildSite({ contentDir: FIXTURE, outDir: empty });
  const missing = path.join(await tempDir('missing-out-'), 'not', 'yet');
  await buildSite({ contentDir: FIXTURE, outDir: missing });
  for (const outDir of [empty, missing]) {
    assert.ok(await exists(path.join(outDir, 'index.html')), outDir);
    assert.ok(await exists(path.join(outDir, '.site-build')), `${outDir} has the build marker`);
  }
});

test('a previous build is emptied and rebuilt, but a content error leaves it alone', async () => {
  const outDir = await tempDir('out-');
  await buildSite({ contentDir: FIXTURE, outDir });
  await fs.writeFile(path.join(outDir, 'stale.txt'), 'old');
  await buildSite({ contentDir: FIXTURE, outDir });
  assert.equal(await exists(path.join(outDir, 'stale.txt')), false);
  assert.ok(await exists(path.join(outDir, 'index.html')));
  assert.ok(await exists(path.join(outDir, '.site-build')));

  const empty = await tempDir('empty-');
  await assert.rejects(
    buildSite({ contentDir: empty, outDir }),
    (err) => err.name === 'ContentError' && /site\.json/.test(err.message),
  );
  assert.ok(await exists(path.join(outDir, 'index.html')), 'a failed build keeps the last good output');
});

test('the command line prints a summary line and exits 1 on a content error', async () => {
  const cli = path.join(REPO, 'src/build.mjs');
  const out = await tempDir('cli-');
  const exec = (...args) => run(process.execPath, [cli, ...args], { cwd: REPO });

  // The real content may hold any number of journeys, so only the shape of the line is checked.
  const summary = /^Built \d+ pages? to .+ \(drafts: (on|off)\)\n$/;
  const real = await exec('--out', out);
  assert.match(real.stdout, summary);
  assert.match(real.stdout, /\(drafts: off\)\n$/);
  const realDrafts = await exec('--drafts', '--out', out);
  assert.match(realDrafts.stdout, summary);
  assert.match(realDrafts.stdout, /\(drafts: on\)\n$/);

  // Exact counts, and the singular "page", come from content with a known shape.
  assert.equal((await exec('--content', FIXTURE, '--out', out)).stdout, `Built 3 pages to ${out} (drafts: off)\n`);
  assert.equal((await exec('--content', FIXTURE, '--drafts', '--out', out)).stdout, `Built 4 pages to ${out} (drafts: on)\n`);
  const draftsOnly = await draftsOnlyContent();
  assert.equal((await exec('--content', draftsOnly, '--out', out)).stdout, `Built 1 page to ${out} (drafts: off)\n`);

  const empty = await tempDir('empty-');
  await assert.rejects(
    exec('--content', empty, '--out', out),
    (err) => err.code === 1 && /site\.json: file not found/.test(err.stderr),
  );
  await assert.rejects(exec('--content', empty, '--out', empty), (err) => err.code === 1 && /Refusing/.test(err.stderr));
  const occupied = await tempDir('occupied-');
  await fs.writeFile(path.join(occupied, 'keep.txt'), 'keep');
  await assert.rejects(
    exec('--content', FIXTURE, '--out', occupied),
    (err) => err.code === 1 && /not a previous build output/.test(err.stderr),
  );
  assert.deepEqual(await fs.readdir(occupied), ['keep.txt']);
});

test('research opens with its statement, then selected papers, then every paper by topic', async () => {
  const drafts = await read((await build(FIXTURE, true)).outDir, 'index.html');
  const research = drafts.slice(drafts.indexOf('id="research"'), drafts.indexOf('id="about"'));
  assert.ok(research.includes('<p class="research-intro">Fixture research statement with &lt;angle&gt; brackets.</p>'));
  const subheads = [...research.matchAll(/<h3 class="subhead" id="([\w-]+)">([^<]*)<\/h3>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(subheads, [
    ['research-selected', 'Selected papers'],
    ['research-group-1', 'Documents'],
    ['research-group-2', 'Other studies'],
  ]);
  assert.ok(research.indexOf('research-intro') < research.indexOf('research-selected'));
  assert.ok(research.indexOf('<p class="archive-title label">All papers, by topic</p>') > research.indexOf('research-selected'));

  const groups = Object.fromEntries(
    [...research.matchAll(/<section class="paper-group[^"]*" aria-labelledby="([\w-]+)">([\s\S]*?)<\/section>/g)].map((m) => [m[1], m[2]]),
  );
  const selected = groups['research-selected'];
  assert.equal((selected.match(/<li class="paper">/g) ?? []).length, 1, 'only the featured paper');
  assert.ok(selected.includes('<p class="paper-summary">A one-line summary with &lt;b&gt;markup&lt;/b&gt; &amp; more.</p>'));
  assert.ok(
    selected.includes(
      '<p class="meta"><time class="label" datetime="2026-05-01">01 MAY 2026</time> <span class="label">ARXIV PREPRINT</span> <span class="label">DOCUMENT FORGERY</span></p>',
    ),
    'a selected paper shows its date, status and topic',
  );
  assert.ok(selected.includes('<a class="label" href="https://arxiv.org/abs/2605.00001">ARXIV 2605.00001 <span aria-hidden="true">↗</span></a>'));
  assert.ok(
    selected.includes(
      '<a class="label" href="https://arxiv.org/pdf/2605.00001" aria-label="PDF: Fixture Paper on &lt;Forgery&gt; &amp; &quot;Quotes&quot;">PDF <span aria-hidden="true">↗</span></a>',
    ),
  );
  assert.ok(selected.includes('<a class="label" href="https://arxiv.org/bibtex/2605.00001" aria-label="BibTeX: Fixture Paper on &lt;Forgery&gt; &amp; &quot;Quotes&quot;">BIBTEX <span aria-hidden="true">↗</span></a>'));
  assert.ok(
    selected.includes(
      '<h4 class="paper-title"><a href="https://arxiv.org/abs/2605.00001">Fixture Paper on &lt;Forgery&gt; &amp; &quot;Quotes&quot;</a></h4>',
    ),
    'title links to the paper, escaped',
  );
  assert.ok(selected.includes('<p class="paper-authors">Co Author, <strong>Test Owner</strong>, Third Author</p>'));

  // The full list repeats the featured paper, without its summary or extra links, and
  // shows the topic only in a group of several topics.
  const documents = groups['research-group-1'];
  assert.ok(documents.includes('<p class="meta"><time class="label" datetime="2026-05-01">01 MAY 2026</time> <span class="label">ARXIV PREPRINT</span></p>'));
  assert.ok(!documents.includes('paper-summary') && !documents.includes('arxiv.org/pdf') && !documents.includes('bibtex'));
  const other = groups['research-group-2'];
  assert.ok(
    other.includes(
      '<p class="meta"><time class="label" datetime="2025-12-01">01 DEC 2025</time> <span class="label">UNDER REVIEW</span> <span class="label">LLM STUDIES</span> <span class="label label-draft">[ DRAFT ]</span></p>',
    ),
    'an explicit status shows as written; a non-arXiv link is never called a preprint',
  );
  assert.ok(other.includes('<a class="label" href="https://example.org/paper.pdf">PAPER <span aria-hidden="true">↗</span></a>'));
  assert.ok(!/\[ (?!DRAFT)/.test(Object.values(groups).join('')), 'no brackets inside the paper lists but the draft marker');

  const pub = await read((await build(FIXTURE, false)).outDir, 'index.html');
  assert.ok(!pub.includes('Unfinished Paper') && !pub.includes('UNDER REVIEW'));
  assert.equal((pub.match(/<li class="paper">/g) ?? []).length, 2, 'the featured paper, once selected and once in its group');
});

test('real content: every paper is in the full list once, and none claims more than arXiv shows', async () => {
  for (const drafts of [false, true]) {
    const site = selectContent(await loadContent(REAL), { drafts });
    const html = await read((await build(REAL, drafts)).outDir, 'index.html');
    const research = html.slice(html.indexOf('id="research"'), html.indexOf('id="about"'));
    const archive = research.slice(research.indexOf('research-group-1'));
    for (const paper of site.research) {
      const link = `<h4 class="paper-title"><a href="${paper.url}">`;
      assert.equal(archive.split(link).length - 1, 1, paper.url);
      if (!paper.status) assert.ok(paper.url.startsWith('https://arxiv.org/abs/'), `${paper.url} has no status and is not on arXiv`);
    }
    for (const claim of ['ACCEPTED', 'PUBLISHED', 'UNDER REVIEW']) {
      assert.equal(research.includes(`<span class="label">${claim}</span>`), site.research.some((p) => p.status?.toUpperCase() === claim), claim);
    }
    for (const paper of site.research.filter((p) => p.featured)) assert.ok(research.includes(paper.summary.replace(/’/g, '’')), paper.url);
  }
});

test('nothing on the page counts what a section or a place holds', async () => {
  for (const drafts of [true, false]) {
    const html = await read((await build(FIXTURE, drafts)).outDir, 'index.html');
    const heads = [...html.matchAll(/<header class="panel-head">([\s\S]*?)<\/header>/g)].map((m) => m[1]);
    assert.ok(heads.length >= 5);
    for (const head of heads) assert.doesNotMatch(head, /\[ \d+ [A-Z]+ \]/, head);
    assert.doesNotMatch(html, /\b\d+ (papers?|entries|entry|frames?)\b/i);
    for (const gone of ['paper-number', 'contents-count', 'panel-count', 'photo-count']) assert.ok(!html.includes(gone), gone);
  }
});

test('the intro holds the name, tagline, role and email, and no second list of sections', async () => {
  const html = await read((await build(FIXTURE, true)).outDir, 'index.html');
  const start = html.indexOf('id="intro"');
  const intro = html.slice(start, html.indexOf('<section class="panel', start));
  assert.ok(intro.includes('<h1 class="intro-name" id="intro-title">Test Owner</h1>'));
  assert.ok(intro.includes('<p class="intro-tagline">A fixture person for build tests.</p>'));
  assert.ok(intro.includes('<dt class="label">NOW</dt>') && intro.includes('<dt class="label">MAIL</dt>'));
  assert.ok(!intro.includes('contents') && !intro.includes('[ CONTENTS ]'), 'the masthead already lists the sections');
  assert.ok(!/<a href="#\w+"/.test(intro), 'no section links in the intro');
});

test('the intro lists the profiles, About holds the extra rows, and Contact every way to reach the owner', async () => {
  const html = await read((await build(FIXTURE, true)).outDir, 'index.html');
  const part = (id, next) => html.slice(html.indexOf(`id="${id}"`), next ? html.indexOf(`id="${next}"`) : undefined);
  const rows = (text) => [...text.matchAll(/<dt class="label">([A-Z]+)<\/dt>/g)].map((m) => m[1]);
  const intro = part('intro', 'work');
  assert.ok(intro.includes('<p class="intro-headline">A fixture headline about &lt;detection&gt; &amp; research.</p>'));
  assert.ok(intro.indexOf('intro-headline') < intro.indexOf('intro-tagline'), 'the professional line comes before the personal one');
  assert.deepEqual(rows(intro), ['NOW', 'MAIL', 'PROFILES']);
  assert.ok(intro.includes('<dd><a href="https://orcid.org/0000-0000-0000-0000">ORCID</a> · <a href="https://github.com/test-owner">GitHub</a></dd>'));
  const about = part('about', 'journeys');
  assert.deepEqual(rows(about), ['EDUCATION'], 'facts that share a label share one row');
  assert.ok(
    about.includes('<div><dt class="label">EDUCATION</dt><dd>Fixture University · BS · 2020–2024</dd><dd>Second School · BE · 2016–2020</dd></div>'),
  );
  assert.ok(!about.includes('mailto:'), 'the address is in the intro and Contact, not About');
  const contact = part('contact');
  assert.deepEqual(rows(contact), ['MAIL', 'ORCID', 'GITHUB']);
  assert.ok(contact.includes(`<p class="colophon">© ${new Date().getFullYear()} Test Owner</p>`));
  const work = part('work', 'research');
  assert.ok(work.includes('<h3 class="work-title"><a href="https://github.com/test-owner/unfinished">Unfinished work <span aria-hidden="true">↗</span></a></h3>'));
  assert.ok(work.includes('<p class="meta"><span class="label">2026</span> <span class="label">GO · DOCKER</span></p>'), 'a year shows when given');
  assert.ok(work.includes('<p class="meta"><span class="label">C</span> <span class="label label-draft">[ DRAFT ]</span></p>'), 'and is left out when not');
  assert.ok(!work.includes('work-link') && !work.includes('aria-label="'), 'no second link under the title');
});
