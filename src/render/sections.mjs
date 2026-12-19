import { escapeHtml } from '../escape.mjs';
import { sectionNumber } from '../format.mjs';
import {
  affiliationLink,
  bracket,
  dateAndCoords,
  dateLabel,
  draftBadge,
  externalLink,
  imgTag,
  inline,
  labelSpan,
  lines,
  mailLink,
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

const plural = (count, one, many) => `${String(count).padStart(2, '0')} ${count === 1 ? one : many}`;

/** What each section holds, as a short count: "14 papers", "05 frames". `null` when it holds no list. */
function sectionCount(site, id) {
  switch (id) {
    case 'research':
      return plural(site.research.length, 'paper', 'papers');
    case 'work':
      return plural(site.work.length, 'entry', 'entries');
    case 'journeys':
      return plural(site.journeys.length, 'journey', 'journeys');
    case 'photos':
      return plural(
        site.photoGroups.reduce((sum, group) => sum + group.photos.length, 0),
        'frame',
        'frames',
      );
    default:
      return null;
  }
}

const panelHead = (site, { id, label, number }) => {
  const count = sectionCount(site, id);
  return lines(
    '<header class="panel-head">',
    `<p class="panel-number">${number}</p>`,
    `<h2 class="label" id="${id}-title">${bracket(label)}</h2>`,
    count ? `<p class="panel-count label">${bracket(count)}</p>` : '',
    '</header>',
  );
};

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

/** The intro's table of contents: every later section with what it holds. */
function contents(site, sections) {
  const rows = sections
    .filter((section) => section.id !== 'intro')
    .map((section) => {
      const count = sectionCount(site, section.id);
      return lines(
        `<li><a href="#${section.id}">`,
        `<span class="contents-number">${section.number}</span>`,
        `<span class="contents-name">${escapeHtml(section.label)}</span>`,
        '<span class="contents-leader" aria-hidden="true"></span>',
        `<span class="contents-count">${count ? escapeHtml(count) : 'Contact'}</span>`,
        '</a></li>',
      );
    });
  return lines(
    '<div class="contents">',
    `<p class="label contents-title">${bracket('Contents')}</p>`,
    '<ol class="contents-list">',
    ...rows,
    '</ol>',
    '</div>',
  );
}

function renderIntro(site, section, sections) {
  const { person } = site;
  const now = `${person.role ? `${escapeHtml(person.role)}, ` : ''}${affiliationLink(person)}`;
  return lines(
    panelOpen(section),
    `<p class="panel-number">${section.number}</p>`,
    `<h1 class="intro-name" id="intro-title">${escapeHtml(person.name)}</h1>`,
    person.tagline ? `<p class="intro-tagline">${escapeHtml(person.tagline)}</p>` : '',
    '<dl class="facts">',
    `<div><dt class="label">${bracket('Now')}</dt><dd>${now}</dd></div>`,
    `<div><dt class="label">${bracket('Mail')}</dt><dd>${mailLink(person.email)}</dd></div>`,
    '</dl>',
    contents(site, sections),
    `<p class="scroll-hint label" aria-hidden="true">${bracket('Scroll →')}</p>`,
    introSheet(site),
    '</section>',
  );
}

/** "arXiv 2610.30758" for an arXiv abstract link, otherwise "Paper". */
function paperSource(url) {
  const arxiv = /^https:\/\/arxiv\.org\/abs\/([^/?#]+?)(?:v\d+)?$/.exec(url);
  return arxiv ? `arXiv ${arxiv[1]}` : 'Paper';
}

function renderPaper(site, paper, number) {
  const meta = inline(dateLabel(paper.date), labelSpan(paper.topic), paper.draft ? draftBadge() : '');
  const authors = paper.authors
    .map((name) => (name === site.person.name ? `<strong>${escapeHtml(name)}</strong>` : escapeHtml(name)))
    .join(', ');
  return lines(
    '<li class="paper">',
    `<p class="paper-number">${number}</p>`,
    `<p class="meta">${meta}</p>`,
    `<h3 class="paper-title"><a href="${escapeHtml(paper.url)}">${escapeHtml(paper.title)}</a></h3>`,
    `<p class="paper-authors">${authors}</p>`,
    `<p class="paper-source label">${bracket(paperSource(paper.url))}</p>`,
    '</li>',
  );
}

/** Papers newest first, numbered so the oldest is 01 and a new paper never renumbers the rest. */
function renderResearch(site, section) {
  const total = site.research.length;
  return lines(
    panelOpen(section),
    panelHead(site, section),
    '<ol class="paper-list" reversed>',
    ...site.research.map((paper, i) => renderPaper(site, paper, String(total - i).padStart(2, '0'))),
    '</ol>',
    '</section>',
  );
}

function renderWorkItem(item) {
  const meta = inline(labelSpan(item.year), item.stack ? labelSpan(item.stack) : '', item.draft ? draftBadge() : '');
  return lines(
    '<li class="work-item">',
    `<p class="meta">${meta}</p>`,
    `<h3 class="work-title">${escapeHtml(item.title)}</h3>`,
    `<p class="work-summary">${escapeHtml(item.summary)}</p>`,
    item.linkLabel
      ? `<a class="label work-link" href="${escapeHtml(item.url)}" aria-label="${escapeHtml(`${item.linkLabel.replace(/\s*↗\s*$/, '')}: ${item.title}`)}">${bracket(item.linkLabel)}</a>`
      : `<a class="label work-link" href="${escapeHtml(item.url)}" aria-label="Source code for ${escapeHtml(item.title)}">${bracket('Source ↗')}</a>`,
    '</li>',
  );
}

function renderWork(site, section) {
  return lines(panelOpen(section), panelHead(site, section), '<ol class="work-list">', ...site.work.map(renderWorkItem), '</ol>', '</section>');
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
    panelHead(site, section),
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
  const count = group.photos.length;
  const frames = `${String(count).padStart(2, '0')} ${count === 1 ? 'frame' : 'frames'}`;
  return lines(
    `<section class="photo-group" aria-labelledby="${id}">`,
    `<h3 class="label" id="${id}">${bracket(group.place)}</h3>`,
    group.draft ? draftBadge() : '',
    `<p class="photo-count label">${bracket(frames)}</p>`,
    '<ul class="contact-sheet">',
    ...group.photos.map((photo) => renderFrame(group, photo)),
    '</ul>',
    '</section>',
  );
}

function renderPhotos(site, section) {
  return lines(
    panelOpen(section),
    panelHead(site, section),
    '<div class="photo-groups">',
    ...site.photoGroups.map(renderPhotoGroup),
    '</div>',
    '</section>',
  );
}

function renderAbout(site, section) {
  const { person } = site;
  const rows = [
    ['Mail', mailLink(person.email)],
    ['Role', escapeHtml(person.role)],
    ['Affiliation', affiliationLink(person)],
    ...(site.facts ?? []).map((fact) => [fact.label, escapeHtml(fact.text)]),
    ...(site.links ?? []).map((link) => [link.label, externalLink(link.url, link.text)]),
  ];
  return lines(
    panelOpen(section),
    panelHead(site, section),
    `<div class="about-text">${(site.about ?? []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}</div>`,
    '<dl class="facts contact">',
    ...rows.map(([name, value]) => `<div><dt class="label">${bracket(name)}</dt><dd>${value}</dd></div>`),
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
 * One panel of the home page.
 * @param {import('../content.mjs').Site} site
 * @param {{ id: string, label: string | null, number: string }} section
 * @param {{ id: string, label: string | null, number: string }[]} sections Every section, for the intro's contents.
 */
export const renderSection = (site, section, sections) => RENDERERS[section.id](site, section, sections);
