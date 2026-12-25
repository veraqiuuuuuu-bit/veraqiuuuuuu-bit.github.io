(() => {
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function spring(frequency, damping, speedLimit) {
    const omega = 2 * Math.PI * frequency;
    const decay = damping * omega;
    const frequencyDamped = Math.sqrt(omega * omega - decay * decay);
    const state = { x: 0, y: 0, vx: 0, vy: 0 };

    return {
      state,
      kick(x, y) {
        state.vx = clamp(state.vx + x, -speedLimit, speedLimit);
        state.vy = clamp(state.vy + y, -speedLimit, speedLimit);
      },
      step(seconds) {
        if (state.x === 0 && state.y === 0 && state.vx === 0 && state.vy === 0) return false;
        const envelope = Math.exp(-decay * seconds);
        const cos = Math.cos(frequencyDamped * seconds);
        const sin = Math.sin(frequencyDamped * seconds);
        for (const axis of ['x', 'y']) {
          const speed = `v${axis}`;
          const position = state[axis];
          const slope = (state[speed] + decay * position) / frequencyDamped;
          const next = envelope * (position * cos + slope * sin);
          const velocity = envelope * frequencyDamped * (-position * sin + slope * cos) - decay * next;
          state[axis] = next;
          state[speed] = velocity;
        }
        if (Math.hypot(state.x, state.y) > 0.025 || Math.hypot(state.vx, state.vy) > 0.24) return true;
        this.reset();
        return false;
      },
      reset() {
        state.x = state.y = state.vx = state.vy = 0;
      },
    };
  }

  function createCoverDynamics(width) {
    const braids = spring(1.52, 0.53, 123);
    const strands = spring(2.38, 0.46, 176);
    const chain = spring(1.36, 0.48, 72);
    let previous = null;

    function exciteChain(x, force) {
      const position = Math.PI * clamp(x / width, 0, 1);
      chain.kick(force * Math.sin(position), force * 0.73 * Math.sin(2 * position));
    }

    return {
      braids: braids.state,
      strands: strands.state,
      chain: chain.state,
      pointer(point, chainProximity, time) {
        if (point && previous) {
          const age = time - previous.time;
          const recent = age > 140 ? 0.35 : 1;
          const x = clamp(point.x - previous.x, -64, 64) * recent;
          const y = clamp(point.y - previous.y, -64, 64) * recent;
          const air = 1 - 0.74 * clamp(Math.hypot((point.x - 480) / 410, (point.y - 345) / 260), 0, 1);
          braids.kick(x * 0.53 * air, y * 0.43 * air);
          strands.kick(x * 1.23 * air, y * 0.99 * air);

          // A pass close to the chain excites its two anchored swing modes.
          const along = Math.abs(x) * Math.sin(point.x * 0.014 + 0.7);
          const force = clamp(y * 1.6 + along * 0.73, -33, 33) * chainProximity;
          exciteChain(point.x, force);
        }
        previous = point ? { x: point.x, y: point.y, time } : null;
      },
      followHead(yawStep, pitchStep) {
        braids.kick(-yawStep * 519, -pitchStep * 410);
        strands.kick(-yawStep * 681, -pitchStep * 532);
      },
      pluckChain(x) {
        exciteChain(x, 48);
      },
      step(seconds) {
        const heavyMoving = braids.step(seconds);
        const fineMoving = strands.step(seconds);
        const chainMoving = chain.step(seconds);
        return heavyMoving || fineMoving || chainMoving;
      },
      reset() {
        previous = null;
        braids.reset();
        strands.reset();
        chain.reset();
      },
    };
  }

  window.createPortfolioSpring = spring;
  window.createCoverDynamics = createCoverDynamics;
})();
