// Home page behaviour: sideways scrolling with the wheel and the keyboard in a window at
// least 960px wide and 600px tall, and the active section and progress ticks at every
// size. The maths lives in scroller.mjs. Nav links stay plain anchors; the browser
// scrolls them.
import {
  nextScrollPosition,
  activeSectionIndex,
  visibleRange,
  wheelToHorizontal,
  shouldHandleKey,
  shouldHandleWheel,
} from './scroller.mjs';

const track = document.getElementById('track');
if (track) init(track);

function init(track) {
  const panels = [...track.querySelectorAll(':scope > .panel')];
  if (panels.length === 0) return;

  // The same query as the horizontal layout in site.css.
  const horizontal = window.matchMedia('(min-width: 960px) and (min-height: 600px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const links = [...document.querySelectorAll('[data-section]')];
  // Each scale section is sized by the panel its link points at.
  const tickSections = [...document.querySelectorAll('.ticks-section')].flatMap((item) => {
    const id = item.querySelector('[data-section]')?.dataset.section;
    const panel = panels.find((candidate) => candidate.id === id);
    return panel ? [{ item, panel }] : [];
  });
  const cursor = document.querySelector('.ticks-cursor');

  let current = 0;
  let frame = 0;

  // Read at each use, so a change in the system setting applies without a reload.
  const behavior = () => (reducedMotion.matches ? 'auto' : 'smooth');
  const maxPosition = () => track.scrollWidth - track.clientWidth;

  function update() {
    frame = 0;
    if (horizontal.matches) {
      const position = track.scrollLeft;
      const viewport = track.clientWidth;
      const max = maxPosition();
      current = activeSectionIndex(
        position,
        viewport,
        panels.map((panel) => panel.offsetLeft),
        max,
      );
      for (const { item, panel } of tickSections) item.style.flexGrow = String(panel.offsetWidth);
      if (cursor) {
        const { start, size } = visibleRange(position, viewport, max);
        cursor.style.setProperty('--cursor-start', String(start));
        cursor.style.setProperty('--cursor-size', String(size));
      }
    } else {
      current = activeSectionIndex(
        window.scrollY,
        window.innerHeight,
        panels.map((panel) => panel.offsetTop),
        document.documentElement.scrollHeight - window.innerHeight,
      );
    }
    markCurrent(panels[current].id);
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

  track.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  // Web fonts change the width of the panels when they arrive.
  document.fonts?.ready.then(schedule);

  // Non-passive so a mostly vertical wheel can be turned sideways; anything else is left to the browser.
  track.addEventListener(
    'wheel',
    (e) => {
      if (!horizontal.matches || !shouldHandleWheel(e)) return;
      const left = wheelToHorizontal(e, track.clientWidth);
      if (left === 0) return;
      e.preventDefault();
      // Each wheel event is a small step of its own; animating them would lag behind the wheel.
      track.scrollBy({ left, behavior: 'instant' });
    },
    { passive: false },
  );

  document.addEventListener('keydown', (e) => {
    if (!horizontal.matches || e.defaultPrevented || !shouldHandleKey(e)) return;
    const left = nextScrollPosition(e.key, {
      position: track.scrollLeft,
      viewport: track.clientWidth,
      max: maxPosition(),
      starts: panels.map((panel) => panel.offsetLeft),
      shiftKey: e.shiftKey,
    });
    if (left === null) return;
    e.preventDefault();
    track.scrollTo({ left, behavior: behavior() });
  });

  // Switching between the layouts swaps the scroller, which loses the position, so put the active panel back in view.
  horizontal.addEventListener('change', () => {
    panels[current].scrollIntoView({ behavior: 'instant', block: 'start', inline: 'start' });
    update();
  });

  update();
}
