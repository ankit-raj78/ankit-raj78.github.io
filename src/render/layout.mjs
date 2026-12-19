import { escapeHtml } from '../escape.mjs';
import { affiliationLink, bracket, lines, mailLink } from './parts.mjs';

const FONTS =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400&family=IBM+Plex+Sans:wght@400;500&display=swap';

/**
 * A complete HTML document around a page body.
 * @param {{ title: string, description: string, root: string, bodyClass: string, extraHead?: string, body: string }} page
 *   `root` is the way back to the site root: "" for the home page, "../" for journeys.
 */
export function renderDocument({ title, description, root, bodyClass, extraHead = '', body }) {
  return `${lines(
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    extraHead,
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    `<link rel="stylesheet" href="${FONTS}">`,
    `<link rel="stylesheet" href="${root}assets/css/site.css">`,
    '</head>',
    `<body class="${bodyClass}">`,
    body,
    '</body>',
    '</html>',
  )}\n`;
}

/** The skip link that opens every page. */
export const renderSkipLink = (target) => `<a class="skip-link" href="#${target}">Skip to content</a>`;

/**
 * The name and the section links.
 * @param {{ person: { name: string }, sections: { id: string, label: string | null }[], pageBase: string, current?: string }} args
 *   `pageBase` is what the section anchors hang off: "" on the home page, "../index.html" elsewhere.
 *   `current` is the id of the section the page belongs to, marked with aria-current.
 */
export function renderMasthead({ person, sections, pageBase, current }) {
  const links = sections
    .filter((section) => section.id !== 'intro')
    .map((section) => {
      const here = section.id === current ? ' aria-current="true"' : '';
      return `<a href="${pageBase}#${section.id}" data-section="${section.id}"${here}>${bracket(section.label)}</a>`;
    });
  return lines(
    '<header class="masthead">',
    `<a class="masthead-name" href="${pageBase}#intro">${escapeHtml(person.name)}</a>`,
    '<nav class="masthead-nav" aria-label="Sections">',
    ...links,
    '</nav>',
    '</header>',
  );
}

/** A section's name for screen readers: "Intro" for the first, which has no label, otherwise "Work" for WORK. */
const sectionName = ({ label }) => (label ? label[0] + label.slice(1).toLowerCase() : 'Intro');

/**
 * The scale along the bottom of the home page: one major tick per section, four minor between.
 * Each major tick shows the number and, beside it, the section's name ("02 Research"); the
 * name is hidden from screen readers in favour of the link's own name, "02 Research".
 */
export function renderTicks(sections) {
  const minor = '<span class="ticks-minor" aria-hidden="true"></span>'.repeat(4);
  const items = sections.map((section) => {
    const name = escapeHtml(`${section.number} ${sectionName(section)}`);
    return `<li class="ticks-section"><a class="ticks-major" href="#${section.id}" data-section="${section.id}" aria-label="${name}">${section.number}<span class="ticks-name" aria-hidden="true">${escapeHtml(sectionName(section))}</span></a>${minor}</li>`;
  });
  return lines(
    '<nav class="ticks" aria-label="Section progress">',
    '<ol class="ticks-scale">',
    ...items,
    '</ol>',
    '<span class="ticks-cursor" aria-hidden="true"></span>',
    '</nav>',
  );
}

/** The footer of the journey pages. */
export const renderFooter = (person) =>
  `<footer class="site-footer"><p>${escapeHtml(person.name)} · ${affiliationLink(person)} · ${mailLink(person.email)}</p></footer>`;
