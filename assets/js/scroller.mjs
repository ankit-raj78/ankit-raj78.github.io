// Pure helpers for the home page. Nothing here touches the DOM, so the numbers can be
// tested in Node; site.mjs does the measuring.

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/**
 * Index of the section to mark as current: the last one whose start is within a third
 * of a viewport ahead of the position, and always the last one at the very end of the
 * page. A start beyond `max`, as a short last section has, counts as `max`, the
 * furthest the page can bring it.
 * @param {number} position
 * @param {number} viewport
 * @param {number[]} starts Section start positions in order.
 * @param {number} max The furthest position the page can scroll to.
 * @returns {number}
 */
export function activeSectionIndex(position, viewport, starts, max) {
  if (position >= max - 1) return Math.max(0, starts.length - 1);
  const index = starts.findLastIndex((start) => Math.min(start, max) <= position + viewport / 3);
  return Math.max(0, index);
}

/**
 * The stretch of the page on screen as fractions of its whole length, for the cursor
 * beside the tick scale.
 * @param {number} position
 * @param {number} viewport
 * @param {number} max
 * @returns {{ start: number, size: number }}
 */
export function visibleRange(position, viewport, max) {
  if (max <= 0) return { start: 0, size: 1 };
  const whole = max + viewport;
  return { start: clamp(position / whole, 0, 1), size: clamp(viewport / whole, 0, 1) };
}

/**
 * How much of the page each section takes, for the tick scale: from one section's
 * start to the next one's, the first counted from the top of the page and the last to
 * its end, so the shares add up to the whole page the cursor is measured against.
 * @param {number[]} starts Section start positions in order.
 * @param {number} whole The full length of the page.
 * @returns {number[]}
 */
export function sectionShares(starts, whole) {
  return starts.map((start, i) => {
    const from = i === 0 ? 0 : start;
    const to = i === starts.length - 1 ? whole : starts[i + 1];
    return Math.max(0, to - from);
  });
}
