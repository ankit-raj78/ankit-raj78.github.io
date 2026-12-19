import { escapeHtml } from '../escape.mjs';
import { sectionNumber } from '../format.mjs';
import {
  ARROW,
  affiliationLink,
  bracket,
  dateAndCoords,
  dateLabel,
  draftBadge,
  externalLink,
  imgTag,
  inline,
  lines,
  mailLink,
  plainDate,
  plainLabel,
  readTime,
  tagList,
} from './parts.mjs';

/**
 * The sections that will render for this site, in order, numbered from 00 for the intro.
 * Work comes before research; the personal sections, journeys and photos, follow About.
 * `intro`, `about` and `contact` always render; the others only when the site has
 * something for them, so the numbers never skip.
 * @param {import('../content.mjs').Site} site
 * @returns {{ id: string, label: string | null, number: string }[]}
 */
export function sectionsFor(site) {
  const sections = [
    { id: 'intro', label: null },
    ...(site.work.length > 0 ? [{ id: 'work', label: 'WORK' }] : []),
    ...((site.research ?? []).length > 0 ? [{ id: 'research', label: 'RESEARCH' }] : []),
    { id: 'about', label: 'ABOUT' },
    ...(site.journeys.length > 0 ? [{ id: 'journeys', label: 'JOURNEYS' }] : []),
    ...(site.photoGroups.length > 0 ? [{ id: 'photos', label: 'PHOTOS' }] : []),
    { id: 'contact', label: 'CONTACT' },
  ];
  return sections.map((section, index) => ({ ...section, number: sectionNumber(index) }));
}

const panelHead = ({ id, label, number }) =>
  lines(
    '<header class="panel-head">',
    `<p class="panel-number">${number}</p>`,
    `<h2 class="label" id="${id}-title">${bracket(label)}</h2>`,
    '</header>',
  );

const panelOpen = ({ id }) => `<section class="panel panel-${id}" id="${id}" aria-labelledby="${id}-title">`;

/** The first photo of each of the first three photo groups. */
function introSheet(site) {
  const frames = site.photoGroups
    .filter((group) => group.photos.length > 0)
    .slice(0, 3)
    .map((group) => {
      const photo = group.photos[0];
      const caption = group.draft === true || photo.draft === true ? `<figcaption class="caption">${draftBadge()}</figcaption>` : '';
      return `<li class="frame"><figure>${imgTag(photo, { root: '' })}${caption}</figure></li>`;
    });
  return frames.length === 0 ? '' : `<ul class="contact-sheet intro-sheet">${frames.join('')}</ul>`;
}

/** The profile links as one line: "ORCID · LinkedIn · GitHub". */
const profileLinks = (links) => links.map((link) => externalLink(link.url, link.label)).join(' · ');

/** A `<dl>` row with a plain uppercase label. */
const factRow = (name, value) => `<div><dt class="label">${escapeHtml(name.toUpperCase())}</dt><dd>${value}</dd></div>`;

/** 00: who this is, what they work on, where they are now and how to reach them. */
function renderIntro(site, section) {
  const { person } = site;
  const now = `${person.role ? `${escapeHtml(person.role)}, ` : ''}${affiliationLink(person)}`;
  const links = site.links ?? [];
  return lines(
    panelOpen(section),
    `<p class="panel-number">${section.number}</p>`,
    `<h1 class="intro-name" id="intro-title">${escapeHtml(person.name)}</h1>`,
    person.headline ? `<p class="intro-headline">${escapeHtml(person.headline)}</p>` : '',
    person.tagline ? `<p class="intro-tagline">${escapeHtml(person.tagline)}</p>` : '',
    '<dl class="facts">',
    factRow('Now', now),
    factRow('Mail', mailLink(person.email)),
    links.length > 0 ? factRow('Profiles', profileLinks(links)) : '',
    '</dl>',
    introSheet(site),
    '</section>',
  );
}

/** The arXiv id of an arXiv abstract link ("2610.30758"), or null for any other link. */
function arxivId(url) {
  return /^https:\/\/arxiv\.org\/abs\/([^/?#]+?)(?:v\d+)?$/.exec(url)?.[1] ?? null;
}

/**
 * What a paper may say about where it stands: the checked `status` when set, otherwise
 * "arXiv preprint" for an arXiv link, otherwise nothing. Never more than the record shows.
 */
function paperStatus(paper) {
  if (paper.status) return paper.status;
  return arxivId(paper.url) ? 'arXiv preprint' : null;
}

/** A labelled outward link; `name` is what a screen reader hears ("PDF: <title>"). */
const outLink = (url, text, name) =>
  `<a class="label" href="${escapeHtml(url)}"${name ? ` aria-label="${escapeHtml(name)}"` : ''}>${escapeHtml(text)} ${ARROW}</a>`;

/**
 * One paper: date, status and (in a mixed group) topic beside the title and authors, with
 * the link to the paper under them. A selected paper adds its one-line summary and, for
 * arXiv, the PDF and BibTeX. The title links to the paper too.
 * @param {{ selected?: boolean, showTopic?: boolean }} options
 */
function renderPaper(site, paper, { selected = false, showTopic = false } = {}) {
  const status = paperStatus(paper);
  const meta = inline(
    plainDate(paper.date),
    status ? plainLabel(status) : '',
    showTopic ? plainLabel(paper.topic) : '',
    paper.draft ? draftBadge() : '',
  );
  const authors = paper.authors
    .map((name) => (name === site.person.name ? `<strong>${escapeHtml(name)}</strong>` : escapeHtml(name)))
    .join(', ');
  const id = arxivId(paper.url);
  const links = [outLink(paper.url, id ? `arXiv ${id}`.toUpperCase() : 'PAPER')];
  if (selected && id) {
    links.push(
      outLink(`https://arxiv.org/pdf/${id}`, 'PDF', `PDF: ${paper.title}`),
      outLink(`https://arxiv.org/bibtex/${id}`, 'BIBTEX', `BibTeX: ${paper.title}`),
    );
  }
  return lines(
    '<li class="paper">',
    '<div class="row-side">',
    `<p class="meta">${meta}</p>`,
    `<p class="paper-source">${links.join(' ')}</p>`,
    '</div>',
    '<div class="paper-body">',
    `<h4 class="paper-title"><a href="${escapeHtml(paper.url)}">${escapeHtml(paper.title)}</a></h4>`,
    selected && paper.summary ? `<p class="paper-summary">${escapeHtml(paper.summary)}</p>` : '',
    `<p class="paper-authors">${authors}</p>`,
    '</div>',
    '</li>',
  );
}

/** A titled list of papers inside the research section. */
const paperGroup = (id, title, rows, extraClass = '') =>
  lines(
    `<section class="paper-group${extraClass ? ` ${extraClass}` : ''}" aria-labelledby="${id}">`,
    `<h3 class="subhead" id="${id}">${escapeHtml(title)}</h3>`,
    '<ol class="paper-list">',
    ...rows,
    '</ol>',
    '</section>',
  );

/**
 * 02: a short statement of what the papers are about, the selected papers, then every
 * paper grouped by topic (newest first within a group). The full list always shows.
 */
function renderResearch(site, section) {
  const papers = site.research;
  const selected = papers.filter((paper) => paper.featured === true);
  const groups = site.researchGroups ?? [{ label: 'All papers', topics: [...new Set(papers.map((paper) => paper.topic))] }];
  const archive = groups
    .map((group, i) => ({ group, i, rows: papers.filter((paper) => group.topics.includes(paper.topic)) }))
    .filter(({ rows }) => rows.length > 0)
    .map(({ group, i, rows }) =>
      paperGroup(
        `research-group-${i + 1}`,
        group.label,
        rows.map((paper) => renderPaper(site, paper, { showTopic: group.topics.length > 1 })),
      ),
    );
  return lines(
    panelOpen(section),
    panelHead(section),
    site.researchIntro ? `<p class="research-intro">${escapeHtml(site.researchIntro)}</p>` : '',
    selected.length > 0
      ? paperGroup('research-selected', 'Selected papers', selected.map((paper) => renderPaper(site, paper, { selected: true, showTopic: true })), 'paper-group-selected')
      : '',
    selected.length > 0 ? '<p class="archive-title label">All papers, by topic</p>' : '',
    ...archive,
    '</section>',
  );
}

/** One work entry: its kind (and year, when given) as plain labels beside a title that is the link. */
function renderWorkItem(item) {
  const meta = inline(item.year === undefined ? '' : plainLabel(item.year), plainLabel(item.stack), item.draft ? draftBadge() : '');
  return lines(
    '<li class="work-item">',
    `<p class="meta">${meta}</p>`,
    `<h3 class="work-title"><a href="${escapeHtml(item.url)}">${escapeHtml(item.title)} ${ARROW}</a></h3>`,
    `<p class="work-summary">${escapeHtml(item.summary)}</p>`,
    '</li>',
  );
}

function renderWork(site, section) {
  return lines(panelOpen(section), panelHead(section), '<ol class="work-list">', ...site.work.map(renderWorkItem), '</ol>', '</section>');
}

function renderJourneyCard(journey) {
  const meta = inline(dateLabel(journey.date), readTime(journey.body), journey.draft ? draftBadge() : '');
  return lines(
    '<li class="journey-card">',
    `<a class="journey-link" href="journeys/${escapeHtml(encodeURIComponent(journey.slug))}.html">`,
    `<figure class="frame">${imgTag(journey.lead, { root: '' })}</figure>`,
    `<p class="meta">${meta}</p>`,
    `<h3 class="journey-title">${escapeHtml(journey.title)}</h3>`,
    `<p class="journey-excerpt">${escapeHtml(journey.excerpt)}</p>`,
    '</a>',
    `${tagList(journey.tags)}</li>`,
  );
}

function renderJourneys(site, section) {
  return lines(
    panelOpen(section),
    panelHead(section),
    '<ul class="journey-list">',
    ...site.journeys.map(renderJourneyCard),
    '</ul>',
    '</section>',
  );
}

function renderFrame(group, photo) {
  const caption = [escapeHtml(group.place), dateAndCoords(photo)].filter(Boolean).join(' · ');
  const text = photo.draft ? `${draftBadge()} ${caption}` : caption;
  return `<li class="frame"><figure>${imgTag(photo, { root: '' })}<figcaption class="caption">${text}</figcaption></figure></li>`;
}

function renderPhotoGroup(group, index) {
  const id = `place-${index + 1}`;
  return lines(
    `<section class="photo-group" aria-labelledby="${id}">`,
    `<h3 class="label" id="${id}">${bracket(group.place)}</h3>`,
    group.draft ? draftBadge() : '',
    '<ul class="contact-sheet">',
    ...group.photos.map((photo) => renderFrame(group, photo)),
    '</ul>',
    '</section>',
  );
}

function renderPhotos(site, section) {
  return lines(
    panelOpen(section),
    panelHead(section),
    '<div class="photo-groups">',
    ...site.photoGroups.map(renderPhotoGroup),
    '</div>',
    '</section>',
  );
}

/**
 * Facts in order, with consecutive facts that share a label under that label once:
 * two degrees read as one EDUCATION row with two lines.
 */
function factRows(facts) {
  const rows = [];
  for (const fact of facts) {
    const last = rows.at(-1);
    if (last && last.label === fact.label) last.texts.push(fact.text);
    else rows.push({ label: fact.label, texts: [fact.text] });
  }
  return rows.map(
    ({ label, texts }) => `<div><dt class="label">${escapeHtml(label.toUpperCase())}</dt>${texts.map((text) => `<dd>${escapeHtml(text)}</dd>`).join('')}</div>`,
  );
}

/** About: a few sentences, then the extra rows such as education. Contact details live in Contact. */
function renderAbout(site, section) {
  const facts = site.facts ?? [];
  return lines(
    panelOpen(section),
    panelHead(section),
    `<div class="about-text">${(site.about ?? []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}</div>`,
    facts.length > 0 ? '<dl class="facts">' : '',
    ...factRows(facts),
    facts.length > 0 ? '</dl>' : '',
    '</section>',
  );
}

/** The last section: the address and every profile, then the colophon. */
function renderContact(site, section) {
  const { person } = site;
  return lines(
    panelOpen(section),
    panelHead(section),
    '<dl class="facts contact">',
    factRow('Mail', mailLink(person.email)),
    ...(site.links ?? []).map((link) => factRow(link.label, externalLink(link.url, link.text))),
    '</dl>',
    `<p class="colophon">© ${new Date().getFullYear()} ${escapeHtml(person.name)}</p>`,
    '</section>',
  );
}

const RENDERERS = {
  intro: renderIntro,
  research: renderResearch,
  work: renderWork,
  journeys: renderJourneys,
  photos: renderPhotos,
  about: renderAbout,
  contact: renderContact,
};

/**
 * One section of the home page.
 * @param {import('../content.mjs').Site} site
 * @param {{ id: string, label: string | null, number: string }} section
 */
export const renderSection = (site, section) => RENDERERS[section.id](site, section);
