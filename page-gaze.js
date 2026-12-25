(() => {
  const { programFor, loadTexture, uploadMesh, bindMesh } = window.portfolioWebGL;
  const vertex = (precision) => `
    attribute vec3 a_position;
    attribute vec2 a_uv;
    uniform vec4 u_frame;
    uniform vec4 u_look;
    uniform vec4 u_eye;
    varying ${precision} vec2 v_surfaceUv;
    varying ${precision} vec2 v_restUv;
    varying ${precision} vec2 v_frameUv;

    void main() {
      vec2 angle = mix(u_look.xy, u_look.zw, u_eye.w);
      float cy = cos(angle.x), sy = sin(angle.x);
      float cp = cos(angle.y), sp = sin(angle.y);
      vec3 yawed = vec3(cy * a_position.x + sy * a_position.z,
                       a_position.y, cy * a_position.z - sy * a_position.x);
      vec3 turned = vec3(yawed.x, cp * yawed.y + sp * yawed.z,
                         cp * yawed.z - sp * yawed.y);
      vec2 artworkPoint = u_eye.xy + turned.xy * u_eye.z;
      v_frameUv = (artworkPoint - u_frame.xy) / u_frame.zw;
      vec2 rest = turned.xy * 0.5 + 0.5;
      v_restUv = vec2((rest.x + u_eye.w) * 0.5, rest.y);
      v_surfaceUv = vec2((a_uv.x + u_eye.w) * 0.5, a_uv.y);
      gl_Position = vec4(2.0 * v_frameUv.x - 1.0, 1.0 - 2.0 * v_frameUv.y, -0.98 * turned.z, 1.0);
    }
  `;
  const fragment = (precision) => `
    precision ${precision} float;
    varying ${precision} vec2 v_surfaceUv;
    varying ${precision} vec2 v_restUv;
    varying ${precision} vec2 v_frameUv;
    uniform sampler2D u_artwork;
    uniform sampler2D u_surface;
    uniform sampler2D u_lighting;
    uniform float u_headroom;

    void main() {
      vec2 lighting = texture2D(u_lighting, v_frameUv).rg;
      if (lighting.r < 0.001) discard;
      vec3 turned = texture2D(u_surface, v_surfaceUv).rgb;
      vec3 straight = texture2D(u_surface, v_restUv).rgb;
      vec3 original = texture2D(u_artwork, v_frameUv).rgb;
      // Composite the change in radiance from the rigid turn over the original
      // photograph. At rest the contribution is zero, and light and eyelid
      // detail remain fixed without sharing a moving texture boundary.
      vec3 color = clamp(original + (turned - straight) * u_headroom * lighting.g, 0.0, 1.0);
      gl_FragColor = vec4(color * lighting.r, lighting.r);
    }
  `;

  function sphereMesh() {
    const slices = 72;
    const stacks = 40;
    const vertices = [];
    const triangles = [];
    const stride = slices + 1;
    for (let row = 0; row <= stacks; row += 1) {
      const latitude = Math.PI * row / stacks;
      const ring = Math.sin(latitude);
      const z = Math.cos(latitude);
      for (let col = 0; col <= slices; col += 1) {
        const longitude = 2 * Math.PI * col / slices;
        const x = ring * Math.cos(longitude);
        const y = ring * Math.sin(longitude);
        vertices.push(x, y, z, (x + 1) * 0.5, (y + 1) * 0.5);
        if (row < stacks && col < slices) {
          const i = row * stride + col;
          triangles.push(i, i + stride, i + 1, i + 1, i + stride, i + stride + 1);
        }
      }
    }
    return { vertices: new Float32Array(vertices), triangles: new Uint16Array(triangles) };
  }

  async function createPageGaze(canvas, assets) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const highPrecision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision;
    const precision = highPrecision ? 'highp' : 'mediump';
    const program = programFor(gl, vertex(precision), fragment(precision));
    gl.useProgram(program);
    const globe = uploadMesh(gl, sphereMesh());
    bindMesh(gl, globe);
    const uniform = (name) => gl.getUniformLocation(program, name);
    const [left, top, right, bottom] = assets.bounds;
    gl.uniform4f(uniform('u_frame'), left, top, right - left, bottom - top);
    gl.uniform1f(uniform('u_headroom'), assets.colorHeadroom);
    const look = uniform('u_look');
    const eyeUniform = uniform('u_eye');
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);

    await Promise.all(['artwork', 'surface', 'lighting'].map((name, unit) => {
      gl.uniform1i(uniform(`u_${name}`), unit);
      return loadTexture(gl, unit, assets[name]);
    }));

    return {
      paint(angles) {
        const scale = Math.min(devicePixelRatio, 2, 1920 / Math.max(1, canvas.clientWidth));
        const width = Math.max(1, Math.round(canvas.clientWidth * scale));
        const height = Math.max(1, Math.round(canvas.clientHeight * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform4fv(look, angles);
        assets.eyes.forEach(({ center: [x, y], radius }, index) => {
          const angle = Math.hypot(angles[index * 2], angles[index * 2 + 1]);
          if (angle < 0.00005) return;
          gl.uniform4f(eyeUniform, x, y, radius, index);
          gl.drawElements(gl.TRIANGLES, globe.count, gl.UNSIGNED_SHORT, 0);
        });
      },
    };
  }

  window.createPageGaze = createPageGaze;
})();
