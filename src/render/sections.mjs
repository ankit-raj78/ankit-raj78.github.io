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
 * `intro`, `work` and `about` always render; `journeys` and `photos` only when
 * the site has something for them.
 * @param {import('../content.mjs').Site} site
 * @returns {{ id: string, label: string | null, number: string }[]}
 */
export function sectionsFor(site) {
  const sections = [
    { id: 'intro', label: null },
    { id: 'work', label: 'WORK' },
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
    `<div><dt class="label">${bracket('Now')}</dt><dd>${now}</dd></div>`,
    `<div><dt class="label">${bracket('Mail')}</dt><dd>${mailLink(person.email)}</dd></div>`,
    '</dl>',
    `<p class="scroll-hint label" aria-hidden="true">${bracket('Scroll →')}</p>`,
    introSheet(site),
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
    `<a class="label work-link" href="${escapeHtml(item.url)}" aria-label="Source code for ${escapeHtml(item.title)}">${bracket('Source ↗')}</a>`,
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
    panelHead(section),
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
    ['Affiliation', affiliationLink(person)],
    ...(site.links ?? []).map((link) => [link.label, externalLink(link.url, link.text)]),
  ];
  return lines(
    panelOpen(section),
    panelHead(section),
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
  work: renderWork,
  journeys: renderJourneys,
  photos: renderPhotos,
  about: renderAbout,
};

/**
 * One panel of the home page.
 * @param {import('../content.mjs').Site} site
 * @param {{ id: string, label: string | null, number: string }} section
 */
export const renderSection = (site, section) => RENDERERS[section.id](site, section);
