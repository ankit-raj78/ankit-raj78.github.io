# Field-journal personal site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static personal site for Ankit Raj in an "engineer's field journal" style, built from a JSON content file, that doubles as a valid OpenReview homepage.

**Architecture:** `content/site.json` (plus journey bodies and image files) is loaded and validated by `src/content.mjs`, rendered to HTML strings by `src/render/*.mjs`, and written with assets to `dist/` by `src/build.mjs`. The home page is one horizontal track of numbered panels on desktop; `assets/js/scroller.mjs` holds the pure scroll maths and `assets/js/site.mjs` wires it to the DOM. Draft items appear only in a `--drafts` preview build.

**Tech Stack:** Node ≥ 22 ES modules, zero npm dependencies, `node:test`, plain CSS, plain browser JS modules, GitHub Actions + GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-18-field-journal-site-design.md`

## Global Constraints

- `package.json`: `"type": "module"`, `"private": true`, `"engines": { "node": ">=22" }`, and no `dependencies` or `devDependencies` keys.
- Every internal URL in generated HTML is relative (never starts with `/`). Home page root prefix is `""`; journey pages use `"../"`.
- Colour tokens, exactly: `--paper: #f8f8f6; --ink: #141414; --grey: #6b6b68; --rule: #d4d4cf; --accent: #d1291c; --frame: #e7e7e2;`
- Font tokens, exactly: `--mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;` and `--sans: "IBM Plex Sans", "Helvetica Neue", Arial, sans-serif;`
- Font stylesheet, exactly: `https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400&family=IBM+Plex+Sans:wght@400;500&display=swap`
- Bracket labels are `"[ " + TEXT.toUpperCase() + " ]"`, with one space inside each bracket.
- Section ids and order: `intro`, `work`, `journeys`, `photos`, `about`. Masthead labels: `[ WORK ]`, `[ JOURNEYS ]`, `[ PHOTOS ]`, `[ ABOUT ]`. A section with no items in the current build is omitted; rendered sections are numbered `01`, `02`, ... in order.
- Horizontal layout applies inside `@media (min-width: 960px)` only.
- `--accent` is used only for the active/current state: selectors containing `aria-current` or `.ticks-cursor`.
- No `box-shadow` (other than `none`), no `gradient(`, no non-zero `border-radius` anywhere in CSS.
- Every `<img>`: non-empty `alt`, integer `width` and `height`, `loading="lazy"`, `decoding="async"`. Sole exception: a journey's lead photo has `class="lead"`, `loading="eager"`, `fetchpriority="high"`.
- `prefers-reduced-motion: reduce` turns off smooth scrolling and transitions in CSS and JS.
- Items with `"draft": true` never appear in a build without `--drafts`; in a `--drafts` build each carries `[ DRAFT ]`.
- Copy for real content is taken verbatim from Task 1; do not write new claims about the owner. UI copy uses `·` as a separator and no em dashes.

## Review Focus

1. **JavaScript off or the module fails to load:** name, Scam AI and the email are in the static intro HTML, nav links are plain `#id` anchors, and the track still scrolls natively. Pinned by Task 2 test `first screen carries name, affiliation and email` and Task 3 test `track scrolls natively in horizontal mode`.
2. **Trackpad sideways swipe or ctrl+wheel zoom on desktop:** neither is hijacked. Pinned by Task 4 `wheelToHorizontal` tests (sideways intent returns 0) and `shouldHandleWheel` (ctrlKey returns false).
3. **Browser shortcuts such as Cmd+← (back) or Alt+→:** never intercepted by the section keys. Pinned by Task 4 test `shouldHandleKey ignores modifier keys and editable targets`.
4. **Extreme photos and long text:** a 3:1 panorama, a 1:3 portrait and a long place name stay inside the panel with captions wrapping, never clipped. Sample frames 09 and 10 and a long sample place name exist in Task 1 content; Task 3's screenshot check covers them.
5. **Image filenames with spaces or capitals** (`photos/Trail Head.JPG`): output `src` is URL-encoded and the file is copied. Pinned by Task 2 test `filenames with spaces are encoded and copied`.

---

### Task 1: Content model, real content and sample frames

**Files:**
- Create: `package.json`, `src/escape.mjs`, `src/format.mjs`, `src/content.mjs`
- Create: `content/site.json`, `content/journeys/sample-journey-one.html`, `content/journeys/sample-journey-two.html`, `content/samples/frame-01.svg` … `frame-10.svg`, `content/photos/.gitkeep`
- Test: `tests/format.test.mjs`, `tests/content.test.mjs`

**Interfaces:**
- Produces:
  - `escapeHtml(value: unknown): string` — `''` for null/undefined, else `String(value)` with `& < > " '` → `&amp; &lt; &gt; &quot; &#39;`.
  - `label(text: string): string` — `[ TEXT ]` per Global Constraints.
  - `formatDate(iso: "YYYY-MM-DD"): string` → `"14 MAR 2026"` (two-digit day, three-letter English month, uppercase).
  - `formatMonth(iso: "YYYY-MM" | "YYYY-MM-DD"): string` → `"2026.03"`.
  - `readMinutes(html: string): number` — strip tags, count whitespace-separated words, `Math.max(1, Math.ceil(words / 200))`.
  - `sectionNumber(index: number): string` — zero-based index → `"01"`.
  - `class ContentError extends Error` — message starts with the field path, e.g. `photoGroups[0].photos[1].src: file not found (samples/x.svg)`.
  - `loadContent(contentDir: string): Promise<Site>` — reads `site.json`, attaches `journey.body` (raw HTML string from `journeys/<slug>.html`), validates, sorts `journeys` newest first, throws `ContentError` on the first problem.
  - `selectContent(site: Site, { drafts: boolean }): Site` — deep copy; with `drafts: false` removes every item with `draft: true` (work items, journeys, photo groups, photos inside a group) and then any group left with no photos. Never mutates its input.
  - JSDoc types in `src/content.mjs`:
    - `Photo = { src, alt, width, height, date?, coords?, draft? }` — `src` relative to the content dir.
    - `Site = { person: { name, tagline, role, affiliation: { name, url }, email }, links: [{ label, url, text }], about: string[], work: [{ title, year, stack, summary, url, draft? }], journeys: [{ slug, title, date, tags, excerpt, lead: Photo, body, draft? }], photoGroups: [{ place, photos: Photo[], draft? }] }`

Validation rules (each failure names its path): `person.name`, `person.email`, `person.affiliation.name` non-empty; work `year` integer, `url` starts with `https://`; journey `slug` matches `/^[a-z0-9-]+$/` and is unique (duplicate reported on the later index), `date` matches `YYYY-MM-DD`, `tags` an array of strings, body file exists (path `journeys[i].body`); every `<img>` in a body has `alt`, `width`, `height` and an existing `src` (path `journeys[i].body`); every photo (lead and group photos) has non-empty `alt`, positive-integer `width` and `height`, and a `src` file that exists; group photos also need `date` matching `YYYY-MM` and a non-empty `coords` string.

- [ ] **Step 1: Write `package.json`** with the Global Constraints keys and `"scripts": { "test": "node --test \"tests/**/*.test.mjs\"" }`.

- [ ] **Step 2: Write the failing format tests** in `tests/format.test.mjs`:

```js
assert.equal(escapeHtml(`<a href="x">Tom & Jerry's</a>`), '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;');
assert.equal(escapeHtml(null), ''); assert.equal(escapeHtml(2026), '2026');
assert.equal(label('work'), '[ WORK ]'); assert.equal(label('Python · DuckDB'), '[ PYTHON · DUCKDB ]');
assert.equal(formatDate('2026-03-14'), '14 MAR 2026'); assert.equal(formatDate('2025-11-02'), '02 NOV 2025');
assert.equal(formatMonth('2026-03'), '2026.03'); assert.equal(formatMonth('2026-03-14'), '2026.03');
assert.equal(readMinutes('<p>' + 'word '.repeat(200) + '</p>'), 1);
assert.equal(readMinutes('<p>' + 'word '.repeat(201) + '</p>'), 2);
assert.equal(readMinutes(''), 1); assert.equal(readMinutes('<img alt="many words in here">'), 1);
assert.equal(sectionNumber(0), '01'); assert.equal(sectionNumber(9), '10');
```

- [ ] **Step 3: Run `npm test`** — expected: FAIL, modules not found.

- [ ] **Step 4: Implement `src/escape.mjs` and `src/format.mjs`**; run `npm test` — expected: format tests PASS.

- [ ] **Step 5: Write `content/site.json`** with exactly this real content:

```json
{
  "person": {
    "name": "Ankit Raj",
    "tagline": "Software engineer by trade, adventurer and traveler by nature.",
    "role": "Software engineer",
    "affiliation": { "name": "Scam AI", "url": "https://scam.ai" },
    "email": "ankit@scam.ai"
  },
  "links": [
    { "label": "ORCID", "url": "https://orcid.org/0000-0003-1093-8679", "text": "0000-0003-1093-8679" },
    { "label": "LinkedIn", "url": "https://www.linkedin.com/in/ankit-raj-aa190817b/", "text": "ankit-raj-aa190817b" },
    { "label": "GitHub", "url": "https://github.com/ankit-raj78", "text": "ankit-raj78" }
  ],
  "about": [
    "Software engineer by trade, adventurer and traveler by nature. I love art and photography.",
    "I work at Scam AI, which detects deepfakes, forged documents and AI-generated media."
  ],
  "work": [
    { "title": "Health-facility data in plain English", "year": 2026, "stack": "Python · DuckDB · Streamlit",
      "summary": "Ten Indian government health-facility datasets, profiled and merged into one DuckDB database you can query in plain English. The model writes the SQL and DuckDB produces the numbers, so every answer shows the query behind it.",
      "url": "https://github.com/ankit-raj78/nha-healthcare-dashboard" },
    { "title": "SyncSphere", "year": 2025, "stack": "TypeScript",
      "summary": "A platform where musicians find collaborators and make music together: AI matching by style, real-time mixing, stem separation and an in-browser studio.",
      "url": "https://github.com/ankit-raj78/synxSphere" },
    { "title": "Caching HTTP proxy", "year": 2025, "stack": "C++ · Docker",
      "summary": "An HTTP/1.1 proxy with a thread per connection, a thread-safe LRU cache that follows RFC 7234 (Cache-Control, ETag, Last-Modified), and HTTPS tunnelling through CONNECT. Built with a partner.",
      "url": "https://github.com/ankit-raj78/Ride-Sharing-App" },
    { "title": "Thread-safe malloc", "year": 2025, "stack": "C",
      "summary": "A best-fit memory allocator in two versions, one guarded by a mutex and one built on thread-local free lists, with block splitting and coalescing of adjacent free blocks.",
      "url": "https://github.com/ankit-raj78/project2" },
    { "title": "Cache service", "year": 2025, "stack": "Go · Docker",
      "summary": "An HTTP service that recommends a caching strategy on request and provisions caches as background jobs, returning a job ID.",
      "url": "https://github.com/ankit-raj78/cache_jokes" }
  ]
}
```

Then add these draft samples (all `"draft": true`):
- `journeys`: `sample-journey-one` — title `Sample journey: replace this with a real trip`, date `2026-03-14`, tags `["sample", "trek"]`, excerpt `Placeholder text showing where a trip's opening lines go. It never appears on the public site.`, lead `samples/frame-01.svg` (2400×1350, alt `Sample frame 01, a flat slate-blue placeholder`). `sample-journey-two` — title `Another sample journey`, date `2025-11-02`, tags `["sample", "city"]`, same excerpt, lead `samples/frame-02.svg` (2400×1350, alt `Sample frame 02, a flat sand placeholder`).
- `photoGroups`: `Sample place A` with frames 03, 04, 05, 06, 09; `Sample place B, a deliberately long place name to test wrapping` with frames 07, 08, 10. Every group photo: `date` `2026-03`, `coords` `00.0000° N, 00.0000° E`, alt `Sample frame NN, a flat <colour name> placeholder`.

- [ ] **Step 6: Write the sample files.** Each `content/samples/frame-NN.svg` is one `<rect>` of the listed fill filling a `viewBox="0 0 W H"` with matching `width`/`height`, plus centred monospace text `SAMPLE FRAME NN` and `W × H` in `#f8f8f6`:

| NN | W×H | fill | colour name |
|---|---|---|---|
| 01 | 2400×1350 | #8fa3ad | slate-blue |
| 02 | 2400×1350 | #b5a48a | sand |
| 03 | 1200×1600 | #7d8f7a | moss |
| 04 | 1600×1067 | #a9b4bb | fog |
| 05 | 1200×1800 | #6f7f8f | dusk-blue |
| 06 | 1400×1400 | #c2b8a3 | stone |
| 07 | 1200×1600 | #9a8478 | clay |
| 08 | 1600×1067 | #8c9a86 | sage |
| 09 | 3000×1000 | #7f9aa6 | sea-grey (panorama) |
| 10 | 1000×3000 | #a39a8c | dune (tall strip) |

Each sample journey body (`content/journeys/<slug>.html`) is 3–5 `<p>` paragraphs (about 300 words) that tell the owner how to write a journey: where the file lives, that `site.json` holds the title, date, tags and lead photo, how to add a body image with `alt`, `width` and `height`, and that removing `"draft": true` publishes it. Include one `<figure><img src="samples/frame-04.svg" alt="Sample frame 04, a flat fog placeholder" width="1600" height="1067"><figcaption>Sample caption · 2026.03 · 00.0000° N, 00.0000° E</figcaption></figure>`.

- [ ] **Step 7: Write the failing content tests** in `tests/content.test.mjs`. Build invalid fixtures in `fs.mkdtemp` dirs from a minimal valid site object.

```js
test('real content loads', async () => {
  const site = await loadContent('content');
  assert.equal(site.person.name, 'Ankit Raj');
  assert.equal(site.work.length, 5);
  assert.ok(site.work.every(w => w.url.startsWith('https://github.com/ankit-raj78/')));
  assert.deepEqual(site.journeys.map(j => j.date), ['2026-03-14', '2025-11-02']);
});
test('public selection drops every draft', async () => {
  const pub = selectContent(await loadContent('content'), { drafts: false });
  assert.equal(pub.journeys.length, 0); assert.equal(pub.photoGroups.length, 0); assert.equal(pub.work.length, 5);
});
test('drafts selection keeps samples', async () => {
  const all = selectContent(await loadContent('content'), { drafts: true });
  assert.equal(all.journeys.length, 2); assert.equal(all.photoGroups.length, 2);
});
test('draft photo inside a published group is removed, input untouched', () => {
  // group without draft, photos [published, {draft:true}] -> 1 photo; original still has 2
});
test('missing photo file names its path')      // rejects ContentError, message includes 'photoGroups[0].photos[0].src'
test('missing alt names its path')             // message includes 'photoGroups[0].photos[0].alt'
test('bad journey date names its path')        // date '2026-3-4' -> 'journeys[0].date'
test('missing journey body names its path')    // -> 'journeys[0].body'
test('duplicate slug names the later one')     // -> 'journeys[1].slug'
test('body image without alt names the body')  // -> 'journeys[0].body'
```

- [ ] **Step 8: Run `npm test`** — expected: content tests FAIL.

- [ ] **Step 9: Implement `src/content.mjs`**; run `npm test` — expected: all PASS.

- [ ] **Step 10: Commit**

```bash
git add package.json src content tests
git commit -m "Add the content model, real site content and draft sample frames"
```

---

### Task 2: Render and build the site

**Files:**
- Create: `src/render/layout.mjs`, `src/render/sections.mjs`, `src/render/parts.mjs`, `src/render/home.mjs`, `src/render/journey.mjs`, `src/build.mjs`, `scripts/serve.mjs`, `assets/css/site.css` (empty placeholder for Task 3), `assets/js/site.mjs` (empty placeholder for Task 4), `.github/workflows/pages.yml`, `README.md`
- Create fixtures: `tests/fixtures/content/` (its own `site.json`, journey bodies, tiny SVG images including `photos/Trail Head.JPG`)
- Modify: `package.json` (scripts)
- Delete: `index.html` (the old one-page site, superseded by `dist/index.html`)
- Test: `tests/build.test.mjs`, `tests/serve.test.mjs`

**Interfaces:**
- Consumes: Task 1's `loadContent`, `selectContent`, `escapeHtml`, `label`, `formatDate`, `formatMonth`, `readMinutes`, `sectionNumber`.
- Produces:
  - `sectionsFor(site): Array<{ id, label, number }>` — only sections that will render; `intro`, `work`, `about` always render; `label` is the bare word (`"WORK"`), `null` for intro.
  - `renderHome(site): string`, `renderJourney(site, journey): string` — complete documents.
  - `buildSite({ contentDir = 'content', outDir = 'dist', drafts = false }): Promise<{ pages: string[] }>` — empties `outDir` first; rejects without touching anything if `outDir` resolves to `/`, to `process.cwd()`, or to `contentDir` or a parent of it. Copies `assets/` to `outDir/assets/` and every referenced image to `outDir/<src>`. Writes `index.html` and `journeys/<slug>.html`.
  - CLI: `node src/build.mjs [--drafts] [--out dist] [--content content]`; prints `Built <n> page(s) to <out> (drafts: on|off)` with `page` singular when n is 1.
  - `resolveRequestPath(root: string, urlPath: string): string | null` in `scripts/serve.mjs` — decodes, maps `/` and directories to `index.html`, returns `null` for anything outside `root`. CLI `node scripts/serve.mjs <dir> [--port 4173]` serves with correct content types (`.mjs` and `.js` as `text/javascript`, `.svg` as `image/svg+xml`).
  - **DOM contract for Tasks 3 and 4** (class names and attributes are binding; text in natural case unless shown in brackets):

```html
<!-- home: <body class="page-home"> -->
<a class="skip-link" href="#intro">Skip to content</a>
<header class="masthead">
  <a class="masthead-name" href="#intro">Ankit Raj</a>
  <nav class="masthead-nav" aria-label="Sections">
    <a href="#work" data-section="work">[ WORK ]</a> … one per rendered section after intro
  </nav>
</header>
<main id="track" class="track" tabindex="0" aria-label="Sections. Scroll sideways or use the arrow keys.">
  <section class="panel panel-intro" id="intro" aria-labelledby="intro-title">
    <p class="panel-number">01</p>
    <h1 class="intro-name" id="intro-title">Ankit Raj</h1>
    <p class="intro-tagline">…tagline…</p>
    <dl class="facts">
      <div><dt class="label">[ NOW ]</dt><dd>Software engineer, <a href="https://scam.ai">Scam AI</a></dd></div>
      <div><dt class="label">[ MAIL ]</dt><dd><a href="mailto:ankit@scam.ai">ankit@scam.ai</a></dd></div>
    </dl>
    <p class="scroll-hint label" aria-hidden="true">[ SCROLL → ]</p>
    <ul class="contact-sheet intro-sheet">…first photo of each of the first 3 groups, only if any…</ul>
  </section>
  <section class="panel panel-work" id="work" aria-labelledby="work-title">
    <header class="panel-head"><p class="panel-number">02</p><h2 class="label" id="work-title">[ WORK ]</h2></header>
    <ol class="work-list"><li class="work-item">
      <p class="meta"><span class="label">[ 2026 ]</span> <span class="label">[ PYTHON · DUCKDB · STREAMLIT ]</span></p>
      <h3 class="work-title">…</h3><p class="work-summary">…</p>
      <a class="label work-link" href="…" aria-label="Source code for …">[ SOURCE ↗ ]</a>
    </li></ol>
  </section>
  <section class="panel panel-journeys" id="journeys" …>  panel-head as above, then
    <ul class="journey-list"><li class="journey-card"><a class="journey-link" href="journeys/<slug>.html">
      <figure class="frame"><img …></figure>
      <p class="meta"><span class="label">[ 14 MAR 2026 ]</span> <span class="label">[ 2 MIN READ ]</span></p>
      <h3 class="journey-title">…</h3><p class="journey-excerpt">…</p></a>
      <ul class="tags"><li class="label">[ TREK ]</li></ul></li></ul>
  </section>
  <section class="panel panel-photos" id="photos" …>  panel-head, then
    <div class="photo-groups"><section class="photo-group" aria-labelledby="place-<n>">
      <h3 class="label" id="place-<n>">[ SAMPLE PLACE A ]</h3><p class="photo-count label">[ 05 FRAMES ]</p>
      <ul class="contact-sheet"><li class="frame"><figure><img …>
        <figcaption class="caption">Sample place A · 2026.03 · 00.0000° N, 00.0000° E</figcaption></figure></li></ul>
    </section></div>
  </section>
  <section class="panel panel-about" id="about" …>  panel-head, then
    <div class="about-text"><p>…</p></div>
    <dl class="facts contact"> rows [ MAIL ] [ AFFILIATION ] [ ORCID ] [ LINKEDIN ] [ GITHUB ] </dl>
    <p class="colophon">© <current year> Ankit Raj</p>
  </section>
</main>
<nav class="ticks" aria-label="Section progress">
  <ol class="ticks-scale"><li class="ticks-section">
    <a class="ticks-major" href="#intro" data-section="intro">01</a>
    <span class="ticks-minor" aria-hidden="true"></span> ×4
  </li> … one per rendered section</ol>
  <span class="ticks-cursor" aria-hidden="true"></span>
</nav>
<script type="module" src="assets/js/site.mjs"></script>

<!-- journey: <body class="page-journey">, same masthead with hrefs "../index.html#<id>",
     "[ JOURNEYS ]" link carries aria-current="true"; no track, no ticks, no script -->
<main class="article" id="main"><article>
  <header class="article-head">
    <ul class="tags"><li class="label">[ TREK ]</li></ul>
    <h1 class="article-title">…</h1>
    <p class="meta"><time class="label" datetime="2026-03-14">[ 14 MAR 2026 ]</time> <span class="label">[ 2 MIN READ ]</span></p>
  </header>
  <figure class="article-lead"><img class="lead" loading="eager" fetchpriority="high" …></figure>
  <div class="article-body">…body, img src prefixed "../", lazy attributes added…</div>
  <nav class="article-pager" aria-label="More journeys">
    <a class="label" rel="prev" href="<newer>.html">[ ← NEWER ]</a>
    <a class="label" href="../index.html#journeys">[ ALL JOURNEYS ]</a>
    <a class="label" rel="next" href="<older>.html">[ OLDER → ]</a>
  </nav>
</article></main>
<footer class="site-footer"><p>Ankit Raj · <a href="https://scam.ai">Scam AI</a> · <a href="mailto:ankit@scam.ai">ankit@scam.ai</a></p></footer>
```

Every draft item gets `<span class="label label-draft">[ DRAFT ]</span>` in its `.meta` line (photo groups: after the place heading). The home `<head>` carries `<title>Ankit Raj</title>`, a `meta description` naming name, role and affiliation, and `<meta name="claude:search" content="A personal site in a field-journal style: engineering work, travel writing and photographs, laid out as numbered sections that scroll sideways on desktop. Monospace labels in square brackets, hairline rules and a contact-sheet photo grid.">`. Journey titles are `<journey title> · Ankit Raj`. Image `src` values are URL-encoded per path segment (`encodeURI`-style), and the files are copied under their decoded names.

- [ ] **Step 1: Write the failing tests** in `tests/build.test.mjs` (each builds into a fresh `fs.mkdtemp` dir) and `tests/serve.test.mjs`:

```js
test('public build of real content renders intro, work, about as 01-03')
  // ids of <section class="panel …"> in order: ['intro','work','about']; .panel-number texts ['01','02','03'];
  // no '[ DRAFT ]' and no /sample/i in any output HTML; dist/journeys does not exist
test('first screen carries name, affiliation and email')
  // text of the intro <section> (up to the next '<section class="panel') includes 'Ankit Raj', 'Scam AI', 'ankit@scam.ai'
test('drafts build renders five sections in order with bracket labels')
  // ids ['intro','work','journeys','photos','about'], numbers '01'..'05';
  // masthead link texts exactly ['[ WORK ]','[ JOURNEYS ]','[ PHOTOS ]','[ ABOUT ]']; '[ DRAFT ]' present
test('every image is lazy with alt and dimensions, except the lead')   // all HTML files of a drafts build
test('every internal link and asset resolves')
  // for href/src not starting with http:, https:, mailto:, data:, //: strip '#frag', decodeURI, resolve against
  // the file's dir, assert the file exists; a '#id' (alone or after a page) must exist as id="id" in the target page
test('journey page shows tags, title, date and read time')   // fixture journey: '[ HIMALAYA ]', '[ TREK ]',
  // class="article-title", '[ 14 MAR 2026 ]', /\[ \d+ MIN READ \]/, an img.lead whose src starts with '../'
test('content is escaped')   // fixture work title '<b>Bold & "quoted"</b>' -> '&lt;b&gt;Bold &amp; &quot;quoted&quot;&lt;/b&gt;'
test('body images are prefixed and lazy')   // fixture body img src="photos/b.svg" -> src="../photos/b.svg" loading="lazy"; file copied
test('filenames with spaces are encoded and copied')   // fixture 'photos/Trail Head.JPG' -> src="photos/Trail%20Head.JPG"; dist file exists
test('outDir guard refuses dangerous targets')   // buildSite({outDir: '.'}) and ({contentDir: X, outDir: X}) reject; X untouched
test('resolveRequestPath stays inside root')
  // ('/r','/') -> '/r/index.html'; ('/r','/journeys/a.html') -> '/r/journeys/a.html';
  // ('/r','/a%20b.html') -> '/r/a b.html'; ('/r','/../etc/passwd') -> null; ('/r','/%2e%2e/x') -> null
```

- [ ] **Step 2: Run `npm test`** — expected: the new tests FAIL.

- [ ] **Step 3: Implement the render modules, `src/build.mjs` and `scripts/serve.mjs`** to the interfaces above; delete the root `index.html`; add scripts to `package.json`: `"build": "node src/build.mjs"`, `"build:drafts": "node src/build.mjs --drafts"`, `"preview": "node src/build.mjs --drafts && node scripts/serve.mjs dist"`.

- [ ] **Step 4: Run `npm test`** — expected: all PASS. Then `npm run build` prints `Built 1 page to dist (drafts: off)` and `npm run build:drafts` prints `Built 3 pages to dist (drafts: on)`.

- [ ] **Step 5: Write `.github/workflows/pages.yml`** exactly:

```yaml
name: Deploy site
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm test
      - run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 6: Write `README.md`** with these sections, each a few lines with the exact commands and JSON shapes: `Preview locally` (`npm run preview`, then http://localhost:4173), `Add photos` (drop files in `content/photos/`, add an entry with `src`, `alt`, `width`, `height`, `date` as `YYYY-MM`, `coords`; how to read pixel sizes with `sips -g pixelWidth -g pixelHeight <file>` on macOS), `Write a journey`, `Drafts` (what `"draft": true` does; delete the sample entries and `content/samples/` once real ones exist), `Publish` (push to `main`; the workflow builds and deploys; Pages source must be set to GitHub Actions), `Tests` (`npm test`).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "Render the home and journey pages and build them into dist"
```

---

### Task 3: Visual system (CSS)

**Files:**
- Modify: `assets/css/site.css`
- Test: `tests/css.test.mjs`

**Interfaces:**
- Consumes: Task 2's DOM contract (class names and attributes only).
- Produces: the stylesheet. Task 4 relies on: `.ticks-section` being a flex item whose `flex-grow` JS sets; `.ticks-cursor` positioned by JS through the custom properties `--cursor-start` and `--cursor-size` (unitless fractions 0–1 of the scale width); `.track` being the horizontal scroller at ≥ 960px and plain flow below.

Design requirements, beyond the Global Constraints:
- Labels, nav, numbers, captions, headings, titles: `var(--mono)`, weight 300 or 400, `text-transform: uppercase`, `letter-spacing` between `0.08em` and `0.2em`. Running text (`.work-summary`, `.journey-excerpt`, `.about-text`, `.article-body`): `var(--sans)`, max width about 65ch, line-height ≥ 1.6.
- Separation by `1px solid var(--rule)` hairlines and `1px dashed var(--rule)` rules only; no filled cards.
- ≥ 960px: `html, body` height 100% with body `overflow: hidden` on `.page-home` only; `.track` is a full-height flex row with `overflow-x: auto`, `overflow-y: hidden`, `scroll-snap-type: x proximity`, `scroll-behavior: smooth` (auto under reduced motion); each `.panel` is `flex: 0 0 auto`, full height, `scroll-snap-align: start`, its width set by content; the masthead sits fixed at the top and `.ticks` fixed at the bottom; contact-sheet photos are tall (height tied to viewport height, roughly 45–62vh, width from the image's aspect ratio) and staggered with different vertical offsets per position; panoramas cap their width so a panel never exceeds about two viewports.
- < 960px: normal vertical document; `.ticks` and `.scroll-hint` hidden; photos full width in one or two columns, still staggered gently; the masthead wraps without overflowing at 360px.
- Journey page: centred article column; title large (clamp to about 3–4.5rem on desktop); lead photo spans the full viewport width; body images full column width; captions in mono grey.
- Active state: `[aria-current]` links and `.ticks-major[aria-current]` in `var(--accent)`; `.ticks-cursor` is an accent bracket or bar spanning `--cursor-start`…`--cursor-start + --cursor-size` of the scale.
- `:focus-visible` outline `1px solid var(--ink)` with offset; `.skip-link` visible on focus only.
- `@media (prefers-reduced-motion: reduce)`: `scroll-behavior: auto` and no transitions or animations.

- [ ] **Step 1: Write the failing tests** in `tests/css.test.mjs`. Parse the stylesheet with a small helper in the test file that strips comments and returns `{ media, selector, decls }` rules, one level of `@media` nesting.

```js
test(':root defines the exact tokens')            // all six colour tokens and both font tokens, values verbatim
test('no shadows, gradients or rounded corners')  // box-shadow only 'none'; no 'gradient('; border-radius only '0'
test('accent only marks the current state')       // every rule using var(--accent) has a selector containing 'aria-current' or '.ticks-cursor'
test('only the two font tokens are used')         // every font-family outside :root is var(--mono) or var(--sans)
test('labels are uppercase mono with tracking')   // '.label' rule: font-family var(--mono), text-transform uppercase, letter-spacing set
test('track scrolls natively in horizontal mode') // inside '(min-width: 960px)': '.track' has overflow-x: auto
test('reduced motion is respected')               // a '(prefers-reduced-motion: reduce)' block sets scroll-behavior: auto
test('focus is always visible')                   // a ':focus-visible' rule sets outline
```

- [ ] **Step 2: Run `npm test`** — expected: CSS tests FAIL.

- [ ] **Step 3: Write `assets/css/site.css`.** Start with the `:root` token block and a one-line layout comment.

- [ ] **Step 4: Run `npm test`** — expected: all PASS.

- [ ] **Step 5: Look at it.** `npm run build:drafts`, then screenshot `dist/index.html` and `dist/journeys/sample-journey-one.html` with headless Chrome (`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=W,H --virtual-time-budget=4000 --screenshot=<file> file://<abs path>`) at 1440×900, 1366×640 and 390×844. Check: name and email on the first screen, panels side by side at desktop sizes, photos staggered and not clipped at 640px tall, the panorama and tall strip contained, long place name wrapping, nothing overflowing at 390px. Fix and re-shoot at most twice. Keep the final screenshots in the report.

- [ ] **Step 6: Commit**

```bash
git add assets/css/site.css tests/css.test.mjs
git commit -m "Style the site as a field journal: mono labels, hairlines, horizontal panels"
```

---

### Task 4: Horizontal scrolling, keyboard and progress ticks

**Files:**
- Create: `assets/js/scroller.mjs`
- Modify: `assets/js/site.mjs`
- Test: `tests/scroller.test.mjs`

**Interfaces:**
- Consumes: Task 2's DOM contract; Task 3's `--cursor-start` / `--cursor-size` properties and `.ticks-section` flex items.
- Produces (pure, no DOM access, in `assets/js/scroller.mjs`):
  - `nextScrollPosition(key: string, s: { position, viewport, max, starts: number[], shiftKey }): number | null` — `ArrowRight`/`ArrowDown`: `position + Math.round(viewport * 0.4)`; `ArrowLeft`/`ArrowUp`: minus that; `PageDown` or `' '` without shift: first start `> position + 1`, else `max`; `PageUp` or `' '` with shift: last start `< position - 1`, else `0`; `Home`: `0`; `End`: `max`; anything else `null`. Results clamped to `[0, max]`.
  - `activeSectionIndex(position, viewport, starts, max): number` — `starts.length - 1` when `position >= max - 1`; else the last `i` with `starts[i] <= position + viewport / 3`; else `0`.
  - `visibleRange(position, viewport, max): { start, size }` — fractions of `max + viewport`, clamped to `[0, 1]`; `{ start: 0, size: 1 }` when `max <= 0`.
  - `wheelToHorizontal(e: { deltaX, deltaY, deltaMode }, viewport): number` — `0` when `Math.abs(deltaX) >= Math.abs(deltaY)`; else `deltaY` scaled by mode (0: ×1, 1: ×16, 2: ×viewport).
  - `shouldHandleKey(e: { altKey, ctrlKey, metaKey, target }): boolean` — `false` with any of those modifiers, or when `target` is `INPUT`, `TEXTAREA`, `SELECT` or `isContentEditable`.
  - `shouldHandleWheel(e: { ctrlKey }): boolean` — `false` when `ctrlKey` (pinch and ctrl+wheel zoom).

`assets/js/site.mjs` behaviour (home page only; exits quietly when `#track` is absent):
- Mode is horizontal while `matchMedia('(min-width: 960px)')` matches; re-evaluated on change, and on a mode switch the active panel is scrolled into view instantly.
- Horizontal mode: a non-passive `wheel` listener on `#track` scrolls it by `wheelToHorizontal` when `shouldHandleWheel` and the result is non-zero, calling `preventDefault()` only then. A `keydown` listener on `document` uses `shouldHandleKey` and `nextScrollPosition` with `starts` from each panel's `offsetLeft` and `max = scrollWidth - clientWidth`; when the result is not `null` it calls `preventDefault()` and `track.scrollTo({ left, behavior })`.
- `behavior` is `'auto'` whenever `matchMedia('(prefers-reduced-motion: reduce)')` matches, else `'smooth'`; read at each use.
- On scroll (throttled with `requestAnimationFrame`), resize and load: compute the active panel with `activeSectionIndex` (horizontal: track's `scrollLeft`, `clientWidth`, `offsetLeft`s; vertical: `scrollY`, `innerHeight`, `offsetTop`s, `max = documentElement.scrollHeight - innerHeight`) and set `aria-current="true"` on every `[data-section="<id>"]` link, removing it from the rest. In horizontal mode also set each `.ticks-section`'s `style.flexGrow` to its panel's `offsetWidth` and the cursor's `--cursor-start` / `--cursor-size` from `visibleRange`.
- No click interception: nav links stay plain anchors.

- [ ] **Step 1: Write the failing tests** in `tests/scroller.test.mjs`:

```js
const s = { position: 0, viewport: 1000, max: 5000, starts: [0, 1200, 2600, 4000], shiftKey: false };
assert.equal(nextScrollPosition('ArrowRight', s), 400); assert.equal(nextScrollPosition('ArrowDown', s), 400);
assert.equal(nextScrollPosition('ArrowLeft', { ...s, position: 1000 }), 600);
assert.equal(nextScrollPosition('ArrowUp', { ...s, position: 100 }), 0);
assert.equal(nextScrollPosition('PageDown', s), 1200); assert.equal(nextScrollPosition('PageDown', { ...s, position: 1200 }), 2600);
assert.equal(nextScrollPosition('PageDown', { ...s, position: 4100 }), 5000);
assert.equal(nextScrollPosition(' ', s), 1200); assert.equal(nextScrollPosition(' ', { ...s, position: 2600, shiftKey: true }), 1200);
assert.equal(nextScrollPosition('PageUp', { ...s, position: 2600 }), 1200); assert.equal(nextScrollPosition('PageUp', { ...s, position: 2000 }), 1200);
assert.equal(nextScrollPosition('PageUp', s), 0);
assert.equal(nextScrollPosition('Home', { ...s, position: 3000 }), 0); assert.equal(nextScrollPosition('End', s), 5000);
assert.equal(nextScrollPosition('a', s), null); assert.equal(nextScrollPosition('Tab', s), null);
assert.equal(nextScrollPosition('PageDown', { ...s, starts: [0, 6000] }), 5000);

assert.equal(activeSectionIndex(0, 900, [0, 1200, 2600], 4000), 0);
assert.equal(activeSectionIndex(899, 900, [0, 1200, 2600], 4000), 0);
assert.equal(activeSectionIndex(900, 900, [0, 1200, 2600], 4000), 1);
assert.equal(activeSectionIndex(4500, 900, [0, 1200, 4800], 4500), 2);

assert.deepEqual(visibleRange(0, 1000, 3000), { start: 0, size: 0.25 });
assert.deepEqual(visibleRange(3000, 1000, 3000), { start: 0.75, size: 0.25 });
assert.deepEqual(visibleRange(0, 1000, 0), { start: 0, size: 1 });

assert.equal(wheelToHorizontal({ deltaX: 0, deltaY: 100, deltaMode: 0 }, 1000), 100);
assert.equal(wheelToHorizontal({ deltaX: 30, deltaY: 10, deltaMode: 0 }, 1000), 0);
assert.equal(wheelToHorizontal({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 1000), 48);
assert.equal(wheelToHorizontal({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 1000), 1000);

// shouldHandleKey ignores modifier keys and editable targets
const t = { tagName: 'MAIN', isContentEditable: false };
assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: false, target: t }), true);
assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: true, target: t }), false);
assert.equal(shouldHandleKey({ altKey: true, ctrlKey: false, metaKey: false, target: t }), false);
assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'INPUT' } }), false);
assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'DIV', isContentEditable: true } }), false);
assert.equal(shouldHandleWheel({ ctrlKey: true }), false); assert.equal(shouldHandleWheel({ ctrlKey: false }), true);
```

- [ ] **Step 2: Run `npm test`** — expected: FAIL, module not found.

- [ ] **Step 3: Implement `assets/js/scroller.mjs`**; run `npm test` — expected: PASS.

- [ ] **Step 4: Implement `assets/js/site.mjs`** to the behaviour above.

- [ ] **Step 5: Check it in a browser.** `npm run build:drafts`, start `node scripts/serve.mjs dist --port 4173` in the background, and screenshot `http://localhost:4173/#photos` at 1440×900 with headless Chrome: the photos panel is in view and `[ PHOTOS ]` is in the accent colour. Stop the server.

- [ ] **Step 6: Commit**

```bash
git add assets/js tests/scroller.test.mjs
git commit -m "Scroll the home page sideways with wheel and keys, and track progress"
```
