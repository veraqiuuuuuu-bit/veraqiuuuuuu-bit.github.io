(() => {
  const artWidth = 960;
  const artHeight = 540;
  const pivot = { x: 481, y: 288, depth: 65 };
  const focalLength = 610;
  const { programFor, loadTexture, uploadMesh, bindMesh } = window.portfolioWebGL;

  const rotations = `
    vec3 yaw(vec3 p, float angle) {
      float c = cos(angle), s = sin(angle);
      return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
    }
    vec3 pitch(vec3 p, float angle) {
      float c = cos(angle), s = sin(angle);
      return vec3(p.x, c * p.y + s * p.z, -s * p.y + c * p.z);
    }
  `;

  const vertexSource = `
    attribute vec3 a_position;
    attribute vec2 a_uv;
    uniform vec2 u_head;
    uniform vec2 u_braids;
    uniform vec2 u_wisps;
    uniform mediump vec4 u_frame;
    uniform mediump float u_strandPass;
    varying mediump vec2 v_uv;
    ${rotations}
    vec2 hairFlex(vec2 art) {
      float side = abs(art.x - 481.0);
      float left = (1.0 - smoothstep(342.0, 381.0, art.x)) * smoothstep(329.0, 415.0, art.y);
      float right = smoothstep(583.0, 631.0, art.x) * smoothstep(334.0, 418.0, art.y);
      float ends = max(left, right) * mix(0.28, 1.0, smoothstep(105.0, 252.0, side));
      vec2 flex = u_braids * ends;

      // The two curtain locks bend along the hair side of the cheek outline.
      float taper = smoothstep(319.0, 440.0, art.y);
      float leftEdge = mix(365.0, 392.0, smoothstep(353.0, 428.0, art.y));
      float rightEdge = mix(600.0, 569.0, smoothstep(354.0, 433.0, art.y));
      float leftLock = smoothstep(348.0, 356.0, art.x) * (1.0 - smoothstep(leftEdge - 6.0, leftEdge, art.x));
      float rightLock = smoothstep(rightEdge, rightEdge + 6.0, art.x) * (1.0 - smoothstep(607.0, 620.0, art.x));
      vec2 lockBreeze = u_braids * 0.42 + u_wisps * 0.83;
      flex += lockBreeze * taper * (0.95 * leftLock + rightLock);

      // Fine hairs have a lighter response than the braids. Their roots follow the head.
      if (u_strandPass > 0.5) {
        float crown = (1.0 - smoothstep(135.0, 237.0, art.y)) * (0.43 + 0.37 * smoothstep(40.0, 129.0, side));
        float outer = smoothstep(80.0, 152.0, side) * mix(0.42, 1.0, smoothstep(225.0, 472.0, art.y));
        float direction = sin(art.x * 0.071 + art.y * 0.045);
        vec2 draft = vec2(u_wisps.x + 0.30 * direction * u_wisps.y, u_wisps.y - 0.18 * direction * u_wisps.x);
        flex += draft * max(crown, outer) * (0.82 + 0.18 * direction);
      }
      return flex;
    }
    void main() {
      vec2 art = u_frame.xy + a_uv * u_frame.zw;
      vec2 flex = hairFlex(art);
      vec3 joint = a_position + vec3(flex * (1.0 - a_position.z / ${focalLength}.0), 0.14 * flex.y);
      vec3 point = pitch(yaw(joint, u_head.x), u_head.y);
      float w = 1.0 - point.z / ${focalLength}.0;
      vec2 origin = vec2(${pivot.x}.0 / ${artWidth}.0 * 2.0 - 1.0, 1.0 - ${pivot.y}.0 / ${artHeight}.0 * 2.0);
      vec2 offset = point.xy * vec2(2.0 / ${artWidth}.0, -2.0 / ${artHeight}.0);
      gl_Position = vec4(origin * w + offset, -point.z / 400.0, w);
      v_uv = a_uv;
    }
  `;

  const fragmentSource = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D u_portrait;
    uniform sampler2D u_flyaways;
    uniform vec2 u_eyes;
    uniform mediump float u_strandPass;
    varying mediump vec2 v_uv;
    ${window.portfolioEyes.source}
    void main() {
      vec4 portrait = texture2D(u_portrait, v_uv);
      if (u_strandPass < 0.5) {
        vec4 gaze = gazeLayer(u_portrait, portrait.rgb, v_uv, u_eyes);
        portrait.rgb = mix(portrait.rgb, gaze.rgb, gaze.a);
      }
      float strand = smoothstep(0.29, 0.97, texture2D(u_flyaways, v_uv).r);
      float body = portrait.a * (1.0 - strand);
      // The two alpha passes reassemble the original edge before they move apart.
      float separated = (portrait.a - body) / max(0.0001, 1.0 - body);
      float alpha = mix(body, separated, u_strandPass);
      gl_FragColor = vec4(portrait.rgb * (alpha / max(portrait.a, 0.0001)), alpha);
    }
  `;

  const chainVertexSource = `
    attribute vec3 a_position;
    attribute vec2 a_uv;
    uniform vec2 u_swing;
    varying mediump vec2 v_uv;
    varying mediump vec2 v_art;
    void main() {
      vec2 art = a_position.xy;
      float t = 3.14159265 * art.x / ${artWidth}.0;
      float tier = smoothstep(257.0, 376.0, art.y);
      float swing = u_swing.x * sin(t) * (1.0 + 0.14 * tier);
      float ripple = u_swing.y * sin(2.0 * t) * (0.78 + 0.22 * tier);
      vec2 point = art + vec2(0.15 * u_swing.x * sin(2.0 * t), swing + ripple);
      gl_Position = vec4(point.x / ${artWidth}.0 * 2.0 - 1.0, 1.0 - point.y / ${artHeight}.0 * 2.0, 0.0, 1.0);
      v_art = art;
      v_uv = a_uv;
    }
  `;

  const chainFragmentSource = `
    precision mediump float;
    uniform sampler2D u_chain;
    uniform vec4 u_hover;
    uniform vec4 u_wave;
    varying mediump vec2 v_uv;
    varying mediump vec2 v_art;
    float shine(vec4 light) {
      float falloff = 1.0 - smoothstep(0.0, max(1.0, light.z), distance(v_art, light.xy));
      return falloff * falloff * light.w;
    }
    void main() {
      vec4 link = texture2D(u_chain, v_uv);
      float lit = min(0.89, shine(u_hover) + shine(u_wave));
      link.rgb += (vec3(link.a) - link.rgb) * vec3(1.0, 0.78, 0.46) * lit;
      gl_FragColor = link;
    }
  `;

  function swell(x, y, cx, cy, rx, ry) {
    return Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
  }

  function depthAt(x, y) {
    const skull = 113 * swell(x, y, 480, 268, 132, 176);
    const hair = Math.max(
      55 * swell(x, y, 343, 367, 57, 71),
      55 * swell(x, y, 627, 375, 57, 73),
      43 * swell(x, y, 267, 435, 75, 55),
      42 * swell(x, y, 711, 432, 76, 58),
    );

    const cheeks = 10 * swell(x, y, 415, 346, 37, 38) + 9 * swell(x, y, 542, 345, 38, 37);
    const nose = 25 * swell(x, y, 477, 341, 18, 16) + 12 * swell(x, y, 478, 314, 17, 42);
    const mouth = 11 * swell(x, y, 478, 385, 45, 26);
    const sockets = 8 * swell(x, y, 431, 307, 27, 18) + 8 * swell(x, y, 532, 307, 27, 18);
    return Math.max(skull, hair) + cheeks + nose + mouth - sockets;
  }

  function gridMesh(bounds, columns, rows, positionAt) {
    const [left, top, right, bottom] = bounds;
    const vertices = [];
    const triangles = [];

    for (let row = 0; row <= rows; row += 1) {
      const v = row / rows;
      const y = top + (bottom - top) * v;
      for (let column = 0; column <= columns; column += 1) {
        const u = column / columns;
        const x = left + (right - left) * u;
        vertices.push(...positionAt(x, y), u, v);

        if (row < rows && column < columns) {
          const a = row * (columns + 1) + column;
          const b = a + columns + 1;
          triangles.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    return { vertices: new Float32Array(vertices), triangles: new Uint16Array(triangles) };
  }

  function headPosition(x, y) {
    const z = depthAt(x, y) - pivot.depth;
    // Calibrate the geometry so a straight camera projects to the original pixels.
    const depthScale = 1 - z / focalLength;
    return [(x - pivot.x) * depthScale, (y - pivot.y) * depthScale, z];
  }

  function createCoverScene(cover, reduceMotion) {
    const scene = cover.querySelector('.cover-depth-scene');
    const canvas = scene.querySelector('canvas');
    const textures = window.coverDepthTextures;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!textures || !gl) return null;

    const dynamics = window.createCoverDynamics(artWidth);
    const current = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0 };
    let aim = null;
    let ready = false;
    let frame = 0;
    let lastTime = 0;
    let portrait, chain;
    let hoverLight = null;
    let waveLight = null;
    let lastAudibleYaw = 0;
    let lastAudiblePitch = 0;

    function queue() {
      if (ready && !frame) frame = requestAnimationFrame(draw);
    }

    function resize() {
      const width = Math.min(1920, Math.max(1, Math.round(cover.clientWidth * Math.min(devicePixelRatio, 2))));
      const height = Math.max(1, Math.round(width * artHeight / artWidth));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      queue();
    }

    function setLight(location, light) {
      gl.uniform4f(location, light?.x ?? 0, light?.y ?? 0, light?.radius ?? 1, light?.amount ?? 0);
    }

    function paint() {
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(chain.program);
      bindMesh(gl, chain.mesh);
      gl.uniform2f(chain.swing, dynamics.chain.x, dynamics.chain.y);
      setLight(chain.hover, hoverLight);
      setLight(chain.wave, waveLight);
      gl.drawElements(gl.TRIANGLES, chain.mesh.count, gl.UNSIGNED_SHORT, 0);

      gl.useProgram(portrait.program);
      bindMesh(gl, portrait.mesh);
      gl.uniform2f(portrait.head, current.yaw, current.pitch);
      gl.uniform2f(portrait.eyes, current.eyeYaw, current.eyePitch);
      gl.uniform2f(portrait.braids, dynamics.braids.x, dynamics.braids.y);
      gl.uniform2f(portrait.wisps, dynamics.strands.x, dynamics.strands.y);
      gl.uniform1f(portrait.strands, 0);
      gl.drawElements(gl.TRIANGLES, portrait.mesh.count, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(portrait.strands, 1);
      gl.drawElements(gl.TRIANGLES, portrait.mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    function draw(time) {
      frame = 0;
      if (reduceMotion.matches) {
        dynamics.reset();
        hoverLight = waveLight = null;
        lastTime = 0;
        scene.removeAttribute('data-active');
        return;
      }

      const elapsed = lastTime ? Math.min(42, time - lastTime) : 16;
      const x = aim ? Math.max(-1, Math.min(1, (aim.x - pivot.x) / 282)) : 0;
      const y = aim ? Math.max(-1, Math.min(1, (aim.y - 303) / 178)) : 0;
      const target = { yaw: x * 0.138, pitch: y * 0.084, eyeYaw: x * 0.177, eyePitch: y * 0.103 };
      const headEase = 1 - Math.exp(-elapsed / 139);
      const eyeEase = 1 - Math.exp(-elapsed / 68);
      let moving = false;
      const previousYaw = current.yaw;
      const previousPitch = current.pitch;

      for (const key of Object.keys(current)) {
        const delta = target[key] - current[key];
        current[key] += delta * (key.startsWith('eye') ? eyeEase : headEase);
        if (Math.abs(delta) > 0.001) moving = true;
        else current[key] = target[key];
      }

      const yawStep = current.yaw - previousYaw;
      const pitchStep = current.pitch - previousPitch;
      dynamics.followHead(yawStep, pitchStep);
      const turnSpeed = 1000 * Math.hypot(yawStep, pitchStep) / Math.max(9, elapsed);
      const turnDistance = Math.hypot(current.yaw - lastAudibleYaw, current.pitch - lastAudiblePitch);
      if (aim && turnDistance > 0.063 && turnSpeed > 0.28 && window.portfolioSound?.cue('turn', turnSpeed / 1.1)) {
        lastAudibleYaw = current.yaw;
        lastAudiblePitch = current.pitch;
      } else if (!aim && !moving) {
        lastAudibleYaw = lastAudiblePitch = 0;
      }
      const swing = dynamics.step(elapsed / 1000);
      const active = Boolean(aim || hoverLight || waveLight || moving || swing);
      if (active || scene.hasAttribute('data-active')) paint();
      scene.toggleAttribute('data-active', active);
      lastTime = moving || swing ? time : 0;
      if (moving || swing) queue();
    }

    async function setup() {
      const layers = [...scene.querySelectorAll('img')];
      for (const layer of layers) {
        if (layer.dataset.src) layer.src = layer.dataset.src;
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      const portraitProgram = programFor(gl, vertexSource, fragmentSource);
      const uniform = (name) => gl.getUniformLocation(portraitProgram, name);
      gl.useProgram(portraitProgram);
      portrait = {
        program: portraitProgram,
        mesh: uploadMesh(gl, gridMesh(textures.bounds, 114, 88, headPosition)),
        head: uniform('u_head'),
        eyes: uniform('u_eyes'),
        braids: uniform('u_braids'),
        wisps: uniform('u_wisps'),
        strands: uniform('u_strandPass'),
      };
      gl.uniform1i(uniform('u_portrait'), 0);
      gl.uniform1i(uniform('u_flyaways'), 2);
      const eyes = window.portfolioEyes.bind(gl, portraitProgram, textures, 1);

      const chainProgram = programFor(gl, chainVertexSource, chainFragmentSource);
      gl.useProgram(chainProgram);
      chain = {
        program: chainProgram,
        mesh: uploadMesh(gl, gridMesh(textures.chainBounds, 100, 12, (x, y) => [x, y, 0])),
        swing: gl.getUniformLocation(chainProgram, 'u_swing'),
        hover: gl.getUniformLocation(chainProgram, 'u_hover'),
        wave: gl.getUniformLocation(chainProgram, 'u_wave'),
      };
      gl.uniform1i(gl.getUniformLocation(chainProgram, 'u_chain'), 3);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);

      await Promise.all([
        loadTexture(gl, 0, textures.portrait),
        eyes,
        loadTexture(gl, 2, textures.flyaways),
        loadTexture(gl, 3, textures.chain),
        ...layers.map((layer) => layer.decode()),
      ]);

      ready = true;
      resize();
      new ResizeObserver(resize).observe(cover);
      return true;
    }

    canvas.addEventListener('webglcontextlost', () => {
      ready = false;
      dynamics.reset();
      scene.removeAttribute('data-active');
      cover.querySelector('[data-cover-effect="portrait"]').hidden = true;
      cancelAnimationFrame(frame);
      frame = 0;
    });

    return {
      ready: setup().catch((error) => {
        console.warn('Cover 3D could not initialize.', error);
        return false;
      }),
      get animated() {
        return ready && !reduceMotion.matches;
      },
      lookAt(point) {
        aim = point;
        queue();
      },
      pointer(point, chainProximity) {
        if (!ready || reduceMotion.matches) return;
        dynamics.pointer(point, chainProximity, performance.now());
        queue();
      },
      pluckChain(x) {
        if (!ready || reduceMotion.matches) return;
        dynamics.pluckChain(x);
        queue();
      },
      chainLights(hover, wave) {
        hoverLight = hover;
        waveLight = wave;
        queue();
      },
    };
  }

  window.createCoverScene = createCoverScene;
})();
