(() => {
  const toggle = document.querySelector('#sound-toggle');
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!toggle || !AudioEngine) return;

  const palette = {
    chain: { level: 0.82, interval: 1.06 },
    turn: { level: 0.53, interval: 1.30 },
    badge: { level: 0.63, interval: 1.34 },
    cursor: { level: 0.34, interval: 2.16 },
  };
  const buffers = new Map();
  const previous = new Map();
  let context = null;
  let master = null;
  let physical = null;
  let shimmer = null;
  let lastFoley = -Infinity;
  let enabled = false;
  toggle.hidden = false;

  function reflect() {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.title = enabled ? '关闭互动音效' : '开启互动音效';
    toggle.querySelector('.sound-toggle-label').textContent = enabled ? '音效 开' : '音效 关';
  }

  async function prepare() {
    if (!context) {
      context = new AudioEngine({ latencyHint: 'interactive' });
      master = context.createGain();
      master.gain.value = 0.87;
      master.connect(context.destination);
    }

    // Resume as part of the button's user gesture so local and hosted playback are both opt-in.
    await context.resume();
    if (buffers.size) return;
    if (!window.portfolioSoundClips) await window.loadPortfolioScript('portfolio-sound-clips.js');
    const decoded = await Promise.allSettled(Object.entries(window.portfolioSoundClips).map(async ([name, data]) => {
      const raw = atob(data.slice(data.indexOf(',') + 1));
      const bytes = Uint8Array.from(raw, (character) => character.charCodeAt(0));
      return [name, await context.decodeAudioData(bytes.buffer)];
    }));
    for (const result of decoded) {
      if (result.status === 'fulfilled') buffers.set(...result.value);
    }
  }

  function release(voice) {
    if (!voice || voice.released) return;
    voice.released = true;
    const now = context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, 0.013);
    voice.source.stop(now + 0.072);
  }

  function hush() {
    release(physical);
    release(shimmer);
    physical = null;
    shimmer = null;
  }

  function cue(name, amount = 1, priority = false) {
    if (!enabled || document.hidden || context.state !== 'running' || !buffers.has(name)) return false;
    const now = context.currentTime;
    const settings = palette[name];
    const interval = priority ? Math.min(0.48, settings.interval) : settings.interval;
    if (now - (previous.get(name) ?? -Infinity) < interval) return false;

    const isShimmer = name === 'cursor';
    if (isShimmer && (physical || now - lastFoley < 0.70)) return false;
    if (!isShimmer && physical && !priority) return false;
    if (!isShimmer) {
      release(physical);
      release(shimmer);
      lastFoley = now;
    }

    const source = context.createBufferSource();
    source.buffer = buffers.get(name);
    const gain = context.createGain();
    const strength = 0.70 + 0.30 * Math.max(0, Math.min(1, amount));
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(settings.level * strength, now + 0.014);
    source.connect(gain);
    gain.connect(master);
    const voice = { source, gain, released: false };
    if (isShimmer) shimmer = voice;
    else physical = voice;
    source.onended = () => {
      if (physical === voice) physical = null;
      if (shimmer === voice) shimmer = null;
      source.disconnect();
      gain.disconnect();
    };
    source.start(now);
    previous.set(name, now);
    return true;
  }

  toggle.addEventListener('click', async () => {
    if (enabled) {
      enabled = false;
      hush();
      reflect();
      return;
    }

    toggle.disabled = true;
    try {
      await prepare();
      enabled = buffers.size > 0 && context.state === 'running';
      previous.clear();
      lastFoley = -Infinity;
    } catch {
      enabled = false;
    } finally {
      toggle.disabled = false;
      reflect();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hush();
  });
  reflect();
  window.portfolioSound = { cue };
})();
