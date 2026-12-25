(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const noHover = matchMedia('(hover: none)');
  const width = 960;
  const height = 540;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function isTouchClick(event) {
    return event.pointerType === 'touch' || (!event.pointerType && noHover.matches);
  }

  function atPointer(section, event) {
    const box = section.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * width, y: (event.clientY - box.top) / box.height * height };
  }

  function addStage(section, className) {
    const layer = document.createElement('div');
    layer.className = `page-effects ${className}`;
    layer.setAttribute('aria-hidden', 'true');
    section.append(layer);
    return layer;
  }

  function position(element, [left, top, right, bottom]) {
    element.style.left = `${100 * left / width}%`;
    element.style.top = `${100 * top / height}%`;
    element.style.width = `${100 * (right - left) / width}%`;
    element.style.height = `${100 * (bottom - top) / height}%`;
  }

  function picture(parent, part, className = '') {
    const image = new Image();
    image.src = part.src;
    image.alt = '';
    image.decoding = 'async';
    image.className = `effect-piece ${className}`;
    position(image, part.bounds);
    parent.append(image);
    return image;
  }

  function canvasAt(parent, bounds, className) {
    const canvas = document.createElement('canvas');
    canvas.className = `effect-piece ${className}`;
    position(canvas, bounds);
    parent.append(canvas);
    return canvas;
  }

  function loadOnInteraction(section, artwork, install) {
    const listeners = new AbortController();
    const options = { signal: listeners.signal, passive: true };
    let loading = false;
    let retryAt = 0;
    let previousMove = null;
    let pending = null;
    let handler = null;
    let dragReleased = false;
    const onBadge = (event) => {
      const { x, y } = atPointer(section, event);
      return x < 365 && y < 456;
    };

    async function receive(type, event) {
      if (handler) {
        handler[type]?.(event);
        return;
      }

      if (type === 'dragend') {
        dragReleased = true;
        return;
      }
      dragReleased = false;
      if (type !== pending?.type) previousMove = null;
      else if (type === 'dragmove') previousMove ??= pending;
      else if (type === 'pointermove') previousMove = pending;
      pending = { type, event };
      if (loading || performance.now() < retryAt) return;
      loading = true;

      try {
        if (!window.pageInteractionTextures?.[artwork]) {
          await window.loadPortfolioScript(`page-${artwork}-textures.js`);
        }
        handler = install(section, window.pageInteractionTextures[artwork]) ?? {};
        listeners.abort();
        const box = section.getBoundingClientRect();
        if (box.bottom <= 0 || box.top >= innerHeight) return;
        for (const input of [previousMove, pending]) {
          if (input) handler[input.type]?.(input.event);
        }
        if (dragReleased) handler.dragend?.();
      } catch {
        retryAt = performance.now() + 2500;
      } finally {
        loading = false;
        previousMove = pending = null;
      }
    }

    function begin(event) {
      if (event.type === 'pointermove' && event.pointerType === 'touch') return;
      if (event.type === 'focusin' && !event.target.closest('[data-folder]:focus-visible')) return;
      if (event.type === 'click') {
        if (!isTouchClick(event) || event.target.closest('a') || reduceMotion.matches) return;
        if (artwork === 'about' && !onBadge(event)) return;
      }
      receive(event.type, event);
    }

    function discardHover() {
      if (pending?.type === 'pointermove') previousMove = pending = null;
    }

    section.addEventListener('pointermove', begin, options);
    section.addEventListener('pointerleave', discardHover, options);
    section.addEventListener('pointercancel', discardHover, options);
    section.addEventListener('click', begin, options);
    if (artwork === 'contents') {
      section.addEventListener('focusin', begin, options);
      section.addEventListener('focusout', () => {
        if (pending?.type === 'focusin') pending = null;
      }, options);
    }
    window.watchPortfolioDrag?.(section, (event) => receive('dragmove', event),
      () => receive('dragend'), artwork === 'about' ? onBadge : undefined);
  }

  function installBadge(section, art) {
    const stage = addStage(section, 'about-effects');
    const plate = picture(stage, art.plate);
    const badge = picture(stage, art.badge, 'about-badge');
    const strap = new Image();
    strap.src = art.lanyard.src;
    const [left, top, right, bottom] = art.lanyard.bounds;
    const padding = 18;
    const ribbon = canvasAt(stage, [left - padding, top, right + padding, bottom + 9], 'about-lanyard');
    const ctx = ribbon.getContext('2d');
    if (!ctx) return;
    ribbon.width = Math.round((right - left + 2 * padding) * 2);
    ribbon.height = Math.round((bottom - top + 9) * 2);
    const stars = picture(stage, art.stars, 'about-stars');
    const [starLeft, starTop, starRight, starBottom] = art.stars.bounds;
    const [badgeLeft, badgeTop, badgeRight, badgeBottom] = art.badge.bounds;
    badge.style.transformOrigin = `${((194 - badgeLeft) / (badgeRight - badgeLeft)) * 100}% ${((25 - badgeTop) / (badgeBottom - badgeTop)) * 100}%`;

    const card = window.createPortfolioSpring(1.19, 0.49, 105);
    const ribbonBend = window.createPortfolioSpring(2.13, 0.52, 71);
    let previous = null;
    let starTarget = 0;
    let starGlow = 0;
    let starTap = false;
    let starTimer = 0;
    let frame = 0;
    let lastTime = 0;
    let ready = false;

    function schedule() {
      if (ready && !frame) frame = requestAnimationFrame(draw);
    }

    function paintStrap(x, y, breeze) {
      ctx.clearRect(0, 0, ribbon.width, ribbon.height);
      const rows = strap.naturalHeight;
      function lower(row) { return row + 2 * y * (row / rows) ** 2; }

      for (let row = 0; row < rows; row += 1) {
        const t = row / rows;
        const blend = t * t * (3 - 2 * t);
        const offset = x * blend + breeze * Math.sin(Math.PI * t);
        ctx.drawImage(strap, 0, row, strap.naturalWidth, 1,
          2 * (padding + offset), lower(row), strap.naturalWidth, Math.max(0.4, lower(row + 1) - lower(row)));
      }
    }

    function draw(time) {
      frame = 0;
      if (starTap) {
        starTap = false;
        clearTimeout(starTimer);
        starTimer = setTimeout(leave, 650);
      }
      const seconds = lastTime ? Math.min(0.045, (time - lastTime) / 1000) : 0.016;
      const reduced = reduceMotion.matches;
      if (reduced) {
        card.reset();
        ribbonBend.reset();
      }
      const cardMoving = card.step(seconds);
      const strapMoving = ribbonBend.step(seconds);
      const starEase = reduced ? 1 : 1 - Math.exp(-seconds / 0.115);
      starGlow += (starTarget - starGlow) * starEase;
      const luminous = Math.abs(starTarget - starGlow) > 0.007;
      if (!luminous) starGlow = starTarget;

      const active = cardMoving || strapMoving || starGlow > 0;
      if (active || stage.hasAttribute('data-active')) {
        const scale = section.clientWidth / width;
        const x = card.state.x * 0.65;
        const y = card.state.y * 0.36;
        const angle = clamp(-card.state.x * 0.54 + 0.13 * card.state.y, -3.8, 3.8);
        badge.style.transform = `translate3d(${x * scale}px, ${y * scale}px, 0) rotate(${angle}deg)`;
        paintStrap(x, y, ribbonBend.state.x * 0.59);
        stars.style.setProperty('--star-light', 1 + starGlow * 0.22);
        stars.style.setProperty('--star-radius', `${starGlow * 7 * scale}px`);
        stars.style.setProperty('--star-angle', `${reduced ? 0 : starGlow * 2.7}deg`);
      }
      stage.toggleAttribute('data-active', active);
      const moving = cardMoving || strapMoving || luminous;
      lastTime = moving ? time : 0;
      if (moving) schedule();
    }

    function starInfluence(point) {
      const starDistance = Math.hypot((point.x - 62) / 115, (point.y - 267) / 103);
      return (1 - clamp(starDistance, 0, 1)) ** 0.8;
    }

    function breeze(point) {
      clearTimeout(starTimer);
      starTap = false;
      starTarget = starInfluence(point);
      const stamp = performance.now();
      if (previous && !reduceMotion.matches) {
        const recent = stamp - previous.stamp < 145 ? 1 : 0.37;
        const x = clamp(point.x - previous.x, -68, 68) * recent;
        const y = clamp(point.y - previous.y, -71, 71) * recent;
        const weight = 0.27 + 0.73 * (1 - clamp(Math.hypot((point.x - 200) / 484, (point.y - 229) / 413), 0, 1));
        card.kick((x * 0.81 + y * 0.14) * weight, y * 0.4 * weight);
        ribbonBend.kick((x * 0.62 + y * 0.24) * weight, 0);
        const speed = Math.hypot(card.state.vx, card.state.vy);
        if (point.x < 435 && point.y < 456 && speed > 39) window.portfolioSound?.cue('badge', speed / 85);
      }
      previous = { ...point, stamp };
      schedule();
    }

    function leave() {
      clearTimeout(starTimer);
      starTap = false;
      previous = null;
      starTarget = 0;
      schedule();
    }

    function pointermove(event) {
      if (event.pointerType !== 'touch') breeze(atPointer(section, event));
    }

    function dragmove(event) {
      breeze(atPointer(section, event));
    }

    function click(event) {
      if (!isTouchClick(event) || reduceMotion.matches) return;
      const point = atPointer(section, event);
      if (point.x < 365 && point.y < 456) {
        const touchesStars = point.x >= starLeft - 8 && point.x <= starRight + 8 &&
          point.y >= starTop - 8 && point.y <= starBottom + 8;
        if (touchesStars) {
          starTarget = Math.max(0.76, starInfluence(point));
          starTap = true;
        } else {
          card.kick(point.x < 200 ? -44 : 44, 16);
          ribbonBend.kick(point.x < 200 ? -25 : 25, 0);
          window.portfolioSound?.cue('badge', 0.72);
        }
        schedule();
      }
    }

    section.addEventListener('pointermove', pointermove);
    section.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') leave(); });
    section.addEventListener('click', click);
    reduceMotion.addEventListener('change', schedule);
    new ResizeObserver(schedule).observe(section);
    Promise.all([plate, badge, strap, stars].map((layer) => layer.decode())).then(() => {
      ready = true;
      schedule();
    }).catch(() => stage.removeAttribute('data-active'));
    return { pointermove, click, dragmove, dragend: leave };
  }

  function installWatchingEyes(section, art) {
    const stage = addStage(section, 'gaze-effects');
    const plate = picture(stage, art.plate);
    const lens = canvasAt(stage, art.gaze.bounds, 'page-eye-canvas');
    const type = picture(stage, art.type);
    const folders = new Map(Object.entries(art.folders ?? {}).map(([key, part]) => {
      const folder = picture(stage, part, 'folder-art');
      folder.dataset.folderArt = key;
      return [key, folder];
    }));
    const eyes = art.gaze.eyes;
    const angles = new Float32Array(4);
    let baseReady = false;
    let renderer = null;
    let loading = false;
    let attempted = false;
    let aim = null;
    let hovered = null;
    let focused = null;
    let tapPending = false;
    let hold = 0;
    let frame = 0;
    let lastTime = 0;

    function schedule() {
      if (baseReady && !frame) frame = requestAnimationFrame(draw);
    }

    function prepare() {
      if (attempted || loading || reduceMotion.matches) return;
      loading = true;
      window.createPageGaze(lens, art.gaze).then((result) => {
        renderer = result;
        attempted = true;
        loading = false;
        schedule();
      }).catch((error) => {
        console.warn(`Artwork eyes could not initialize in ${section.id}.`, error);
        attempted = true;
        loading = false;
        schedule();
      });
    }

    function draw(time) {
      frame = 0;
      const reduced = reduceMotion.matches;
      const point = reduced ? null : aim;
      const elapsed = lastTime ? Math.min(time - lastTime, 47) : 16;
      const ease = reduced ? 1 : 1 - Math.exp(-elapsed / 90);
      let moving = false;
      for (const [index, { center: [cx, cy] }] of eyes.entries()) {
        const start = index * 2;
        const bearing = point ? Math.atan2(point.x - cx, 1160) - Math.atan2(480 - cx, 1160) : 0;
        const yaw = 0.034 * Math.tanh(bearing / 0.175);
        const pitch = point ? 0.024 * Math.tanh((point.y - cy) / 160) : 0;
        const beforeYaw = yaw - angles[start];
        const beforePitch = pitch - angles[start + 1];
        angles[start] = Math.abs(beforeYaw) > 0.00065 ? angles[start] + beforeYaw * ease : yaw;
        angles[start + 1] = Math.abs(beforePitch) > 0.00065 ? angles[start + 1] + beforePitch * ease : pitch;
        moving ||= !reduced && Math.hypot(beforeYaw, beforePitch) > 0.00088;
      }

      const elevated = hovered ?? focused;
      for (const [name, folder] of folders) folder.toggleAttribute('data-lifted', name === elevated);
      const show = Boolean((renderer && !reduced && (point || moving)) || (folders.size && elevated));
      if (tapPending && (renderer || attempted) && point) {
        tapPending = false;
        hold = setTimeout(leave, 1120);
      }
      if (renderer && (show || stage.hasAttribute('data-active'))) renderer.paint(angles);
      stage.toggleAttribute('data-active', show);
      lastTime = moving ? time : 0;
      if (moving && renderer) schedule();
    }

    function leave() {
      aim = null;
      hovered = null;
      tapPending = false;
      clearTimeout(hold);
      schedule();
    }

    function pointermove(event) {
      if (event.pointerType === 'touch') return;
      clearTimeout(hold);
      tapPending = false;
      aim = atPointer(section, event);
      hovered = event.target.closest('[data-folder]')?.dataset.folder ?? null;
      prepare();
      schedule();
    }

    function focusin(event) {
      focused = event.target.closest('[data-folder]')?.dataset.folder ?? null;
      schedule();
    }

    function dragmove(event) {
      clearTimeout(hold);
      tapPending = false;
      aim = atPointer(section, event);
      prepare();
      schedule();
    }

    function dragend() {
      if (!aim) return;
      tapPending = true;
      schedule();
    }

    function click(event) {
      if (!isTouchClick(event) || event.target.closest('a') || reduceMotion.matches) return;
      dragmove(event);
      dragend();
    }

    section.addEventListener('pointermove', pointermove);
    section.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') leave(); });
    section.addEventListener('focusin', focusin);
    section.addEventListener('focusout', (event) => {
      focused = event.relatedTarget?.closest('[data-folder]')?.dataset.folder ?? null;
      schedule();
    });
    section.addEventListener('click', click);
    lens.addEventListener('webglcontextlost', () => {
      renderer = null;
      schedule();
    });
    reduceMotion.addEventListener('change', () => {
      if (aim) prepare();
      schedule();
    });
    new ResizeObserver(schedule).observe(section);
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) leave();
    }).observe(section);
    Promise.all([plate, type, ...folders.values()].map((layer) => layer.decode())).then(() => {
      baseReady = true;
      schedule();
    }).catch(() => stage.removeAttribute('data-active'));
    return { pointermove, click, focusin, dragmove, dragend };
  }

  function installCursorLight() {
    const halo = document.createElement('div');
    halo.className = 'cursor-light';
    halo.setAttribute('aria-hidden', 'true');
    document.body.append(halo);
    let frame = 0;
    let lastMove = -Infinity;
    let aim = null;
    let x = 0;
    let y = 0;
    let travel = 0;
    let playedStroke = false;

    function draw(time) {
      frame = 0;
      if (!aim || reduceMotion.matches) {
        halo.style.opacity = '0';
        return;
      }
      const age = time - lastMove;
      x += (aim.x - x) * 0.28;
      y += (aim.y - y) * 0.28;
      const shine = 0.65 * clamp(1 - Math.max(0, age - 65) / 415, 0, 1) ** 1.4;
      halo.style.transform = `translate3d(${x - 68}px, ${y - 68}px, 0)`;
      halo.style.opacity = String(shine);
      if (shine > 0.005) frame = requestAnimationFrame(draw);
    }

    function illuminate(event, touch = false) {
      if (reduceMotion.matches || event.target.closest('#sound-toggle')) return;
      const now = performance.now();
      const changedInput = touch !== halo.hasAttribute('data-touch');
      if (changedInput || now - lastMove > 190) {
        travel = 0;
        playedStroke = false;
      } else if (aim && !playedStroke) {
        travel += Math.hypot(event.clientX - aim.x, event.clientY - aim.y);
        if (travel > 65) {
          window.portfolioSound?.cue('cursor', 0.7);
          playedStroke = true;
        }
      }
      aim = { x: event.clientX, y: event.clientY };
      if (changedInput || now - lastMove > 470 || event.type === 'click') {
        x = aim.x;
        y = aim.y;
      }
      halo.toggleAttribute('data-touch', touch);
      lastMove = now;
      if (!frame) frame = requestAnimationFrame(draw);
    }

    window.showPortfolioTouchLight = (event) => illuminate(event, true);
    document.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') illuminate(event);
    }, { passive: true });
    document.addEventListener('click', (event) => {
      if (event.detail && isTouchClick(event) && !event.target.closest('a') &&
          event.target.closest('#cover, #about, #contents, #thanks')) illuminate(event, true);
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { lastMove = performance.now() - 240; });
  }

  loadOnInteraction(document.querySelector('#about'), 'about', installBadge);
  loadOnInteraction(document.querySelector('#contents'), 'contents', installWatchingEyes);
  loadOnInteraction(document.querySelector('#thanks'), 'thanks', installWatchingEyes);
  installCursorLight();
})();
