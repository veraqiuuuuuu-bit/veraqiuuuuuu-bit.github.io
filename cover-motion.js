(() => {
  const cover = document.querySelector('#cover');
  const canvas = cover.querySelector('.cover-chain-motion');
  const context = canvas.getContext('2d');
  if (!context) return;

  const width = 960;
  const height = 540;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const noHover = matchMedia('(hover: none)');
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const portraitButton = cover.querySelector('[data-cover-effect="portrait"]');
  const touchHint = cover.querySelector('[data-cover-effect="demo"]');
  let scene = null;
  let sceneLoading = false;
  let sceneUnavailable = !window.WebGLRenderingContext;
  let queuedPortrait = null;
  let queuedPluck = null;

  // Coordinates follow the visible chain and portrait on the original cover.
  const tracks = [
    [[0, 226], [44, 227], [94, 228], [155, 225], [219, 224], [267, 229], [310, 233], [346, 238]],
    [[0, 417], [41, 410], [86, 399], [135, 388], [179, 377], [221, 365], [248, 361], [279, 358], [312, 354]],
    [[616, 331], [645, 328], [682, 316], [719, 302], [751, 285], [782, 272], [808, 257], [841, 241], [875, 228], [913, 221], [960, 218]],
  ].map(makeTrack);

  const portraitAreas = [
    { x: 482, y: 277, rx: 137, ry: 157 },
    { x: 283, y: 427, rx: 78, ry: 64 },
    { x: 676, y: 426, rx: 81, ry: 56 },
  ];

  let hoveredPoint = null;
  let portraitTimer = 0;
  let hoveredChain = null;
  let visibleChain = null;
  let glowOpacity = 0;
  let wave = null;
  let waveTimer = 0;
  let frame = 0;
  let lastFrame = 0;

  function makeTrack(points) {
    const path = new Path2D();
    path.moveTo(...points[0]);
    let length = 0;
    const segments = points.slice(1).map(([endX, endY], index) => {
      const [x, y] = points[index];
      const dx = endX - x;
      const dy = endY - y;
      const size = Math.hypot(dx, dy);
      const segment = { x, y, dx, dy, size, start: length };
      path.lineTo(endX, endY);
      length += size;
      return segment;
    });
    return { path, segments, length };
  }

  function findChain(point, tolerance) {
    let closest = null;
    let closestDistance = tolerance ** 2;

    for (const track of tracks) {
      for (const segment of track.segments) {
        const { x, y, dx, dy, size, start } = segment;
        const t = clamp(((point.x - x) * dx + (point.y - y) * dy) / size ** 2, 0, 1);
        const distance = (point.x - (x + dx * t)) ** 2 + (point.y - (y + dy * t)) ** 2;
        if (distance < closestDistance) {
          closestDistance = distance;
          closest = { track, offset: start + size * t, distance: Math.sqrt(distance) };
        }
      }
    }
    return closest;
  }

  function coverPoint(event) {
    const rect = cover.getBoundingClientRect();
    const scale = width / rect.width;
    return { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * height / rect.height };
  }

  function targetAt(point, touch) {
    const tolerance = clamp((touch ? 11 : 6) * width / cover.clientWidth, 10, touch ? 29 : 17);
    const chain = findChain(point, tolerance);
    if (chain) return { chain };

    const isPortrait = portraitAreas.some(({ x, y, rx, ry }) => ((point.x - x) / rx) ** 2 + ((point.y - y) / ry) ** 2 <= 1);
    return isPortrait ? { portrait: point } : null;
  }

  async function prepareScene() {
    if (sceneLoading || scene || sceneUnavailable || reduceMotion.matches) return;
    sceneLoading = true;
    if (touchHint) touchHint.textContent = '动效载入中';
    try {
      if (!window.coverDepthTextures) await window.loadPortfolioScript('cover-depth-textures.js');
      if (reduceMotion.matches) return;
      scene = window.createCoverScene?.(cover, reduceMotion);
      if (!(await scene?.ready)) {
        sceneUnavailable = true;
        portraitButton.hidden = true;
        return;
      }

      const box = cover.getBoundingClientRect();
      if (box.bottom > 0 && box.top < innerHeight) {
        setHover(hoveredPoint, hoveredPoint ? targetAt(hoveredPoint, noHover.matches) : null);
        if (queuedPortrait) activatePortrait(queuedPortrait.point, queuedPortrait.duration);
        if (queuedPluck !== null) scene.pluckChain(queuedPluck);
      }
      queuedPortrait = queuedPluck = null;
      requestRender();
    } catch {
      scene = null;
    } finally {
      sceneLoading = false;
      if (touchHint) touchHint.textContent = '轻点互动';
    }
  }

  function activatePortrait(point, duration = 1350) {
    if (sceneUnavailable || reduceMotion.matches) return;
    if (!scene?.animated) {
      queuedPortrait = { point, duration };
      prepareScene();
      return;
    }
    clearTimeout(portraitTimer);
    scene.lookAt(point);
    portraitTimer = setTimeout(() => {
      portraitTimer = 0;
      scene.lookAt(hoveredPoint);
    }, duration);
  }

  function chainLight({ track, offset }, amount, radius) {
    const segment = track.segments.find(({ start, size }) => offset <= start + size) ?? track.segments.at(-1);
    const t = clamp((offset - segment.start) / segment.size, 0, 1);
    const x = segment.x + segment.dx * t;
    const y = segment.y + segment.dy * t;
    return { x, y, amount, radius, track };
  }

  function paintChain({ x, y, amount, radius, track }) {
    const light = context.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, '#fff0b7f2');
    light.addColorStop(0.18, '#ffdc8cb3');
    light.addColorStop(0.58, '#ffc77556');
    light.addColorStop(1, '#ffc77500');

    context.strokeStyle = light;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.globalAlpha = amount * 0.2;
    context.lineWidth = 14;
    context.stroke(track.path);
    context.globalAlpha = amount * 0.76;
    context.lineWidth = 6;
    context.stroke(track.path);
    context.globalAlpha = 1;
  }

  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function render(time) {
    frame = 0;
    context.clearRect(0, 0, width, height);

    const elapsed = lastFrame ? Math.min(time - lastFrame, 50) : 16;
    const smoothing = reduceMotion.matches ? 1 : 1 - Math.exp(-elapsed / 64);
    const targetOpacity = hoveredChain ? 0.75 : 0;
    glowOpacity += (targetOpacity - glowOpacity) * smoothing;
    let needsFrame = Math.abs(glowOpacity - targetOpacity) > 0.008;

    if (hoveredChain) {
      if (visibleChain?.track !== hoveredChain.track) visibleChain = { ...hoveredChain };
      const distance = hoveredChain.offset - visibleChain.offset;
      visibleChain.offset += distance * smoothing;
      needsFrame ||= Math.abs(distance) > 0.4 && !reduceMotion.matches;
    }
    const hover = visibleChain && glowOpacity > 0.008 ? chainLight(visibleChain, glowOpacity, 51) : null;

    let travelling = null;
    if (wave) {
      if (reduceMotion.matches) {
        travelling = chainLight(wave.origin, 0.9, 39);
      } else {
        const progress = clamp((time - wave.start) / 880, 0, 1);
        const offset = wave.origin.offset + wave.distance * (1 - (1 - progress) ** 2);
        if (progress < 1) {
          travelling = chainLight({ track: wave.origin.track, offset }, (1 - progress) ** 0.85, 63);
          needsFrame = true;
        } else wave = null;
      }
    }

    if (scene?.animated) scene.chainLights(hover, travelling);
    else {
      if (hover) paintChain(hover);
      if (travelling) paintChain(travelling);
    }

    lastFrame = needsFrame ? time : 0;
    if (needsFrame) requestRender();
  }

  function activateChain(origin) {
    clearTimeout(waveTimer);
    const trackLength = origin.track.length;
    const destination = origin.offset < trackLength / 2 ? trackLength : 0;
    wave = {
      origin,
      distance: clamp(destination - origin.offset, -230, 230),
      start: performance.now(),
    };
    const pluck = chainLight(origin, 1, 1).x;
    if (scene?.animated) scene.pluckChain(pluck);
    else if (!reduceMotion.matches && !sceneUnavailable) {
      queuedPluck = pluck;
      prepareScene();
    }
    window.portfolioSound?.cue('chain', 1, true);

    if (reduceMotion.matches) {
      waveTimer = setTimeout(() => {
        wave = null;
        requestRender();
      }, 520);
    }
    requestRender();
  }

  function setHover(point, target) {
    const previousPoint = hoveredPoint;
    const enteringChain = target?.chain && (!hoveredChain || target.chain.track !== hoveredChain.track);
    if (point && previousPoint && enteringChain && Math.hypot(point.x - previousPoint.x, point.y - previousPoint.y) > 3.3) {
      window.portfolioSound?.cue('chain', 0.54);
    }
    hoveredPoint = point;
    hoveredChain = target?.chain ?? null;
    if (scene?.animated) {
      const nearby = point ? findChain(point, 74) : null;
      const proximity = nearby ? 0.11 + 0.89 * (1 - nearby.distance / 74) ** 2 : 0.08;
      scene.pointer(point, proximity);
    }
    if (!portraitTimer) scene?.lookAt(hoveredPoint);
    cover.toggleAttribute('data-motion-target', Boolean(hoveredChain || (target?.portrait && scene?.animated)));
    if (hoveredChain || glowOpacity > 0.008) requestRender();
  }

  function resize() {
    canvas.width = Math.min(1920, Math.max(1, Math.round(cover.clientWidth * Math.min(devicePixelRatio, 2))));
    canvas.height = Math.max(1, Math.round(canvas.width * height / width));
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    requestRender();
  }

  cover.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    if (event.target.closest('a')) {
      setHover(null);
      return;
    }
    const point = coverPoint(event);
    prepareScene();
    setHover(point, targetAt(point, false));
  });
  function leaveHover(event) {
    if (event.pointerType !== 'touch') setHover(null);
  }
  cover.addEventListener('pointerleave', leaveHover);
  cover.addEventListener('pointercancel', leaveHover);

  window.watchPortfolioDrag?.(cover, (event) => {
    clearTimeout(portraitTimer);
    portraitTimer = 0;
    const point = coverPoint(event);
    const target = targetAt(point, true);
    if (!scene?.animated && target?.chain) queuedPluck = chainLight(target.chain, 1, 1).x;
    prepareScene();
    setHover(point, target);
  }, () => {
    if (hoveredPoint) activatePortrait(hoveredPoint, 760);
    setHover(null);
  });

  cover.addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    const control = event.target.closest('[data-cover-effect]');
    const effect = control?.dataset.coverEffect;
    let target;
    if (effect === 'demo') {
      target = { portrait: { x: 632, y: 252 }, chain: { track: tracks[2], offset: 169 } };
    } else if (effect === 'portrait') {
      target = { portrait: { x: 632, y: 252 } };
    } else if (effect === 'chain') {
      target = { chain: { track: tracks[0], offset: 190 } };
    } else {
      const point = coverPoint(event);
      const touch = event.pointerType === 'touch' || noHover.matches;
      target = targetAt(point, touch);
      if (touch) {
        const central = Math.hypot(point.x - 481, point.y - 303) < 37;
        target = { ...target, portrait: central ? { x: 536, y: point.y } : point };
      }
    }

    if (target?.portrait) activatePortrait(target.portrait);
    if (target?.chain) activateChain(target.chain);
  });

  reduceMotion.addEventListener('change', () => {
    clearTimeout(waveTimer);
    wave = null;
    queuedPortrait = queuedPluck = null;
    portraitButton.hidden = sceneUnavailable || reduceMotion.matches;
    scene?.lookAt(hoveredPoint);
    requestRender();
  });
  cover.querySelector('.cover-head-model').addEventListener('webglcontextlost', () => {
    sceneUnavailable = true;
    requestRender();
  });
  new ResizeObserver(resize).observe(cover);
  cover.querySelector('[data-cover-effect="chain"]').hidden = false;
  portraitButton.hidden = sceneUnavailable || reduceMotion.matches;
  if (touchHint) touchHint.hidden = false;
  resize();
})();
