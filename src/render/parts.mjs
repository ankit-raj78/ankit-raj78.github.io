import { IMG_TAG, imgAttributes } from '../content.mjs';
import { escapeHtml } from '../escape.mjs';
import { formatDate, formatMonth, label, readMinutes } from '../format.mjs';

/** A bracket label as escaped text: "[ TEXT ]". */
export const bracket = (text) => escapeHtml(label(text));

/** `<span class="label">[ TEXT ]</span>`, with extra classes after `label` if given. */
export const labelSpan = (text, extraClass = '') =>
  `<span class="label${extraClass ? ` ${extraClass}` : ''}">${bracket(text)}</span>`;

/** A label with no brackets, for the data in a row: `<span class="label">TEXT</span>`. */
export const plainLabel = (text) => `<span class="label">${escapeHtml(String(text).toUpperCase())}</span>`;

/** A date as a label with no brackets: `<time class="label" datetime="2026-03-14">14 MAR 2026</time>`. */
export const plainDate = (iso) => `<time class="label" datetime="${escapeHtml(iso)}">${escapeHtml(formatDate(iso))}</time>`;

/** The mark on a link that leaves the site, kept out of the link's spoken name. */
export const ARROW = '<span aria-hidden="true">↗</span>';

/** The marker every draft item carries in a draft build. */
export const draftBadge = () => labelSpan('Draft', 'label-draft');

/** Join the non-empty parts of an inline run with single spaces. */
export const inline = (...parts) => parts.filter(Boolean).join(' ');

/** Join the non-empty parts one per line. */
export const lines = (...parts) => parts.filter(Boolean).join('\n');

/**
 * Build the URL of a file from the content folder: `root` (the way back to the
 * site root, "" or "../") plus the path with each segment percent-encoded.
 * @param {string} root
 * @param {string} src
 */
export const assetUrl = (root, src) => root + src.split('/').map(encodeURIComponent).join('/');

/**
 * One `<img>`. Everything is lazy except a journey's own lead photo.
 * @param {{ src: string, alt: string, width: number, height: number }} photo
 * @param {{ root: string, lead?: boolean }} options
 */
export function imgTag(photo, { root, lead = false }) {
  const attrs = [
    ...(lead ? ['class="lead"'] : []),
    `src="${escapeHtml(assetUrl(root, photo.src))}"`,
    `alt="${escapeHtml(photo.alt)}"`,
    `width="${photo.width}"`,
    `height="${photo.height}"`,
    `loading="${lead ? 'eager' : 'lazy'}"`,
    ...(lead ? ['fetchpriority="high"'] : []),
    'decoding="async"',
  ];
  return `<img ${attrs.join(' ')}>`;
}

/** An author-written attribute value, as written, made safe to put back inside double quotes. */
const quoted = (value) => value.replace(/"/g, '&quot;');

/**
 * Point every `<img>` in a journey body at the content copied beside the site
 * (`root` + src) and make it lazy. Entities in the author's text are left as written.
 * @param {string} body
 * @param {string} root
 */
export function rewriteBodyImages(body, root) {
  return body.replace(IMG_TAG, (tag) => {
    const { src, alt, width, height, loading, decoding, fetchpriority, ...rest } = imgAttributes(tag);
    const attrs = [
      `src="${escapeHtml(assetUrl(root, src))}"`,
      `alt="${quoted(alt)}"`,
      `width="${width}"`,
      `height="${height}"`,
      ...Object.entries(rest).map(([name, value]) => (value === '' ? name : `${name}="${quoted(value)}"`)),
      'loading="lazy"',
      'decoding="async"',
    ];
    return `<img ${attrs.join(' ')}>`;
  });
}

/** Every image path used by a journey body, as written. */
export const bodyImageSources = (body) => [...body.matchAll(IMG_TAG)].map((match) => imgAttributes(match[0]).src);

/** `<ul class="tags">` for a journey, or '' when it has no tags. */
export const tagList = (tags) =>
  tags.length === 0 ? '' : `<ul class="tags">${tags.map((tag) => `<li class="label">${bracket(tag)}</li>`).join('')}</ul>`;

/** "[ 2 MIN READ ]" for a journey body. */
export const readTime = (body) => labelSpan(`${readMinutes(body)} min read`);

/** `<time>` carrying the journey date, for the journey page. */
export const dateTime = (iso) => `<time class="label" datetime="${escapeHtml(iso)}">${bracket(formatDate(iso))}</time>`;

/** A date as a plain label, for the journey card. */
export const dateLabel = (iso) => labelSpan(formatDate(iso));

/**
 * "2026.03 · 00.0000° N, 00.0000° E": whichever of date and coordinates a photo has.
 * The coordinates never break across two lines.
 */
export const dateAndCoords = (photo) =>
  [
    photo.date ? escapeHtml(formatMonth(photo.date)) : '',
    photo.coords ? `<span class="nowrap">${escapeHtml(photo.coords)}</span>` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** An `<a>` to an outside address. */
export const externalLink = (url, text) => `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;

/** The person's affiliation, linked when it has an address. */
export const affiliationLink = ({ affiliation }) =>
  affiliation.url ? externalLink(affiliation.url, affiliation.name) : escapeHtml(affiliation.name);

/** The email as a mailto link. */
export const mailLink = (email) => `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`;
