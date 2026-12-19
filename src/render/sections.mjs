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
 * The sections that will render for this site, in order, numbered from 01.
 * `intro` and `about` always render; `research`, `work`, `journeys` and `photos`
 * only when the site has something for them.
 * @param {import('../content.mjs').Site} site
 * @returns {{ id: string, label: string | null, number: string }[]}
 */
export function sectionsFor(site) {
  const sections = [
    { id: 'intro', label: null },
    ...((site.research ?? []).length > 0 ? [{ id: 'research', label: 'RESEARCH' }] : []),
    ...(site.work.length > 0 ? [{ id: 'work', label: 'WORK' }] : []),
    ...(site.journeys.length > 0 ? [{ id: 'journeys', label: 'JOURNEYS' }] : []),
    ...(site.photoGroups.length > 0 ? [{ id: 'photos', label: 'PHOTOS' }] : []),
    { id: 'about', label: 'ABOUT' },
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

function renderIntro(site, section) {
  const { person } = site;
  const now = `${person.role ? `${escapeHtml(person.role)}, ` : ''}${affiliationLink(person)}`;
  return lines(
    panelOpen(section),
    `<p class="panel-number">${section.number}</p>`,
    `<h1 class="intro-name" id="intro-title">${escapeHtml(person.name)}</h1>`,
    person.tagline ? `<p class="intro-tagline">${escapeHtml(person.tagline)}</p>` : '',
    '<dl class="facts">',
    `<div><dt class="label">NOW</dt><dd>${now}</dd></div>`,
    `<div><dt class="label">MAIL</dt><dd>${mailLink(person.email)}</dd></div>`,
    '</dl>',
    introSheet(site),
    '</section>',
  );
}

/** "arXiv 2610.30758" for an arXiv abstract link, otherwise "Paper". */
function paperSource(url) {
  const arxiv = /^https:\/\/arxiv\.org\/abs\/([^/?#]+?)(?:v\d+)?$/.exec(url);
  return arxiv ? `arXiv ${arxiv[1]}` : 'Paper';
}

/**
 * One paper: date, topic and the link to the paper as plain labels beside the title and
 * the authors. The title links to the paper too; the label is the link you can see.
 */
function renderPaper(site, paper) {
  const meta = inline(plainDate(paper.date), plainLabel(paper.topic), paper.draft ? draftBadge() : '');
  const authors = paper.authors
    .map((name) => (name === site.person.name ? `<strong>${escapeHtml(name)}</strong>` : escapeHtml(name)))
    .join(', ');
  const url = escapeHtml(paper.url);
  return lines(
    '<li class="paper">',
    '<div class="row-side">',
    `<p class="meta">${meta}</p>`,
    `<p class="paper-source"><a class="label" href="${url}">${escapeHtml(paperSource(paper.url).toUpperCase())} ${ARROW}</a></p>`,
    '</div>',
    `<h3 class="paper-title"><a href="${url}">${escapeHtml(paper.title)}</a></h3>`,
    `<p class="paper-authors">${authors}</p>`,
    '</li>',
  );
}

/** Papers newest first. */
function renderResearch(site, section) {
  return lines(
    panelOpen(section),
    panelHead(section),
    '<ol class="paper-list">',
    ...site.research.map((paper) => renderPaper(site, paper)),
    '</ol>',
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

function renderAbout(site, section) {
  const { person } = site;
  // The role and affiliation are in the intro; only the address is worth repeating here.
  const rows = [
    ['Mail', mailLink(person.email)],
    ...(site.facts ?? []).map((fact) => [fact.label, escapeHtml(fact.text)]),
    ...(site.links ?? []).map((link) => [link.label, externalLink(link.url, link.text)]),
  ];
  return lines(
    panelOpen(section),
    panelHead(section),
    `<div class="about-text">${(site.about ?? []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}</div>`,
    '<dl class="facts contact">',
    ...rows.map(([name, value]) => `<div><dt class="label">${escapeHtml(name.toUpperCase())}</dt><dd>${value}</dd></div>`),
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
};

/**
 * One section of the home page.
 * @param {import('../content.mjs').Site} site
 * @param {{ id: string, label: string | null, number: string }} section
 */
export const renderSection = (site, section) => RENDERERS[section.id](site, section);
