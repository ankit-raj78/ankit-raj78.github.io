import { escapeHtml } from '../escape.mjs';
import { bracket, dateAndCoords, dateTime, draftBadge, imgTag, inline, lines, readTime, rewriteBodyImages, tagList } from './parts.mjs';
import { renderDocument, renderFooter, renderMasthead, renderSkipLink } from './layout.mjs';
import { sectionsFor } from './sections.mjs';

const ROOT = '../';

const pagerLink = (rel, journey, text) =>
  journey ? `<a class="label" rel="${rel}" href="${escapeHtml(encodeURIComponent(journey.slug))}.html">${bracket(text)}</a>` : '';

/**
 * One journey page.
 * @param {import('../content.mjs').Site} site A site already narrowed to what this build shows.
 * @param {import('../content.mjs').Site['journeys'][number]} journey One of `site.journeys`.
 * @returns {string} A complete HTML document.
 */
export function renderJourney(site, journey) {
  const { person } = site;
  const index = site.journeys.findIndex((other) => other.slug === journey.slug);
  // The list is newest first, so the previous entry is the newer journey.
  const newer = index > 0 ? site.journeys[index - 1] : undefined;
  const older = index >= 0 ? site.journeys[index + 1] : undefined;

  const leadCaption = dateAndCoords(journey.lead);
  const meta = inline(dateTime(journey.date), readTime(journey.body), journey.draft ? draftBadge() : '');

  const body = lines(
    renderSkipLink('main'),
    renderMasthead({ person, sections: sectionsFor(site), pageBase: `${ROOT}index.html`, current: 'journeys' }),
    '<main class="article" id="main"><article>',
    '<header class="article-head">',
    tagList(journey.tags),
    `<h1 class="article-title">${escapeHtml(journey.title)}</h1>`,
    `<p class="meta">${meta}</p>`,
    '</header>',
    `<figure class="article-lead">${imgTag(journey.lead, { root: ROOT, lead: true })}${leadCaption ? `<figcaption class="caption">${leadCaption}</figcaption>` : ''}</figure>`,
    `<div class="article-body">${rewriteBodyImages(journey.body, ROOT)}</div>`,
    '<nav class="article-pager" aria-label="More journeys">',
    pagerLink('prev', newer, '← Newer'),
    `<a class="label" href="${ROOT}index.html#journeys">${bracket('All journeys')}</a>`,
    pagerLink('next', older, 'Older →'),
    '</nav>',
    '</article></main>',
    renderFooter(person),
  );
  return renderDocument({
    title: `${journey.title} · ${person.name}`,
    description: journey.excerpt,
    root: ROOT,
    bodyClass: 'page-journey',
    body,
  });
}
