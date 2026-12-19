import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const CSS_FILE = new URL('../assets/css/site.css', import.meta.url);
const SCRIPT_FILE = new URL('../assets/js/site.mjs', import.meta.url);

// The page scrolls down at every size; from this width the labels hang in their own
// column, the masthead stays in view and the tick scale shows.
const WIDE = '(min-width: 960px)';

/** Index of the `}` that closes the block whose `{` is at `open`. */
function closingBrace(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error(`unclosed block at ${open}`);
}

/** Split on `separator` where it is outside parentheses and quotes. */
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** `prop: value; ...` as `{ prop, value, important }` in source order. */
function parseDecls(block) {
  return splitTopLevel(block, ';').map((decl) => {
    const colon = decl.indexOf(':');
    assert.ok(colon > 0, `not a declaration: ${decl}`);
    const raw = decl.slice(colon + 1).trim();
    const important = /!\s*important$/i.test(raw);
    return {
      prop: decl.slice(0, colon).trim().toLowerCase(),
      value: raw.replace(/!\s*important$/i, '').trim(),
      important,
    };
  });
}

/**
 * The style rules of a stylesheet as `{ media, selector, decls }`, comments stripped.
 * `media` is the condition after `@media` ("" outside any block), or the whole `@container`
 * prelude; one level of nesting. Any other at-rule, or a block inside a block, throws so the
 * tests never read past it.
 */
function parseCss(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  function walk(text, media) {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open === -1) {
        assert.equal(text.slice(i).trim(), '', `stray text: ${text.slice(i).trim()}`);
        return;
      }
      const prelude = text.slice(i, open).trim();
      const close = closingBrace(text, open);
      const inner = text.slice(open + 1, close);
      if (prelude.startsWith('@media')) {
        assert.equal(media, '', `nested @media: ${prelude}`);
        walk(inner, prelude.slice('@media'.length).trim());
      } else if (prelude.startsWith('@container')) {
        // Kept whole ("@container tick (max-width: 7.5rem)") so it never reads as a media query.
        assert.equal(media, '', `nested @container: ${prelude}`);
        walk(inner, prelude.replace(/\s+/g, ' '));
      } else {
        assert.ok(!prelude.startsWith('@'), `unsupported at-rule: ${prelude}`);
        rules.push({ media, selector: prelude.replace(/\s+/g, ' '), decls: parseDecls(inner) });
      }
      i = close + 1;
    }
  }
  walk(css, '');
  return rules;
}

const source = fs.readFileSync(CSS_FILE, 'utf8');
const rules = parseCss(source);

const selectors = (rule) => splitTopLevel(rule.selector, ',');
const value = (rule, prop) => rule.decls.findLast((decl) => decl.prop === prop)?.value;
const allDecls = () => rules.flatMap((rule) => rule.decls.map((decl) => ({ ...decl, rule })));
/** The top-level rules whose selector list includes `selector`. */
const topLevel = (selector) => rules.filter((rule) => rule.media === '' && selectors(rule).includes(selector));
/** The last value of `prop` across the top-level rules for `selector`. */
const topValue = (selector, prop) => topLevel(selector).map((rule) => value(rule, prop)).filter(Boolean).at(-1);

test('the parser reads rules, declarations and one level of @media', () => {
  const parsed = parseCss(`
    /* a comment { with braces } */
    :root { --a: "x; y", z; --b: url(a;b) }
    @media (min-width: 960px) { .a, .b { color: red !important; } }
    .c { margin: 0 }
  `);
  assert.deepEqual(
    parsed.map((rule) => [rule.media, rule.selector]),
    [
      ['', ':root'],
      ['(min-width: 960px)', '.a, .b'],
      ['', '.c'],
    ],
  );
  assert.deepEqual(parsed[0].decls.map((decl) => decl.value), ['"x; y", z', 'url(a;b)']);
  assert.deepEqual(parsed[1].decls[0], { prop: 'color', value: 'red', important: true });
  assert.throws(() => parseCss('@media a { @media b { .x { color: red } } }'));
  assert.throws(() => parseCss('@supports (display: grid) { .x { color: red } }'));
  assert.deepEqual(
    parseCss('@container tick (max-width: 7.5rem) { .x { display: none } }').map((rule) => [rule.media, rule.selector]),
    [['@container tick (max-width: 7.5rem)', '.x']],
  );
});

test(':root defines the exact tokens', () => {
  const root = rules.find((rule) => rule.media === '' && rule.selector === ':root');
  assert.ok(root, 'a top-level :root rule');
  const tokens = {
    '--paper': '#f8f8f6',
    '--ink': '#141414',
    '--grey': '#6b6b68',
    '--rule': '#d4d4cf',
    '--accent': '#d1291c',
    '--frame': '#e7e7e2',
    '--mono': '"IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
    '--sans': '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
  };
  for (const [name, expected] of Object.entries(tokens)) {
    assert.equal(value(root, name), expected, name);
  }
});

test('no shadows, gradients or rounded corners', () => {
  assert.ok(!/gradient\(/i.test(source.replace(/\/\*[\s\S]*?\*\//g, '')), 'no gradient(');
  for (const { prop, value: v, rule } of allDecls()) {
    if (prop === 'box-shadow') assert.equal(v, 'none', `box-shadow in ${rule.selector}`);
    if (prop.includes('radius')) assert.equal(v, '0', `${prop} in ${rule.selector}`);
  }
});

test('accent only marks the current state', () => {
  const accented = rules.filter((rule) => rule.selector !== ':root' && rule.decls.some((decl) => decl.value.includes('var(--accent)')));
  assert.ok(accented.length > 0, 'the accent is used somewhere');
  for (const rule of accented) {
    for (const selector of selectors(rule)) {
      assert.ok(
        selector.includes('aria-current') || selector.includes('.ticks-cursor'),
        `accent on "${selector}"`,
      );
    }
  }
});

test('only the two font tokens are used', () => {
  const families = allDecls().filter((decl) => decl.prop === 'font-family');
  assert.ok(families.length > 0);
  for (const { value: v, rule } of families) {
    assert.ok(v === 'var(--mono)' || v === 'var(--sans)', `font-family ${v} in ${rule.selector}`);
  }
  assert.ok(!allDecls().some((decl) => decl.prop === 'font'), 'no font shorthand');
});

test('labels are uppercase mono with tracking', () => {
  const label = rules.find((rule) => rule.media === '' && selectors(rule).includes('.label'));
  assert.ok(label, 'a top-level rule for .label');
  assert.equal(value(label, 'font-family'), 'var(--mono)');
  assert.equal(value(label, 'text-transform'), 'uppercase');
  const tracking = value(label, 'letter-spacing');
  assert.match(tracking ?? '', /^\d*\.?\d+em$/);
  const em = Number.parseFloat(tracking);
  assert.ok(em >= 0.08 && em <= 0.2, `letter-spacing ${tracking}`);
});

test('the page scrolls down at every size: nothing scrolls sideways or traps the page', () => {
  for (const { prop, value: v, rule } of allDecls()) {
    const where = `${prop}: ${v} in "${rule.selector}"`;
    if (prop.startsWith('overflow') && prop !== 'overflow-wrap') assert.fail(where);
    if (prop.startsWith('scroll-snap')) assert.fail(where);
    if (prop === 'scrollbar-width') assert.fail(where);
    // No full-height box for the page to scroll inside.
    if (prop === 'height' && /(^|,\s*)(html|body|\.page-home|\.track|\.panel)(,|$)/.test(rule.selector)) assert.fail(where);
  }
  assert.ok(!rules.some((rule) => rule.selector.includes('::-webkit-scrollbar')), 'the scrollbar is left alone');
  assert.ok(!rules.some((rule) => selectors(rule).includes('.track')), 'the track needs no styles of its own');
});

test('the wide layout starts at 960px, in one media query, and the script measures no window', () => {
  const media = [...new Set(rules.map((rule) => rule.media))];
  assert.ok(media.includes(WIDE), WIDE);
  for (const condition of media) {
    if (condition.includes('960px')) assert.equal(condition, WIDE);
    assert.ok(!condition.includes('height'), `no layout depends on the window's height: ${condition}`);
  }
  // The two-column contact sheet fills the gap below the wide layout.
  const sheetColumns = rules.filter((rule) => selectors(rule).includes('.contact-sheet') && value(rule, 'grid-template-columns'));
  assert.deepEqual(
    sheetColumns.map((rule) => rule.media),
    ['(min-width: 600px) and (max-width: 959.98px)', WIDE],
  );
  // The masthead stays in view and the scale shows only in the wide layout.
  const wide = (selector) => rules.filter((rule) => rule.media === WIDE && selectors(rule).includes(selector));
  assert.equal(wide('.page-home .masthead').map((rule) => value(rule, 'position')).at(-1), 'sticky');
  assert.equal(topValue('.ticks', 'display'), 'none');
  assert.equal(wide('.ticks').map((rule) => value(rule, 'display')).at(-1), 'block');
  assert.equal(wide('.ticks').map((rule) => value(rule, 'position')).at(-1), 'fixed');
  assert.match(wide('.panel').map((rule) => value(rule, 'scroll-margin-top')).at(-1) ?? '', /^[1-9]/, 'section links land clear of the masthead');
  const script = fs.readFileSync(SCRIPT_FILE, 'utf8');
  assert.ok(!script.includes('matchMedia'), 'site.mjs has no layout query of its own');
  for (const taken of ['wheel', 'keydown', 'preventDefault', 'scrollTo', 'scrollBy']) {
    assert.ok(!script.includes(taken), `site.mjs leaves scrolling to the browser (${taken})`);
  }
});

test('labels hang in one column across the wide layout', () => {
  const wide = (selector) => rules.filter((rule) => rule.media === WIDE && selectors(rule).includes(selector));
  for (const selector of ['.facts', '.paper', '.work-item']) {
    assert.equal(
      wide(selector).map((rule) => value(rule, 'grid-template-columns')).filter(Boolean).at(-1),
      'var(--label-col) minmax(0, 1fr)',
      selector,
    );
  }
  assert.equal(wide('.about-text').map((rule) => value(rule, 'margin-left')).at(-1), 'calc(var(--label-col) + var(--col-gap))');
});

test('journey body styles headings, lists, quotes and rules', () => {
  for (const heading of ['.article-body h2', '.article-body h3']) {
    assert.equal(topValue(heading, 'font-family'), 'var(--mono)', heading);
    assert.equal(topValue(heading, 'text-transform'), 'uppercase', heading);
    assert.equal(topValue(heading, 'font-weight'), '300', heading);
    assert.match(topValue(heading, 'letter-spacing') ?? '', /^\d*\.?\d+em$/, heading);
    assert.match(topValue(heading, 'margin') ?? topValue(heading, 'margin-top') ?? '', /^[1-9]/, `${heading} has space above`);
  }
  for (const list of ['.article-body ul', '.article-body ol']) {
    assert.equal(topValue(list, 'font-family'), 'var(--sans)', list);
    assert.match(topValue(list, 'padding-left') ?? '', /^[1-9]/, `${list} is indented`);
  }
  assert.equal(topValue('.article-body blockquote', 'border-left'), '1px solid var(--rule)');
  for (const prop of ['border', 'background', 'background-color', 'padding-block']) {
    assert.equal(topValue('.article-body blockquote', prop), undefined, `blockquote has no box (${prop})`);
  }
  assert.equal(topValue('.article-body hr', 'border'), '0');
  assert.equal(topValue('.article-body hr', 'border-top'), '1px dashed var(--rule)');
});

test('a long single word wraps in titles and captions', () => {
  for (const selector of ['.article-title', '.journey-title', '.work-title', '.intro-name', '.caption', '.article-body figcaption']) {
    assert.equal(topValue(selector, 'overflow-wrap'), 'anywhere', selector);
  }
});

test('the journey body column is set by its width alone', () => {
  for (const rule of rules.filter((r) => selectors(r).includes('.article-body'))) {
    assert.equal(value(rule, 'max-width'), undefined, `max-width in "${rule.selector}"`);
  }
  assert.equal(topValue('.article-body', 'width'), 'min(100% - 2 * var(--gutter), var(--column))');
  assert.equal(topValue('.about-text', 'max-width'), '65ch');
});

test('reduced motion is respected', () => {
  const reduced = rules.filter((rule) => rule.media.includes('(prefers-reduced-motion: reduce)'));
  assert.ok(reduced.length > 0, 'a (prefers-reduced-motion: reduce) block');
  assert.ok(reduced.some((rule) => value(rule, 'scroll-behavior') === 'auto'), 'scroll-behavior: auto');
  assert.ok(reduced.some((rule) => value(rule, 'transition') === 'none'), 'transition: none');
});

test('focus is always visible', () => {
  const focus = rules.filter((rule) => rule.selector.includes(':focus-visible') && value(rule, 'outline'));
  assert.ok(focus.length > 0, 'a :focus-visible rule with an outline');
  assert.ok(focus.some((rule) => value(rule, 'outline') === '1px solid var(--ink)'), 'outline: 1px solid var(--ink)');
});
