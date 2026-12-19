// Home page behaviour: the masthead link for the section in view and, in a wide window,
// the tick scale down the right edge. The page scrolls the ordinary way; the maths lives
// in scroller.mjs. Nav links stay plain anchors; the browser scrolls them.
import { activeSectionIndex, sectionShares, visibleRange } from './scroller.mjs';

const track = document.getElementById('track');
if (track) init(track);

function init(track) {
  const panels = [...track.querySelectorAll(':scope > .panel')];
  if (panels.length === 0) return;

  const links = [...document.querySelectorAll('[data-section]')];
  // Each scale section is sized by the panel its link points at.
  const tickSections = [...document.querySelectorAll('.ticks-section')].flatMap((item) => {
    const id = item.querySelector('[data-section]')?.dataset.section;
    const index = panels.findIndex((candidate) => candidate.id === id);
    return index === -1 ? [] : [{ item, index }];
  });
  const cursor = document.querySelector('.ticks-cursor');

  let frame = 0;

  function update() {
    frame = 0;
    const position = window.scrollY;
    const viewport = window.innerHeight;
    const whole = document.documentElement.scrollHeight;
    const max = whole - viewport;
    const starts = panels.map((panel) => panel.offsetTop);

    markCurrent(panels[activeSectionIndex(position, viewport, starts, max)].id);

    const shares = sectionShares(starts, whole);
    for (const { item, index } of tickSections) item.style.flexGrow = String(shares[index]);
    if (cursor) {
      const { start, size } = visibleRange(position, viewport, max);
      cursor.style.setProperty('--cursor-start', String(start));
      cursor.style.setProperty('--cursor-size', String(size));
    }
  }

  // The stylesheet styles any [aria-current], including "false", so the others lose the attribute.
  function markCurrent(id) {
    for (const link of links) {
      if (link.dataset.section === id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  // Web fonts change the height of the sections when they arrive.
  document.fonts?.ready.then(schedule);

  update();
}
