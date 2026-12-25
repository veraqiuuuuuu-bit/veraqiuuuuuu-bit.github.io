(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const passive = { passive: true };

  window.watchPortfolioDrag = (surface, move, end, canStart = () => true) => {
    let origin = null;
    let dragging = false;
    let ignoreClick = false;

    surface.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary) return;
      origin = null;
      dragging = ignoreClick = false;
      if (event.pointerType === 'touch' && !reduceMotion.matches &&
          !event.target.closest('a, button') && canStart(event)) origin = event;
    }, passive);

    surface.addEventListener('pointermove', (event) => {
      if (origin?.pointerId !== event.pointerId) return;
      if (!dragging) {
        const horizontal = Math.abs(event.clientX - origin.clientX);
        const vertical = Math.abs(event.clientY - origin.clientY);
        if (vertical >= 9 && vertical > horizontal) {
          origin = null;
          return;
        }
        if (horizontal < 9 || horizontal < vertical * 1.2) return;
        dragging = true;
        move(origin);
      }
      window.showPortfolioTouchLight?.(event);
      move(event);
    }, passive);

    function release(event) {
      if (origin?.pointerId !== event.pointerId) return;
      origin = null;
      if (!dragging) return;
      dragging = false;
      ignoreClick = event.type === 'pointerup';
      end();
    }

    surface.addEventListener('pointerup', release, passive);
    surface.addEventListener('pointercancel', release, passive);
    surface.addEventListener('click', (event) => {
      if (!ignoreClick || event.detail === 0) return;
      ignoreClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true });
  };
})();
