// Source: the thread, node, dust and grade shaders of the landing page's film (MotionForge
// experiments/windows/showcase/film.mjs, private, commit ee4e494), adapted for Loopweft. The film
// blended 32 or more passes a frame; these draw one, so each thread is a flat ribbon that faces the camera, smooths its own edges, never gets
// thinner than a pixel (it fades instead, so nothing shimmers) and softens by itself when out of focus. Every link
// is drawn by one call, from a texture of the links' state.
//
// Every pow() here takes a clamped base: a slightly negative one gives an invalid pixel, which the glow would
// spread into a black flash.

import { QUESTION_DOT_Y, QUESTION_HOOK, RING_R } from '@loopweft/layout';

/** Reads a link's state (see LINK_TEXELS in scene.ts) and bends its thread. */
const LINK = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uLinks;
uniform float uDetail, uTime;
in float aLink;
vec4 link(int k) { return texelFetch(uLinks, ivec2(k, int(aLink + .5)), 0); }
vec3 bend(vec3 a, vec3 c, vec3 b, float t) { float u = 1. - t; return u * u * a + 2. * u * t * c + t * t * b; }
vec3 along(vec3 a, vec3 c, vec3 b, float t) { return 2. * (1. - t) * (c - a) + 2. * t * (b - c); }
`;

/** How light fades with distance behind the subject. */
const FOG = /* glsl */ `float fog(float depth, float focus) { return exp(-max(0., depth / focus - 1.03) * 1.9); }`;

export const THREAD_VS = /* glsl */ `${LINK}
${FOG}
uniform float uPixels, uFocus, uAperture, uStrands, uMinPx;
in float aStrand;
out vec2 vAt;
flat out vec3 vBase, vTone;
flat out vec4 vA, vB, vC;
out float vGain, vKey;
const float TAU = 6.2831853;
void main() {
  vec4 l0 = link(0), l1 = link(1), l2 = link(2), l3 = link(3), l4 = link(4), l5 = link(5), l6 = link(6);
  float len = l0.w, lit = l4.x, t = position.x;
  // Strands beyond this step's number thin out rather than vanish.
  float share = aStrand < 0. ? 1. : lit * clamp(uStrands - aStrand, 0., 1.);
  if (share <= 0. || (l1.w <= 0. && l3.w <= 0. && l5.y <= 0.)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // Strand k sits at the k-th place of an even spread, so the first few already fill the thread.
  float i = mod(aStrand * 9., 22.), j = i * 2.399963;
  float ring = .25 + .75 * sqrt((i + .5) / 22.);
  vec3 p[2];
  float key = 0.;
  for (int s = 0; s < 2; s++) {
    float q = clamp(t + (s == 0 ? -.006 : .006), 0., 1.);
    vec3 c = bend(l0.xyz, l1.xyz, l2.xyz, q);
    if (aStrand >= 0.) {
      vec3 d = normalize(along(l0.xyz, l1.xyz, l2.xyz, q)), x = normalize(cross(d, vec3(0., 0., 1.))), y = cross(x, d);
      float turn = j + q * len / uDetail * (1.1 + .9 * sin(j * 1.7)) + uTime * .12;
      float r = l4.y * lit * ring * (1. + .35 * sin(q * len / uDetail * 1.6 + j * 3.)) * pow(max(0., sin(3.14159265 * q)), .45);
      vec3 n = cos(turn) * x + sin(turn) * y;
      c += n * r;
      key = pow(max(0., dot(n, normalize(vec3(-.35, .8, .5)))), 1.4);
    }
    p[s] = (viewMatrix * vec4(c, 1.)).xyz;
  }
  vec3 mid = .5 * (p[0] + p[1]);
  float depth = max(.05, -mid.z);
  // The ribbon runs along the thread as the lens sees it.
  vec2 a = p[0].xy / max(.05, -p[0].z), b = p[1].xy / max(.05, -p[1].z), dir = b - a;
  dir = length(dir) > 1e-7 ? normalize(dir) : vec2(1., 0.);
  float px = l4.z * uPixels / depth, blur = uAperture * uPixels * abs(1. / depth - 1. / uFocus);
  float wide = sqrt(max(px, uMinPx) * max(px, uMinPx) + blur * blur);
  mid.xy += vec2(-dir.y, dir.x) * position.y * wide * 1.9 * depth / uPixels;
  gl_Position = projectionMatrix * vec4(mid, 1.);
  vAt = vec2(t, position.y * 1.9);
  vBase = l3.rgb; vTone = l6.rgb;
  vA = vec4(len, l2.w, l3.w, l4.w);
  vB = vec4(l5.xyz, l1.w);
  vC = vec4(aStrand, lit, 0., 0.);
  vGain = share * (px / wide) * fog(depth, uFocus) * (aStrand < 0. ? 1. - .55 * lit : pow(22. / uStrands, .6));
  vKey = aStrand < 0. ? .35 : key;
}`;

export const THREAD_FS = /* glsl */ `
precision highp float;
uniform float uDetail;
in vec2 vAt;
flat in vec3 vBase, vTone;
flat in vec4 vA, vB, vC;
in float vGain, vKey;
out vec4 colour;
// The pattern of a dashed (0) or dotted (1) line; whole repeats, so both ends look alike.
float pattern(float t, float len, float dotted) {
  float n = max(2., floor(len / mix(.25, .11, dotted) + .5)), q = fract(t * n), soft = max(.04, fwidth(t * n));
  float on = mix(.62, .34, dotted);
  return smoothstep(0., soft, q) * smoothstep(on + soft, on, q);
}
void main() {
  float t = vAt.x, len = vA.x, head = vA.y, before = vA.z, dashed = vA.w;
  float body = exp(-vAt.y * vAt.y * 1.25);
  float gap = mix(1., pattern(t, len, vB.z), dashed);
  vec3 deep = vBase * vBase, base = deep * (.34 + .62 * vKey) + vBase * .2;
  // Ahead of a link that is tracing itself in, its faint line from the step before still shows.
  float drawn = head >= 1. ? 1. : smoothstep(head + .004, head - .004, t);
  vec3 col = base * (vC.x < 0. ? mix(before, vB.w * gap, drawn) : vB.w * gap * drawn);
  float tip = head < 1. && head > 0. ? exp(-pow(abs(head - t) * len / uDetail, 2.) * 20.) * drawn : 0.;
  col += mix(vBase, vec3(1.), .5) * tip * 1.3 * (vC.x < 0. ? 1. : gap);
  // A pulse: a bright front in the pulse's own colour, and a tail behind it.
  float d = (t - vB.x) * len / uDetail;
  float front = exp(-d * d * (d > 0. ? 60. : 30.)), wave = max(front, d > 0. ? 0. : exp(-d * d * 1.2) * .8);
  col *= 1. - .85 * min(1., wave * vB.y);
  col += (vTone * vTone * .85 * wave + mix(vTone, vec3(1.), .5) * front * .35) * vB.y * drawn * mix(.3, 1., gap) * (vC.x < 0. ? mix(3., .6, vC.y) : 1.);
  colour = vec4(max(col, 0.) * body * vGain, 1.);
}`;

/** A link's end: an arrowhead (+) or a bar (−). `uIsBar` says which this mesh draws. */
export const TIP_VS = /* glsl */ `${LINK}
${FOG}
uniform float uFocus, uIsBar;
out vec3 vN, vP;
flat out vec3 vBase;
flat out float vGain;
void main() {
  vec4 l0 = link(0), l1 = link(1), l2 = link(2), l3 = link(3), l5 = link(5), l6 = link(6), l7 = link(7);
  if (abs(l6.w - uIsBar) > .5 || l5.w * l1.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // Held nearly in the map's own plane, so it always points: seen end on, an arrowhead is only a dot.
  vec3 d = along(l0.xyz, l1.xyz, l2.xyz, 1.);
  d = normalize(vec3(d.xy, clamp(d.z, -.25 * length(d.xy), .25 * length(d.xy))));
  vec3 x = normalize(cross(d, vec3(0., 0., 1.))), z = cross(x, d);
  // The tip stays where the flat map puts it; a larger head grows back along the link.
  vec3 tip = l2.xyz + d * l7.y;
  vec3 c = tip + x * position.x * l7.x + d * position.y * l7.x + z * position.z * l7.x;
  vec4 p = viewMatrix * vec4(c, 1.);
  vN = mat3(viewMatrix) * (x * normal.x + d * normal.y + z * normal.z);
  vP = p.xyz; vBase = l3.rgb; vGain = l1.w * l5.w * l7.z * fog(-p.z, uFocus);
  gl_Position = projectionMatrix * p;
}`;

export const TIP_FS = /* glsl */ `
precision highp float;
in vec3 vN, vP;
flat in vec3 vBase;
flat in float vGain;
out vec4 colour;
void main() {
  vec3 n = normalize(vN), v = normalize(-vP), deep = vBase * vBase;
  float key = pow(max(dot(n, normalize(vec3(-.35, .8, .5))), 0.), 1.6), rim = pow(max(0., 1. - abs(dot(n, v))), 2.);
  colour = vec4((deep * (.55 + .6 * key) + vBase * (.25 + .3 * rim)) * vGain, 1.);
}`;

/**
 * The end of a link of unknown sign: the flat map's question mark in a ring (geometry.ts), in units of the ring's
 * radius. It faces the camera, so the question mark is always upright.
 */
export const RING_VS = /* glsl */ `${LINK}
${FOG}
uniform float uFocus;
out vec2 vAt;
flat out vec3 vBase;
flat out float vGain;
void main() {
  vec4 l0 = link(0), l1 = link(1), l2 = link(2), l3 = link(3), l5 = link(5), l6 = link(6), l7 = link(7);
  if (l6.w < 1.5 || l5.w * l1.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // The thread ends at the ring's rim, as seen from the camera.
  vec4 p = viewMatrix * vec4(l2.xyz, 1.);
  vec2 d = (viewMatrix * vec4(along(l0.xyz, l1.xyz, l2.xyz, 1.), 0.)).xy;
  p.xy += (length(d) > 1e-6 ? normalize(d) : vec2(0.)) * l7.y + position.xy * l7.x;
  vAt = position.xy; vBase = l3.rgb; vGain = l1.w * l5.w * l7.z * fog(-p.z, uFocus);
  gl_Position = projectionMatrix * p;
}`;

// The question mark's curves as short straight pieces, y upwards.
const PIECES = QUESTION_HOOK.flatMap(([ax, ay, bx, by, cx, cy, dx, dy], k) =>
  Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const u = 1 - t;
    const on = (a: number, b: number, c: number, d: number) =>
      ((u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d) / RING_R).toFixed(4);
    return `vec2(${on(ax, bx, cx, dx)}, ${on(-ay, -by, -cy, -dy)})`;
  }).slice(k === 0 ? 0 : 1),
);

export const RING_FS = /* glsl */ `
precision highp float;
in vec2 vAt;
flat in vec3 vBase;
flat in float vGain;
out vec4 colour;
const vec2 HOOK[${PIECES.length}] = vec2[](${PIECES.join(', ')});
float piece(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main() {
  float away = min(abs(length(vAt) - 1.), length(vAt - vec2(0., ${(-QUESTION_DOT_Y / RING_R).toFixed(4)})));
  for (int i = 1; i < ${PIECES.length}; i++) away = min(away, piece(vAt, HOOK[i - 1], HOOK[i]));
  // The line is a tenth of the radius each way, and never thinner than a pixel.
  float px = fwidth(vAt.x) + fwidth(vAt.y), wide = max(.1, .25 * px);
  float on = smoothstep(wide + .25 * px, wide - .25 * px, away);
  colour = vec4((vBase * vBase * .85 + vBase * .35) * on * vGain, 1.);
}`;

export const NODE_VS = /* glsl */ `
precision highp float;
out vec3 vN, vP;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.);
  vN = normalMatrix * normal; vP = p.xyz;
  gl_Position = projectionMatrix * p;
}`;

export const NODE_FS = /* glsl */ `
precision highp float;
${FOG}
uniform vec3 uColour;
uniform float uGain, uGlow, uFocus;
in vec3 vN, vP;
out vec4 colour;
void main() {
  vec3 n = normalize(vN), v = normalize(-vP), l = normalize(vec3(-.4, .75, .55)), deep = uColour * uColour;
  float key = max(dot(n, l), 0.), rim = pow(max(0., 1. - max(dot(n, v), 0.)), 2.6);
  float shine = pow(max(dot(reflect(-l, n), v), 0.), 46.) + .16 * pow(max(dot(reflect(-l, n), v), 0.), 5.), face = pow(max(dot(n, v), 0.), 1.4);
  vec3 col = (deep * (.12 + .55 * key) + uColour * (.07 + 1.2 * rim)) * uGain + vec3(shine * .7 * uGain);
  col += mix(deep, vec3(1.), .16) * uGlow * (.35 + .65 * face);
  colour = vec4(max(col, 0.) * fog(-vP.z, uFocus), 1.);
}`;

/** Soft lights that face the camera: halos (0), the ring a pulse opens where it lands (1), a pulse's core (2). */
export const LIGHT_VS = /* glsl */ `
precision highp float;
in vec4 aPlace;
in vec4 aTint;
in vec2 aKind;
out vec2 vAt;
flat out vec4 vTint;
flat out vec2 vKind;
void main() {
  if (aTint.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec4 p = viewMatrix * vec4(aPlace.xyz, 1.);
  p.xy += position.xy * aPlace.w;
  vAt = position.xy; vTint = aTint; vKind = aKind;
  gl_Position = projectionMatrix * p;
}`;

export const LIGHT_FS = /* glsl */ `
precision highp float;
in vec2 vAt;
flat in vec4 vTint;
flat in vec2 vKind;
out vec4 colour;
void main() {
  float r = length(vAt), a;
  vec3 c = vTint.rgb;
  if (vKind.x < .5) { a = max(0., 1. - r); a *= a; }
  else if (vKind.x < 1.5) { float w = max(vKind.y, fwidth(r)); a = exp(-pow(abs(r - .86) / w, 2.) * 2.) * step(r, 1.); }
  else { a = smoothstep(1., .55, r); c = mix(vec3(1.), c, smoothstep(.25, .9, r) * .7); }
  colour = vec4(c * a * vTint.w, 1.);
}`;

export const DUST_VS = /* glsl */ `
precision highp float;
uniform float uPixels, uFocus, uSpan;
uniform vec3 uCentre;
out float vNear;
void main() {
  // The motes fill a box round what the camera looks at, wrapping at its sides.
  vec3 q = uCentre + (fract(position - uCentre / uSpan) - .5) * uSpan;
  vec4 p = viewMatrix * vec4(q, 1.);
  float depth = max(.05, -p.z);
  vNear = exp(-pow(abs(depth - uFocus) / (.34 * uFocus), 2.)) * smoothstep(.5, .38, max(abs(fract(position.x - uCentre.x / uSpan) - .5), abs(fract(position.y - uCentre.y / uSpan) - .5)));
  gl_PointSize = clamp(.0045 * uFocus * uPixels / depth, 1.5, 7.);
  gl_Position = projectionMatrix * p;
}`;

export const DUST_FS = /* glsl */ `
precision highp float;
uniform vec3 uColour;
in float vNear;
out vec4 colour;
void main() { colour = vec4(uColour * smoothstep(.5, 0., length(gl_PointCoord - .5)) * .3 * vNear, 1.); }`;

export const SCREEN_VS = /* glsl */ `
precision highp float;
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/** One step down of the glow: a wide, even average. The first also drops what is not bright, and invalid pixels. */
export const DOWN_FS = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uFirst;
in vec2 vUv;
out vec4 colour;
vec3 at(float x, float y) {
  vec3 c = texture(uMap, vUv + vec2(x, y) * uTexel).rgb;
  if (uFirst < .5) return c;
  c = clamp(c, 0., 24.);
  if (!(c.r >= 0. && c.g >= 0. && c.b >= 0.)) return vec3(0.);
  float l = max(c.r, max(c.g, c.b));
  return c * smoothstep(.08, .6, l) / (1. + .06 * l);
}
void main() {
  vec3 c = at(0., 0.) * .125 + (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .125;
  c += (at(-2., 0.) + at(2., 0.) + at(0., -2.) + at(0., 2.)) * .0625 + (at(-2., -2.) + at(2., -2.) + at(-2., 2.) + at(2., 2.)) * .03125;
  colour = vec4(c, 1.);
}`;

/** One step back up: the smaller glow, softened, over this one. */
export const UP_FS = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uWeight;
in vec2 vUv;
out vec4 colour;
vec3 at(float x, float y) { return texture(uMap, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = at(0., 0.) * 4. + (at(-1., 0.) + at(1., 0.) + at(0., -1.) + at(0., 1.)) * 2. + at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.);
  colour = vec4(c / 16. * uWeight, 1.);
}`;

/** The last pass: the stage behind, the glow, the vignette, the film's tone curve and a fine even noise. */
export const GRADE_FS = /* glsl */ `
precision highp float;
uniform sampler2D uMap, uGlow;
uniform vec3 uCentre, uEdge;
uniform float uAspect, uGlowGain;
uniform vec4 uVeils[6];
uniform float uVeiled[6];
in vec2 vUv;
out vec4 colour;
float noise(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  float r = length((vUv - vec2(.5, .54)) * vec2(uAspect, 1.));
  vec3 c = clamp(texture(uMap, vUv).rgb, 0., 64.) + texture(uGlow, vUv).rgb * uGlowGain;
  float veil = 0.;
  for (int i = 0; i < 6; i++) {
    vec2 beyond = max(abs(vUv - uVeils[i].xy) - uVeils[i].zw, 0.) * vec2(uAspect, 1.);
    veil = max(veil, uVeiled[i] * (1. - smoothstep(0., .045, length(beyond))));
  }
  c *= 1. - .66 * veil;
  c += mix(uCentre, uEdge, smoothstep(0., 1.05, r));
  c *= 1. - .32 * smoothstep(.55, 1.15, r);
  c = c * (1. + c * .1) / (1. + c * .5);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  // Without it, the dark background would show bands. The same on every frame, so a held picture is still.
  c += (noise(gl_FragCoord.xy) + noise(gl_FragCoord.xy * 1.7 + 9.) - 1.) / 255.;
  colour = vec4(c, 1.);
}`;
