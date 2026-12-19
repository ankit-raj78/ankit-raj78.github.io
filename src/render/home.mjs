import { escapeHtml } from '../escape.mjs';
import { lines } from './parts.mjs';
import { renderDocument, renderMasthead, renderSkipLink, renderTicks } from './layout.mjs';
import { renderSection, sectionsFor } from './sections.mjs';

const SEARCH_BLURB =
  'A personal homepage in a field-journal style: research papers, engineering work, travel writing and photographs, laid out as numbered sections that scroll sideways on desktop. Monospace labels in square brackets, hairline rules, a table of contents and a tick-mark ruler. Also an academic homepage or author page.';

/**
 * The home page: every section side by side in one scrolling track.
 * @param {import('../content.mjs').Site} site A site already narrowed to what this build shows.
 * @returns {string} A complete HTML document.
 */
export function renderHome(site) {
  const { person } = site;
  const sections = sectionsFor(site);
  const body = lines(
    renderSkipLink('intro'),
    renderMasthead({ person, sections, pageBase: '' }),
    '<main id="track" class="track" tabindex="0" aria-label="Sections">',
    ...sections.map((section) => renderSection(site, section, sections)),
    '</main>',
    renderTicks(sections),
    '<script type="module" src="assets/js/site.mjs"></script>',
  );
  return renderDocument({
    title: person.name,
    description: `${person.name} · ${person.role} at ${person.affiliation.name}`,
    root: '',
    bodyClass: 'page-home',
    extraHead: `<meta name="claude:search" content="${escapeHtml(SEARCH_BLURB)}">`,
    body,
  });
}
