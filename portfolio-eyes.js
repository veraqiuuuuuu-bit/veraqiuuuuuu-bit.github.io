(() => {
  const source = `
    uniform mediump vec4 u_frame;
    uniform sampler2D u_eyeClearance;
    uniform float u_clearanceRange;
    uniform vec4 u_eyeCenters;
    uniform vec2 u_eyeRadii;

    float isRightEye(vec2 uv) {
      float x = u_frame.x + uv.x * u_frame.z;
      return step((u_eyeCenters.x + u_eyeCenters.z) * 0.5, x);
    }

    vec4 gazeLayer(sampler2D artwork, vec3 original, vec2 uv, vec2 angles) {
      float clearance = texture2D(u_eyeClearance, uv).r * u_clearanceRange;
      float movement = smoothstep(0.0, 0.022, length(angles));
      if (clearance < 0.02 || movement < 0.001) return vec4(original, 0.0);

      float side = isRightEye(uv);
      vec2 center = mix(u_eyeCenters.xy, u_eyeCenters.zw, side);
      float radius = mix(u_eyeRadii.x, u_eyeRadii.y, side);
      vec2 point = u_frame.xy + uv * u_frame.zw;
      vec2 delta = point - center;
      float z = sqrt(max(1.0, radius * radius - dot(delta, delta)));
      float cx = cos(-angles.x), sx = sin(-angles.x);
      float cy = cos(-angles.y), sy = sin(-angles.y);
      float vertical = cy * delta.y + sy * z;
      float depth = -sy * delta.y + cy * z;
      vec2 lens = vec2(cx * delta.x + sx * depth, vertical);
      vec2 offset = lens - delta;

      // The spherical lookup stays inside the photographed eye. Its motion goes
      // smoothly to zero at the lashes, so the existing lid shadow stays attached.
      float reach = 0.92 * clearance;
      float softness = max(0.8, radius * 0.028);
      float travel = reach / sqrt(reach * reach + dot(offset, offset) + softness * softness);
      float holdCorners = 1.0 - smoothstep(radius * 0.56, radius * 0.98, length(delta));
      vec2 lensUv = uv + offset * travel * holdCorners / u_frame.zw;
      float feather = smoothstep(0.0, softness, clearance);
      return vec4(texture2D(artwork, lensUv).rgb, feather * movement);
    }
  `;

  function bind(gl, program, artwork, unit) {
    const { loadTexture } = window.portfolioWebGL;
    const location = (name) => gl.getUniformLocation(program, name);
    const [left, top, right, bottom] = artwork.bounds;
    gl.uniform4f(location('u_frame'), left, top, right - left, bottom - top);
    gl.uniform4fv(location('u_eyeCenters'), artwork.eyes.centers);
    gl.uniform2fv(location('u_eyeRadii'), artwork.eyes.radii);
    gl.uniform1f(location('u_clearanceRange'), artwork.eyes.clearanceRange);
    gl.uniform1i(location('u_eyeClearance'), unit);
    return loadTexture(gl, unit, artwork.eyes.clearance);
  }

  window.portfolioEyes = { source, bind };
})();
