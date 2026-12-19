import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, selectContent, ContentError } from '../src/content.mjs';

const FRAME = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';

const photo = (overrides = {}) => ({
  src: 'samples/x.svg',
  alt: 'A flat placeholder',
  width: 10,
  height: 10,
  date: '2026-03',
  coords: '00.0000° N, 00.0000° E',
  ...overrides,
});

const journey = (overrides = {}) => ({
  slug: 'one',
  title: 'One',
  date: '2026-03-14',
  tags: ['a'],
  excerpt: 'Excerpt.',
  lead: photo({ date: undefined, coords: undefined }),
  ...overrides,
});

const validSite = () => ({
  person: {
    name: 'Test Owner',
    tagline: 'Tagline.',
    role: 'Engineer',
    affiliation: { name: 'Acme', url: 'https://acme.example' },
    email: 'owner@acme.example',
  },
  links: [{ label: 'GitHub', url: 'https://github.com/x', text: 'x' }],
  about: ['About.'],
  facts: [{ label: 'Education', text: 'A school' }],
  research: [
    { title: 'P', authors: ['A Person', 'Test Owner'], date: '2026-01-05', topic: 'Topic', url: 'https://arxiv.org/abs/2601.00001' },
  ],
  work: [{ title: 'W', year: 2026, stack: 'JS', summary: 'S.', url: 'https://github.com/x/w' }],
  journeys: [journey()],
  photoGroups: [{ place: 'Place', photos: [photo()] }],
});

const tempDirs = [];
after(() => Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

/** Write a site object plus its files into a fresh temp dir and return the dir. */
async function fixture(site, { bodies = { one: '<p>Body.</p>' }, files = ['samples/x.svg'] } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'content-'));
  tempDirs.push(dir);
  await fs.mkdir(path.join(dir, 'journeys'), { recursive: true });
  await fs.writeFile(path.join(dir, 'site.json'), JSON.stringify(site));
  for (const [slug, html] of Object.entries(bodies)) {
    await fs.writeFile(path.join(dir, 'journeys', `${slug}.html`), html);
  }
  for (const file of files) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), FRAME);
  }
  return dir;
}

const rejectsAt = (promise, fieldPath) =>
  assert.rejects(promise, (err) => {
    assert.ok(err instanceof ContentError, `expected ContentError, got ${err}`);
    assert.ok(err.message.includes(fieldPath), `expected "${fieldPath}" in "${err.message}"`);
    return true;
  });

// Tests that read the real content/ folder assert only what stays true as the owner publishes
// journeys and photos, deletes the draft samples, or adds and removes work items. Exact counts
// and the sort order are checked on content built in the tests below.
const REAL = fileURLToPath(new URL('../content/', import.meta.url));

const isDraft = (item) => item.draft === true;
const allPhotos = (site) => site.photoGroups.flatMap((group) => group.photos);

test('real content loads', async () => {
  const site = await loadContent(REAL);
  assert.equal(site.person.name, 'Ankit Raj');
  assert.ok(site.work.every((w) => w.url.startsWith('https://')));
  const dates = site.journeys.map((j) => j.date);
  assert.deepEqual(dates, [...dates].sort().reverse(), 'newest first');
  assert.ok(site.journeys.every((j) => typeof j.body === 'string' && j.body.length > 0));
});

test('public selection of real content has no draft item at any level', async () => {
  const pub = selectContent(await loadContent(REAL), { drafts: false });
  for (const item of [...pub.work, ...pub.journeys, ...pub.photoGroups, ...allPhotos(pub)]) {
    assert.ok(!isDraft(item), `draft left in: ${JSON.stringify(item).slice(0, 80)}`);
  }
  assert.ok(pub.photoGroups.every((group) => group.photos.length > 0), 'no empty group is left');
});

test('drafts selection of real content keeps everything', async () => {
  const site = await loadContent(REAL);
  const pub = selectContent(site, { drafts: false });
  const all = selectContent(site, { drafts: true });
  assert.equal(all.work.length, site.work.length);
  assert.equal(all.journeys.length, site.journeys.length);
  assert.equal(all.photoGroups.length, site.photoGroups.length);
  assert.equal(allPhotos(all).length, allPhotos(site).length);
  assert.ok(all.work.length >= pub.work.length);
  assert.ok(all.journeys.length >= pub.journeys.length);
  assert.ok(all.photoGroups.length >= pub.photoGroups.length);
  assert.ok(allPhotos(all).length >= allPhotos(pub).length);
});

test('draft photo inside a published group is removed, input untouched', () => {
  const site = validSite();
  site.photoGroups = [{ place: 'Place', photos: [photo(), photo({ src: 'samples/y.svg', draft: true })] }];
  const pub = selectContent(site, { drafts: false });
  assert.equal(pub.photoGroups.length, 1);
  assert.equal(pub.photoGroups[0].photos.length, 1);
  assert.equal(site.photoGroups[0].photos.length, 2);
});

test('a group left with no photos is dropped, and work and journey drafts go too', () => {
  const site = validSite();
  site.work.push({ ...site.work[0], title: 'Draft work', draft: true });
  site.journeys.push(journey({ slug: 'two', draft: true }));
  site.photoGroups.push({ place: 'Only drafts', photos: [photo({ draft: true })] });
  const pub = selectContent(site, { drafts: false });
  assert.equal(pub.work.length, 1);
  assert.equal(pub.journeys.length, 1);
  assert.equal(pub.photoGroups.length, 1);
  assert.equal(site.work.length, 2);
  assert.equal(site.photoGroups.length, 2);
});

test('a valid fixture loads', async () => {
  const site = await loadContent(await fixture(validSite()));
  assert.equal(site.journeys[0].body, '<p>Body.</p>');
});

test('journeys load newest first even when site.json lists them oldest first', async () => {
  const site = validSite();
  site.journeys = [
    journey({ slug: 'a', date: '2024-06-01' }),
    journey({ slug: 'b', date: '2025-11-02' }),
    journey({ slug: 'c', date: '2026-03-14' }),
  ];
  const bodies = { a: '<p>A</p>', b: '<p>B</p>', c: '<p>C</p>' };
  const loaded = await loadContent(await fixture(site, { bodies }));
  assert.deepEqual(loaded.journeys.map((j) => j.date), ['2026-03-14', '2025-11-02', '2024-06-01']);
  assert.deepEqual(loaded.journeys.map((j) => j.slug), ['c', 'b', 'a']);
  assert.equal(loaded.journeys[0].body, '<p>C</p>');
});

test('selection counts, on content loaded from disk', async () => {
  const site = validSite();
  site.work = [{ ...site.work[0] }, { ...site.work[0], title: 'Draft work', draft: true }];
  site.journeys = [journey({ slug: 'a', draft: true }), journey({ slug: 'b', date: '2025-11-02', draft: true })];
  site.photoGroups = [
    { place: 'A', draft: true, photos: [photo(), photo()] },
    { place: 'B', draft: true, photos: [photo()] },
  ];
  const loaded = await loadContent(await fixture(site, { bodies: { a: '<p>A</p>', b: '<p>B</p>' } }));

  const pub = selectContent(loaded, { drafts: false });
  assert.deepEqual([pub.work.length, pub.journeys.length, pub.photoGroups.length], [1, 0, 0]);
  const all = selectContent(loaded, { drafts: true });
  assert.deepEqual([all.work.length, all.journeys.length, all.photoGroups.length], [2, 2, 2]);
  assert.equal(all.photoGroups.flatMap((group) => group.photos).length, 3);
});

test('missing photo file names its path', async () => {
  const site = validSite();
  site.journeys = [];
  await rejectsAt(loadContent(await fixture(site, { bodies: {}, files: [] })), 'photoGroups[0].photos[0].src');
});

test('missing lead photo file names its path', async () => {
  await rejectsAt(loadContent(await fixture(validSite(), { files: [] })), 'journeys[0].lead.src');
});

test('missing alt names its path', async () => {
  const site = validSite();
  site.photoGroups[0].photos[0].alt = '';
  await rejectsAt(loadContent(await fixture(site)), 'photoGroups[0].photos[0].alt');
});

test('bad journey date names its path', async () => {
  const site = validSite();
  site.journeys[0].date = '2026-3-4';
  await rejectsAt(loadContent(await fixture(site)), 'journeys[0].date');
});

test('missing journey body names its path', async () => {
  await rejectsAt(loadContent(await fixture(validSite(), { bodies: {} })), 'journeys[0].body');
});

test('duplicate slug names the later one', async () => {
  const site = validSite();
  site.journeys = [journey(), journey({ title: 'Two' })];
  await rejectsAt(loadContent(await fixture(site)), 'journeys[1].slug');
});

test('body image without alt names the body', async () => {
  const body = '<p>Hi</p><img src="samples/x.svg" width="10" height="10">';
  await rejectsAt(loadContent(await fixture(validSite(), { bodies: { one: body } })), 'journeys[0].body');
});

test('body image pointing at a missing file names the body', async () => {
  const body = '<img src="samples/nope.svg" alt="x" width="10" height="10">';
  await rejectsAt(loadContent(await fixture(validSite(), { bodies: { one: body } })), 'journeys[0].body');
});

test('body image with ">" inside its alt is still read as one tag', async () => {
  const good = '<img src="samples/x.svg" alt="a > b" width="10" height="10">';
  const site = await loadContent(await fixture(validSite(), { bodies: { one: good } }));
  assert.equal(site.journeys[0].body, good);
  const bad = '<img alt="a > b" src="samples/x.svg" width="10">';
  await rejectsAt(loadContent(await fixture(validSite(), { bodies: { one: bad } })), 'journeys[0].body');
});

test('person, work and slug rules name their paths', async () => {
  const cases = [
    [(s) => { s.person.name = ''; }, 'person.name'],
    [(s) => { s.person.email = ' '; }, 'person.email'],
    [(s) => { s.person.affiliation.name = ''; }, 'person.affiliation.name'],
    [(s) => { s.work[0].year = '2026'; }, 'work[0].year'],
    [(s) => { s.work[0].url = 'http://x.example'; }, 'work[0].url'],
    [(s) => { s.journeys[0].slug = 'Bad Slug'; }, 'journeys[0].slug'],
    [(s) => { s.journeys[0].tags = ['ok', 3]; }, 'journeys[0].tags'],
    [(s) => { s.photoGroups[0].photos[0].width = 0; }, 'photoGroups[0].photos[0].width'],
    [(s) => { s.photoGroups[0].photos[0].height = 1.5; }, 'photoGroups[0].photos[0].height'],
    [(s) => { s.photoGroups[0].photos[0].date = '2026-03-14'; }, 'photoGroups[0].photos[0].date'],
    [(s) => { s.photoGroups[0].photos[0].coords = ''; }, 'photoGroups[0].photos[0].coords'],
  ];
  for (const [mutate, fieldPath] of cases) {
    const site = validSite();
    mutate(site);
    await rejectsAt(loadContent(await fixture(site)), fieldPath);
  }
});

test('text the pages show must be non-empty strings, and link addresses https', async () => {
  const cases = [
    [(s) => { s.person.role = ''; }, 'person.role'],
    [(s) => { delete s.person.role; }, 'person.role'],
    [(s) => { s.person.tagline = '  '; }, 'person.tagline'],
    [(s) => { delete s.person.tagline; }, 'person.tagline'],
    [(s) => { s.links = {}; }, 'links'],
    [(s) => { s.links[0].label = ''; }, 'links[0].label'],
    [(s) => { s.links.push({ label: 'Site', url: 'https://x.example' }); }, 'links[1].text'],
    [(s) => { s.links[0].url = 'http://github.com/x'; }, 'links[0].url'],
    [(s) => { s.links[0].url = 'github.com/x'; }, 'links[0].url'],
    [(s) => { s.links[0].text = ' '; }, 'links[0].text'],
    [(s) => { s.work[0].title = ''; }, 'work[0].title'],
    [(s) => { delete s.work[0].stack; }, 'work[0].stack'],
    [(s) => { s.work[0].summary = 7; }, 'work[0].summary'],
    [(s) => { s.journeys[0].title = ''; }, 'journeys[0].title'],
    [(s) => { delete s.journeys[0].excerpt; }, 'journeys[0].excerpt'],
    [(s) => { s.photoGroups[0].place = ' '; }, 'photoGroups[0].place'],
  ];
  for (const [mutate, fieldPath] of cases) {
    const site = validSite();
    mutate(site);
    await assert.rejects(loadContent(await fixture(site)), (err) => {
      assert.ok(err instanceof ContentError, `expected ContentError, got ${err}`);
      assert.equal(err.path, fieldPath);
      return true;
    });
  }
});

test('a lead photo may carry a date and coordinates, checked when present', async () => {
  for (const date of ['2026-03', '2026-03-14']) {
    const site = validSite();
    site.journeys[0].lead = photo({ date, coords: '28.0000° N, 85.0000° E' });
    const loaded = await loadContent(await fixture(site));
    assert.equal(loaded.journeys[0].lead.date, date);
  }
  const cases = [
    [(lead) => { lead.date = '2026-3'; }, 'journeys[0].lead.date'],
    [(lead) => { lead.date = '2026-13'; }, 'journeys[0].lead.date'],
    [(lead) => { lead.date = '2026-02-30'; }, 'journeys[0].lead.date'],
    [(lead) => { lead.date = 202603; }, 'journeys[0].lead.date'],
    [(lead) => { lead.coords = ''; }, 'journeys[0].lead.coords'],
    [(lead) => { lead.coords = 28; }, 'journeys[0].lead.coords'],
  ];
  for (const [mutate, fieldPath] of cases) {
    const site = validSite();
    mutate(site.journeys[0].lead);
    await assert.rejects(loadContent(await fixture(site)), (err) => {
      assert.ok(err instanceof ContentError, `expected ContentError, got ${err}`);
      assert.equal(err.path, fieldPath);
      return true;
    });
  }
});

test('a lead photo cannot be a draft on its own', async () => {
  for (const draft of [true, false]) {
    const site = validSite();
    site.journeys[0].lead.draft = draft;
    await assert.rejects(loadContent(await fixture(site)), (err) => {
      assert.ok(err instanceof ContentError, `expected ContentError, got ${err}`);
      assert.equal(err.path, 'journeys[0].lead.draft');
      assert.match(err.message, /mark the journey itself as a draft/);
      return true;
    });
  }
});

test('draft must be a boolean wherever it appears', async () => {
  const cases = [
    [(s) => { s.work[0].draft = 'yes'; }, 'work[0].draft'],
    [(s) => { s.journeys[0].draft = 1; }, 'journeys[0].draft'],
    [(s) => { s.journeys[0].lead.draft = 'true'; }, 'journeys[0].lead.draft'],
    [(s) => { s.photoGroups[0].draft = 'false'; }, 'photoGroups[0].draft'],
    [(s) => { s.photoGroups[0].photos[0].draft = null; }, 'photoGroups[0].photos[0].draft'],
  ];
  for (const [mutate, fieldPath] of cases) {
    const site = validSite();
    mutate(site);
    await rejectsAt(loadContent(await fixture(site)), fieldPath);
  }
});

test('draft: true and draft: false are both accepted', async () => {
  const site = validSite();
  site.work[0].draft = true;
  site.journeys[0].draft = false;
  site.photoGroups[0].draft = true;
  site.photoGroups[0].photos[0].draft = false;
  const loaded = await loadContent(await fixture(site));
  assert.equal(loaded.work[0].draft, true);
});

test('photo and lead src must be plain relative paths', async () => {
  const bad = ['/etc/passwd', 'https://example.com/a.svg', 'file:///etc/passwd', '../x.svg', 'samples/../x.svg', 'C:\\x.svg'];
  for (const src of bad) {
    const inGroup = validSite();
    inGroup.photoGroups[0].photos[0].src = src;
    await assert.rejects(loadContent(await fixture(inGroup)), (err) => {
      assert.ok(err instanceof ContentError);
      assert.equal(err.path, 'photoGroups[0].photos[0].src', src);
      assert.match(err.message, /relative path/, src);
      return true;
    });
    const lead = validSite();
    lead.journeys[0].lead.src = src;
    await rejectsAt(loadContent(await fixture(lead)), 'journeys[0].lead.src');
  }
});

test('body image src must be a plain relative path', async () => {
  const bad = ['/samples/x.svg', 'https://example.com/a.svg', '../x.svg', 'samples/../samples/x.svg'];
  for (const src of bad) {
    const body = `<img src="${src}" alt="x" width="10" height="10">`;
    await assert.rejects(loadContent(await fixture(validSite(), { bodies: { one: body } })), (err) => {
      assert.ok(err instanceof ContentError);
      assert.equal(err.path, 'journeys[0].body', src);
      assert.match(err.message, /relative path/, src);
      return true;
    });
  }
});

test('papers, research groups and extra About rows name their paths', async () => {
  const cases = [
    [(s) => { s.research = {}; }, 'research'],
    [(s) => { s.research[0].title = ''; }, 'research[0].title'],
    [(s) => { s.research[0].authors = []; }, 'research[0].authors'],
    [(s) => { s.research[0].authors = ['Test Owner', 3]; }, 'research[0].authors'],
    [(s) => { s.research[0].authors = ['Someone Else']; }, 'research[0].authors'],
    [(s) => { s.research[0].authors = ['test owner']; }, 'research[0].authors'],
    [(s) => { s.research[0].date = '2026-02-30'; }, 'research[0].date'],
    [(s) => { s.research[0].date = '2026-01'; }, 'research[0].date'],
    [(s) => { s.research[0].topic = ' '; }, 'research[0].topic'],
    [(s) => { s.research[0].url = 'http://arxiv.org/abs/2601.00001'; }, 'research[0].url'],
    [(s) => { s.research[0].draft = 'yes'; }, 'research[0].draft'],
    [(s) => { s.facts = {}; }, 'facts'],
    [(s) => { s.facts[0].label = ''; }, 'facts[0].label'],
    [(s) => { delete s.facts[0].text; }, 'facts[0].text'],
    [(s) => { s.person.headline = ' '; }, 'person.headline'],
    [(s) => { s.research[0].status = 'Peer reviewed'; }, 'research[0].status'],
    [(s) => { s.research[0].status = 'accepted'; }, 'research[0].status'],
    [(s) => { s.research[0].featured = 'yes'; }, 'research[0].featured'],
    [(s) => { s.research[0].featured = true; }, 'research[0].summary'],
    [(s) => { s.research[0].summary = ''; }, 'research[0].summary'],
    [(s) => { s.researchIntro = ''; }, 'researchIntro'],
    [(s) => { s.researchGroups = {}; }, 'researchGroups'],
    [(s) => { s.researchGroups = [{ label: '', topics: ['X'] }]; }, 'researchGroups[0].label'],
    [(s) => { s.researchGroups = [{ label: 'A', topics: [] }]; }, 'researchGroups[0].topics'],
    [(s) => { s.researchGroups = [{ label: 'A', topics: [s.research[0].topic] }, { label: 'B', topics: [s.research[0].topic] }]; }, 'researchGroups[1].topics'],
    [(s) => { s.researchGroups = [{ label: 'A', topics: ['Something else'] }]; }, 'research[0].topic'],
  ];
  for (const [mutate, fieldPath] of cases) {
    const site = validSite();
    mutate(site);
    await rejectsAt(loadContent(await fixture(site)), fieldPath);
  }
});

test('papers load newest first, a site without papers gets an empty list, draft papers stay out of public', async () => {
  const site = validSite();
  const paper = site.research[0];
  site.research = [
    { ...paper, title: 'Older', date: '2025-03-01' },
    { ...paper, title: 'Newer draft', date: '2026-06-01', draft: true },
    { ...paper, title: 'Middle', date: '2025-11-20' },
  ];
  const loaded = await loadContent(await fixture(site));
  assert.deepEqual(loaded.research.map((p) => p.title), ['Newer draft', 'Middle', 'Older']);
  assert.deepEqual(selectContent(loaded, { drafts: false }).research.map((p) => p.title), ['Middle', 'Older']);
  assert.equal(selectContent(loaded, { drafts: true }).research.length, 3);
  assert.equal(loaded.research.length, 3, 'selectContent leaves its input alone');

  const without = validSite();
  delete without.research;
  delete without.facts;
  assert.deepEqual((await loadContent(await fixture(without))).research, []);
});

test('real content: every paper lists the owner', async () => {
  const site = await loadContent(REAL);
  for (const paper of site.research) assert.ok(paper.authors.includes(site.person.name), paper.title);
});
