// Pure helpers for the sideways home page. Nothing here touches the DOM, so the
// numbers can be tested in Node; site.mjs does the measuring and the scrolling.

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/**
 * Where the track should scroll to for a key press, or null when the key is not ours.
 * Arrows move by two fifths of the viewport, PageDown/PageUp and space (with shift,
 * back) jump to the next or previous panel start, Home and End go to the ends.
 * @param {string} key
 * @param {{ position: number, viewport: number, max: number, starts: number[], shiftKey: boolean }} s
 * @returns {number | null}
 */
export function nextScrollPosition(key, { position, viewport, max, starts, shiftKey }) {
  const step = Math.round(viewport * 0.4);
  const nextStart = () => starts.find((start) => start > position + 1) ?? max;
  const previousStart = () => starts.findLast((start) => start < position - 1) ?? 0;

  let target;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      target = position + step;
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
      target = position - step;
      break;
    case 'PageDown':
      target = nextStart();
      break;
    case 'PageUp':
      target = previousStart();
      break;
    case ' ':
      target = shiftKey ? previousStart() : nextStart();
      break;
    case 'Home':
      target = 0;
      break;
    case 'End':
      target = max;
      break;
    default:
      return null;
  }
  return clamp(target, 0, Math.max(0, max));
}

/**
 * Index of the panel to mark as current: the last one whose start is within a third of
 * a viewport ahead of the position, and always the last one at the very end of the
 * track. A start beyond `max`, as a short last panel has, counts as `max`, the
 * furthest the track can bring it.
 * @param {number} position
 * @param {number} viewport
 * @param {number[]} starts Panel start positions in order.
 * @param {number} max The furthest position the track can reach.
 * @returns {number}
 */
export function activeSectionIndex(position, viewport, starts, max) {
  if (position >= max - 1) return Math.max(0, starts.length - 1);
  const index = starts.findLastIndex((start) => Math.min(start, max) <= position + viewport / 3);
  return Math.max(0, index);
}

/**
 * The visible stretch of the track as fractions of its whole length, for the cursor
 * under the tick scale.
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

const WHEEL_LINE_PX = 16;

/**
 * Sideways distance for a wheel event that is mostly vertical, in pixels; 0 for one that
 * is mostly sideways, which the browser already scrolls the right way.
 * @param {{ deltaX: number, deltaY: number, deltaMode: number }} e
 * @param {number} viewport
 * @returns {number}
 */
export function wheelToHorizontal({ deltaX, deltaY, deltaMode }, viewport) {
  if (Math.abs(deltaX) >= Math.abs(deltaY)) return 0;
  if (deltaMode === 1) return deltaY * WHEEL_LINE_PX;
  if (deltaMode === 2) return deltaY * viewport;
  return deltaY;
}

/**
 * Whether a key press may be taken over: not with Alt, Ctrl or Meta held (browser and
 * system shortcuts), and not while typing in a field.
 * @param {{ altKey: boolean, ctrlKey: boolean, metaKey: boolean, target: { tagName?: string, isContentEditable?: boolean } | null }} e
 * @returns {boolean}
 */
export function shouldHandleKey({ altKey, ctrlKey, metaKey, target }) {
  if (altKey || ctrlKey || metaKey) return false;
  if (target?.isContentEditable) return false;
  return !['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);
}

/**
 * Whether a wheel event may be taken over: not when Ctrl is held, which is how
 * browsers report both ctrl+wheel zoom and a trackpad pinch.
 * @param {{ ctrlKey: boolean }} e
 * @returns {boolean}
 */
export function shouldHandleWheel({ ctrlKey }) {
  return !ctrlKey;
}
