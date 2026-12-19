import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * @typedef {object} Photo
 * @property {string} src     Path relative to the content directory.
 * @property {string} alt     Non-empty description of the photo.
 * @property {number} width   Positive integer, pixels.
 * @property {number} height  Positive integer, pixels.
 * @property {string} [date]  YYYY-MM. Required on photos inside a photo group; a journey's
 *   lead may leave it out or use YYYY-MM-DD.
 * @property {string} [coords] Non-empty. Required on photos inside a photo group.
 * @property {boolean} [draft] Not on a journey's lead: the journey itself is the draft.
 */

/**
 * @typedef {object} Site
 * @property {{ name: string, headline?: string, tagline: string, role: string, affiliation: { name: string, url: string }, email: string }} person
 *   `headline` is the professional line under the name; `tagline` the personal one after it.
 * @property {{ label: string, url: string, text: string }[]} links
 * @property {string[]} about
 * @property {{ label: string, text: string }[]} [facts] Extra rows for About, such as education.
 * @property {string} [researchIntro] Two or three sentences that open the research section.
 * @property {{ label: string, topics: string[] }[]} [researchGroups] How the full list of papers is
 *   grouped, in order; every paper's topic must belong to exactly one group.
 * @property {{ title: string, authors: string[], date: string, topic: string, url: string, status?: string, featured?: boolean, summary?: string, draft?: boolean }[]} research
 *   Papers the owner is an author of, newest first once loaded. `status` is one of
 *   PAPER_STATUSES and is set only when checked against the venue; an arXiv link without
 *   one shows as an arXiv preprint. A `featured` paper needs a one-line `summary`.
 * @property {{ title: string, year?: number, stack: string, summary: string, url: string, draft?: boolean }[]} work
 * @property {{ slug: string, title: string, date: string, tags: string[], excerpt: string, lead: Photo, body: string, draft?: boolean }[]} journeys
 * @property {{ place: string, photos: Photo[], draft?: boolean }[]} photoGroups
 */

/** A content problem. The message starts with the path of the offending field. */
export class ContentError extends Error {
  /**
   * @param {string} fieldPath e.g. "photoGroups[0].photos[1].src"
   * @param {string} problem   e.g. "file not found (samples/x.svg)"
   */
  constructor(fieldPath, problem) {
    super(`${fieldPath}: ${problem}`);
    this.name = 'ContentError';
    this.path = fieldPath;
  }
}

/** The publication states a paper may claim; anything else is refused. */
export const PAPER_STATUSES = ['Preprint', 'Under review', 'Accepted', 'Published'];

const SLUG = /^[a-z0-9-]+$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';
const isPositiveInteger = (value) => Number.isInteger(value) && value > 0;

/**
 * A path that stays inside the content folder: no leading slash, no URL scheme
 * (which also rules out drive letters), and no ".." segment.
 */
function isPlainRelativePath(src) {
  if (/^[/\\]/.test(src) || /^[a-z][a-z0-9+.-]*:/i.test(src)) return false;
  return !src.split(/[/\\]/).includes('..');
}

const NOT_RELATIVE = 'must be a relative path inside the content folder (no leading "/", URL scheme or "..")';

/** `draft`, when present, must be a boolean. */
function validateDraft(item, fieldPath) {
  if (item?.draft !== undefined && typeof item.draft !== 'boolean') {
    throw new ContentError(`${fieldPath}.draft`, 'must be true or false');
  }
}

function isRealDay(value) {
  if (typeof value !== 'string' || !ISO_DAY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

async function fileExists(file) {
  try {
    return (await fs.stat(file)).isFile();
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false;
    throw err;
  }
}

function requireArray(value, fieldPath) {
  if (!Array.isArray(value)) throw new ContentError(fieldPath, 'must be an array');
}

function requireText(value, fieldPath) {
  if (!isNonEmptyString(value)) throw new ContentError(fieldPath, 'must be a non-empty string');
}

function requireHttps(value, fieldPath) {
  if (typeof value !== 'string' || !value.startsWith('https://')) {
    throw new ContentError(fieldPath, 'must start with https://');
  }
}

function validatePerson(person) {
  requireText(person?.name, 'person.name');
  if (person.headline !== undefined) requireText(person.headline, 'person.headline');
  requireText(person.tagline, 'person.tagline');
  requireText(person.role, 'person.role');
  requireText(person.email, 'person.email');
  requireText(person.affiliation?.name, 'person.affiliation.name');
}

/** The contact rows under About. The list may be left out; each row needs all three fields. */
function validateLinks(links) {
  if (links === undefined) return;
  requireArray(links, 'links');
  links.forEach((link, i) => {
    requireText(link?.label, `links[${i}].label`);
    requireHttps(link.url, `links[${i}].url`);
    requireText(link.text, `links[${i}].text`);
  });
}

/** Extra rows under About. The list may be left out; each row needs a label and text. */
function validateFacts(facts) {
  if (facts === undefined) return;
  requireArray(facts, 'facts');
  facts.forEach((fact, i) => {
    requireText(fact?.label, `facts[${i}].label`);
    requireText(fact.text, `facts[${i}].text`);
  });
}

/** Papers. Every one must list the owner, spelled as in person.name, among its authors. */
function validateResearch(research, ownerName) {
  requireArray(research, 'research');
  research.forEach((paper, i) => {
    const at = `research[${i}]`;
    requireText(paper?.title, `${at}.title`);
    if (!Array.isArray(paper.authors) || paper.authors.length === 0 || !paper.authors.every(isNonEmptyString)) {
      throw new ContentError(`${at}.authors`, 'must be a non-empty array of names');
    }
    if (!paper.authors.includes(ownerName)) {
      throw new ContentError(`${at}.authors`, `must include the owner's name exactly as in person.name (${ownerName})`);
    }
    if (!isRealDay(paper.date)) throw new ContentError(`${at}.date`, 'must be a real date matching YYYY-MM-DD');
    requireText(paper.topic, `${at}.topic`);
    requireHttps(paper.url, `${at}.url`);
    if (paper.status !== undefined && !PAPER_STATUSES.includes(paper.status)) {
      throw new ContentError(`${at}.status`, `must be one of ${PAPER_STATUSES.join(', ')}, and only what the venue confirms`);
    }
    if (paper.featured !== undefined && typeof paper.featured !== 'boolean') {
      throw new ContentError(`${at}.featured`, 'must be true or false');
    }
    if (paper.summary !== undefined || paper.featured === true) requireText(paper.summary, `${at}.summary`);
    validateDraft(paper, at);
  });
}

/**
 * The opening of the research section and the groups of the full list. Both may be
 * left out. With groups, every paper's topic must be in exactly one of them, so no
 * paper silently drops out of the list.
 */
function validateResearchFrame(site) {
  if (site.researchIntro !== undefined) requireText(site.researchIntro, 'researchIntro');
  const groups = site.researchGroups;
  if (groups === undefined) return;
  requireArray(groups, 'researchGroups');
  const owner = new Map();
  groups.forEach((group, i) => {
    requireText(group?.label, `researchGroups[${i}].label`);
    if (!Array.isArray(group.topics) || group.topics.length === 0 || !group.topics.every(isNonEmptyString)) {
      throw new ContentError(`researchGroups[${i}].topics`, 'must be a non-empty array of topics');
    }
    for (const topic of group.topics) {
      if (owner.has(topic)) throw new ContentError(`researchGroups[${i}].topics`, `"${topic}" is already in ${owner.get(topic)}`);
      owner.set(topic, `researchGroups[${i}]`);
    }
  });
  site.research.forEach((paper, i) => {
    if (!owner.has(paper.topic)) {
      throw new ContentError(`research[${i}].topic`, `"${paper.topic}" is in no researchGroups entry`);
    }
  });
}

function validateWork(work) {
  requireArray(work, 'work');
  work.forEach((item, i) => {
    requireText(item?.title, `work[${i}].title`);
    if (item.year !== undefined && !Number.isInteger(item.year)) throw new ContentError(`work[${i}].year`, 'must be an integer');
    requireText(item.stack, `work[${i}].stack`);
    requireText(item.summary, `work[${i}].summary`);
    requireHttps(item.url, `work[${i}].url`);
    validateDraft(item, `work[${i}]`);
  });
}

/**
 * Validate one photo. `inGroup` adds the date and coordinates the captions need;
 * otherwise it is a journey's lead, where both are optional and `draft` is not allowed.
 * @param {Photo} photo
 * @param {string} fieldPath
 * @param {string} contentDir
 * @param {boolean} inGroup
 */
async function validatePhoto(photo, fieldPath, contentDir, inGroup) {
  if (!isNonEmptyString(photo?.src)) throw new ContentError(`${fieldPath}.src`, 'must be a non-empty string');
  if (!isPlainRelativePath(photo.src)) throw new ContentError(`${fieldPath}.src`, `${NOT_RELATIVE} (${photo.src})`);
  if (!(await fileExists(path.join(contentDir, photo.src)))) {
    throw new ContentError(`${fieldPath}.src`, `file not found (${photo.src})`);
  }
  if (!isNonEmptyString(photo.alt)) throw new ContentError(`${fieldPath}.alt`, 'must be a non-empty string');
  if (!isPositiveInteger(photo.width)) throw new ContentError(`${fieldPath}.width`, 'must be a positive integer');
  if (!isPositiveInteger(photo.height)) throw new ContentError(`${fieldPath}.height`, 'must be a positive integer');
  if (inGroup) {
    if (typeof photo.date !== 'string' || !ISO_MONTH.test(photo.date)) {
      throw new ContentError(`${fieldPath}.date`, 'must match YYYY-MM');
    }
    if (!isNonEmptyString(photo.coords)) throw new ContentError(`${fieldPath}.coords`, 'must be a non-empty string');
  } else {
    if (photo.date !== undefined && !(ISO_MONTH.test(photo.date) || isRealDay(photo.date))) {
      throw new ContentError(`${fieldPath}.date`, 'must match YYYY-MM, or be a real date matching YYYY-MM-DD');
    }
    if (photo.coords !== undefined && !isNonEmptyString(photo.coords)) {
      throw new ContentError(`${fieldPath}.coords`, 'must be a non-empty string');
    }
    if (photo.draft !== undefined) {
      throw new ContentError(
        `${fieldPath}.draft`,
        'a lead photo cannot be a draft on its own; to keep it off the site, mark the journey itself as a draft',
      );
    }
  }
  validateDraft(photo, fieldPath);
}

/** Matches one `<img ...>` tag, quoted attribute values (which may contain ">") included. */
export const IMG_TAG = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

/**
 * Read the attributes of one `<img ...>` tag into a name -> value map (names
 * lower-cased, values as written: entities are not decoded).
 * @param {string} tag
 * @returns {Record<string, string>}
 */
export function imgAttributes(tag) {
  const attrs = {};
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const inner = tag.replace(/^<img\b/i, '').replace(/\/?>$/, '');
  for (const match of inner.matchAll(pattern)) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

/** Check every `<img>` in a journey body for alt, width, height and an existing src. */
async function validateBodyImages(body, fieldPath, contentDir) {
  for (const tag of body.match(IMG_TAG) ?? []) {
    const attrs = imgAttributes(tag);
    const where = attrs.src ? ` (${attrs.src})` : '';
    if (!isNonEmptyString(attrs.src)) throw new ContentError(fieldPath, `<img> is missing src${where}`);
    if (!isPlainRelativePath(attrs.src)) throw new ContentError(fieldPath, `<img> src ${NOT_RELATIVE}${where}`);
    if (!isNonEmptyString(attrs.alt)) throw new ContentError(fieldPath, `<img> is missing alt${where}`);
    for (const dim of ['width', 'height']) {
      if (!/^[1-9]\d*$/.test(attrs[dim] ?? '')) {
        throw new ContentError(fieldPath, `<img> needs a positive integer ${dim}${where}`);
      }
    }
    if (!(await fileExists(path.join(contentDir, attrs.src)))) {
      throw new ContentError(fieldPath, `<img> file not found (${attrs.src})`);
    }
  }
}

async function loadBody(slug, fieldPath, contentDir) {
  const relative = path.join('journeys', `${slug}.html`);
  try {
    return await fs.readFile(path.join(contentDir, relative), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') throw new ContentError(fieldPath, `file not found (${relative})`);
    throw err;
  }
}

async function validateJourneys(journeys, contentDir) {
  requireArray(journeys, 'journeys');
  const seen = new Set();
  for (const [i, journey] of journeys.entries()) {
    const at = `journeys[${i}]`;
    if (typeof journey?.slug !== 'string' || !SLUG.test(journey.slug)) {
      throw new ContentError(`${at}.slug`, 'must match [a-z0-9-]+');
    }
    if (seen.has(journey.slug)) throw new ContentError(`${at}.slug`, `duplicate slug (${journey.slug})`);
    seen.add(journey.slug);
    requireText(journey.title, `${at}.title`);
    if (!isRealDay(journey.date)) throw new ContentError(`${at}.date`, 'must be a real date matching YYYY-MM-DD');
    if (!Array.isArray(journey.tags) || !journey.tags.every((tag) => typeof tag === 'string')) {
      throw new ContentError(`${at}.tags`, 'must be an array of strings');
    }
    requireText(journey.excerpt, `${at}.excerpt`);
    validateDraft(journey, at);
    await validatePhoto(journey.lead, `${at}.lead`, contentDir, false);
    journey.body = await loadBody(journey.slug, `${at}.body`, contentDir);
    await validateBodyImages(journey.body, `${at}.body`, contentDir);
  }
}

async function validatePhotoGroups(groups, contentDir) {
  requireArray(groups, 'photoGroups');
  for (const [i, group] of groups.entries()) {
    requireText(group?.place, `photoGroups[${i}].place`);
    validateDraft(group, `photoGroups[${i}]`);
    requireArray(group?.photos, `photoGroups[${i}].photos`);
    for (const [j, photo] of group.photos.entries()) {
      await validatePhoto(photo, `photoGroups[${i}].photos[${j}]`, contentDir, true);
    }
  }
}

/**
 * Read `site.json` from the content directory, attach each journey's body
 * from `journeys/<slug>.html`, validate everything, and sort papers and journeys
 * newest first. A site with no `research` list gets an empty one. Checks run in document order and throw on the first problem.
 * @param {string} contentDir
 * @returns {Promise<Site>}
 * @throws {ContentError}
 */
export async function loadContent(contentDir) {
  let site;
  try {
    site = JSON.parse(await fs.readFile(path.join(contentDir, 'site.json'), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') throw new ContentError('site.json', 'file not found');
    if (err instanceof SyntaxError) throw new ContentError('site.json', `invalid JSON (${err.message})`);
    throw err;
  }
  validatePerson(site.person);
  validateLinks(site.links);
  validateFacts(site.facts);
  site.research ??= [];
  validateResearch(site.research, site.person.name);
  validateResearchFrame(site);
  validateWork(site.work);
  await validateJourneys(site.journeys, contentDir);
  await validatePhotoGroups(site.photoGroups, contentDir);
  site.research.sort((a, b) => b.date.localeCompare(a.date));
  site.journeys.sort((a, b) => b.date.localeCompare(a.date));
  return site;
}

/**
 * A deep copy of the site. With `drafts: false`, every item marked
 * `draft: true` is removed (papers, work items, journeys, photo groups and
 * photos inside a group), then any group left with no photos. Never mutates its input.
 * @param {Site} site
 * @param {{ drafts: boolean }} options
 * @returns {Site}
 */
export function selectContent(site, { drafts }) {
  const copy = structuredClone(site);
  if (drafts) return copy;
  const published = (item) => item.draft !== true;
  copy.research = (copy.research ?? []).filter(published);
  copy.work = copy.work.filter(published);
  copy.journeys = copy.journeys.filter(published);
  copy.photoGroups = copy.photoGroups
    .filter(published)
    .map((group) => ({ ...group, photos: group.photos.filter(published) }))
    .filter((group) => group.photos.length > 0);
  return copy;
}
