import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeSectionIndex, sectionShares, visibleRange } from '../assets/js/scroller.mjs';

test('activeSectionIndex picks the section a third of a viewport ahead of the position', () => {
  assert.equal(activeSectionIndex(0, 900, [0, 1200, 2600], 4000), 0);
  assert.equal(activeSectionIndex(899, 900, [0, 1200, 2600], 4000), 0);
  assert.equal(activeSectionIndex(900, 900, [0, 1200, 2600], 4000), 1);
});

test('activeSectionIndex picks the last section at the end of the page', () => {
  assert.equal(activeSectionIndex(4500, 900, [0, 1200, 4800], 4500), 2);
});

test('activeSectionIndex counts a last section that starts beyond the end as starting at the end', () => {
  const starts = [0, 1518, 3320, 4759, 10169];
  assert.equal(activeSectionIndex(9700, 1440, starts, 9732), 4);
  assert.equal(activeSectionIndex(8000, 1440, starts, 9732), 3);
  // A third of a viewport short of the end, the short last section is already current.
  assert.equal(activeSectionIndex(9600, 1440, starts, 9732), 4);
  assert.equal(activeSectionIndex(9252, 1440, starts, 9732), 4);
  assert.equal(activeSectionIndex(9251, 1440, starts, 9732), 3);
});

test('visibleRange gives the stretch on screen as fractions of the whole page', () => {
  assert.deepEqual(visibleRange(0, 1000, 3000), { start: 0, size: 0.25 });
  assert.deepEqual(visibleRange(3000, 1000, 3000), { start: 0.75, size: 0.25 });
  assert.deepEqual(visibleRange(0, 1000, 0), { start: 0, size: 1 });
});

test('sectionShares measures each section from its start to the next, covering the whole page', () => {
  // The first share starts at the top of the page (the masthead counts with it) and
  // the last runs to the page's end, so the shares add up to the whole.
  assert.deepEqual(sectionShares([54, 500, 1900, 2400], 3000), [500, 1400, 500, 600]);
  assert.deepEqual(sectionShares([54], 800), [800]);
  assert.deepEqual(sectionShares([], 800), []);
  assert.equal(
    sectionShares([54, 500, 1900, 2400], 3000).reduce((sum, share) => sum + share, 0),
    3000,
  );
});

test('the scroll helpers no longer take over keys or the wheel', async () => {
  const helpers = await import('../assets/js/scroller.mjs');
  assert.deepEqual(Object.keys(helpers).sort(), ['activeSectionIndex', 'sectionShares', 'visibleRange']);
});
