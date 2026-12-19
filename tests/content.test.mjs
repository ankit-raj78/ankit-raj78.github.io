import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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

test('real content loads', async () => {
  const site = await loadContent('content');
  assert.equal(site.person.name, 'Ankit Raj');
  assert.equal(site.work.length, 5);
  assert.ok(site.work.every((w) => w.url.startsWith('https://github.com/ankit-raj78/')));
  assert.deepEqual(site.journeys.map((j) => j.date), ['2026-03-14', '2025-11-02']);
  assert.ok(site.journeys.every((j) => typeof j.body === 'string' && j.body.length > 0));
});

test('public selection drops every draft', async () => {
  const pub = selectContent(await loadContent('content'), { drafts: false });
  assert.equal(pub.journeys.length, 0);
  assert.equal(pub.photoGroups.length, 0);
  assert.equal(pub.work.length, 5);
});

test('drafts selection keeps samples', async () => {
  const all = selectContent(await loadContent('content'), { drafts: true });
  assert.equal(all.journeys.length, 2);
  assert.equal(all.photoGroups.length, 2);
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
