import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextScrollPosition,
  activeSectionIndex,
  visibleRange,
  wheelToHorizontal,
  shouldHandleKey,
  shouldHandleWheel,
} from '../assets/js/scroller.mjs';

const s = { position: 0, viewport: 1000, max: 5000, starts: [0, 1200, 2600, 4000], shiftKey: false };

test('nextScrollPosition steps by two fifths of the viewport on the arrow keys', () => {
  assert.equal(nextScrollPosition('ArrowRight', s), 400);
  assert.equal(nextScrollPosition('ArrowDown', s), 400);
  assert.equal(nextScrollPosition('ArrowLeft', { ...s, position: 1000 }), 600);
  assert.equal(nextScrollPosition('ArrowUp', { ...s, position: 100 }), 0);
});

test('nextScrollPosition jumps between panels on PageDown, PageUp and space', () => {
  assert.equal(nextScrollPosition('PageDown', s), 1200);
  assert.equal(nextScrollPosition('PageDown', { ...s, position: 1200 }), 2600);
  assert.equal(nextScrollPosition('PageDown', { ...s, position: 4100 }), 5000);
  assert.equal(nextScrollPosition(' ', s), 1200);
  assert.equal(nextScrollPosition(' ', { ...s, position: 2600, shiftKey: true }), 1200);
  assert.equal(nextScrollPosition('PageUp', { ...s, position: 2600 }), 1200);
  assert.equal(nextScrollPosition('PageUp', { ...s, position: 2000 }), 1200);
  assert.equal(nextScrollPosition('PageUp', s), 0);
});

test('nextScrollPosition goes to either end on Home and End, and ignores other keys', () => {
  assert.equal(nextScrollPosition('Home', { ...s, position: 3000 }), 0);
  assert.equal(nextScrollPosition('End', s), 5000);
  assert.equal(nextScrollPosition('a', s), null);
  assert.equal(nextScrollPosition('Tab', s), null);
});

test('nextScrollPosition clamps a panel start beyond the end of the track', () => {
  assert.equal(nextScrollPosition('PageDown', { ...s, starts: [0, 6000] }), 5000);
});

test('activeSectionIndex picks the panel a third of a viewport ahead of the position', () => {
  assert.equal(activeSectionIndex(0, 900, [0, 1200, 2600], 4000), 0);
  assert.equal(activeSectionIndex(899, 900, [0, 1200, 2600], 4000), 0);
  assert.equal(activeSectionIndex(900, 900, [0, 1200, 2600], 4000), 1);
});

test('activeSectionIndex picks the last panel at the end of the track', () => {
  assert.equal(activeSectionIndex(4500, 900, [0, 1200, 4800], 4500), 2);
});

test('activeSectionIndex counts a last panel that starts beyond the end as starting at the end', () => {
  const starts = [0, 1518, 3320, 4759, 10169];
  assert.equal(activeSectionIndex(9700, 1440, starts, 9732), 4);
  assert.equal(activeSectionIndex(8000, 1440, starts, 9732), 3);
  // A third of a viewport short of the end, the short last panel is already current.
  assert.equal(activeSectionIndex(9600, 1440, starts, 9732), 4);
  assert.equal(activeSectionIndex(9252, 1440, starts, 9732), 4);
  assert.equal(activeSectionIndex(9251, 1440, starts, 9732), 3);
});

test('visibleRange gives the visible stretch as fractions of the whole track', () => {
  assert.deepEqual(visibleRange(0, 1000, 3000), { start: 0, size: 0.25 });
  assert.deepEqual(visibleRange(3000, 1000, 3000), { start: 0.75, size: 0.25 });
  assert.deepEqual(visibleRange(0, 1000, 0), { start: 0, size: 1 });
});

test('wheelToHorizontal turns a mostly vertical wheel into sideways distance', () => {
  assert.equal(wheelToHorizontal({ deltaX: 0, deltaY: 100, deltaMode: 0 }, 1000), 100);
  assert.equal(wheelToHorizontal({ deltaX: 30, deltaY: 10, deltaMode: 0 }, 1000), 0);
  assert.equal(wheelToHorizontal({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 1000), 48);
  assert.equal(wheelToHorizontal({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 1000), 1000);
});

test('shouldHandleKey ignores modifier keys and editable targets', () => {
  const t = { tagName: 'MAIN', isContentEditable: false };
  assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: false, target: t }), true);
  assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: true, target: t }), false);
  assert.equal(shouldHandleKey({ altKey: true, ctrlKey: false, metaKey: false, target: t }), false);
  assert.equal(shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'INPUT' } }), false);
  assert.equal(
    shouldHandleKey({ altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'DIV', isContentEditable: true } }),
    false,
  );
});

test('shouldHandleWheel leaves ctrl+wheel and pinch zoom alone', () => {
  assert.equal(shouldHandleWheel({ ctrlKey: true }), false);
  assert.equal(shouldHandleWheel({ ctrlKey: false }), true);
});
