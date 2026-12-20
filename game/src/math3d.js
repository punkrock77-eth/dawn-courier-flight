// math3d.js — vectors, 4x4 matrices, deterministic noise and easing.
// World axes: +x east, +y up, +z south (so north is -z). Headings are
// compass degrees: 0 = north, 90 = east.

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const DEG = Math.PI / 180;
export const wrapDeg = (d) => ((d % 360) + 360) % 360;
export const angleDelta = (a, b) => ((a - b + 540) % 360) - 180;

export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const vAdd = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const vSub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const vScale = (a, s) => v3(a.x * s, a.y * s, a.z * s);
export const vDot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vCross = (a, b) => v3(
  a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const vLen = (a) => Math.hypot(a.x, a.y, a.z);
export const vNorm = (a) => { const l = vLen(a) || 1; return vScale(a, 1 / l); };
export const vLerp = (a, b, t) => v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
export const vDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// Column-major 4x4 matrices, WebGL order.
export function matIdentity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
export function matMultiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1]
      + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function matPerspective(fovYDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovYDeg * DEG) / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f;
  o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
}
export function matLookAt(eye, target, up) {
  const z = vNorm(vSub(eye, target));
  const x = vNorm(vCross(up, z));
  const y = vCross(z, x);
  const o = matIdentity();
  o[0] = x.x; o[1] = y.x; o[2] = z.x;
  o[4] = x.y; o[5] = y.y; o[6] = z.y;
  o[8] = x.z; o[9] = y.z; o[10] = z.z;
  o[12] = -vDot(x, eye); o[13] = -vDot(y, eye); o[14] = -vDot(z, eye);
  return o;
}
export function matTranslate(x, y, z) {
  const o = matIdentity(); o[12] = x; o[13] = y; o[14] = z; return o;
}
export function matRotateX(rad) {
  const c = Math.cos(rad), s = Math.sin(rad), o = matIdentity();
  o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o;
}
export function matRotateY(rad) {
  const c = Math.cos(rad), s = Math.sin(rad), o = matIdentity();
  o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o;
}
export function matRotateZ(rad) {
  const c = Math.cos(rad), s = Math.sin(rad), o = matIdentity();
  o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o;
}
export function matScale(x, y, z) {
  const o = matIdentity(); o[0] = x; o[5] = y; o[10] = z; return o;
}
// Model matrix from position + yaw/pitch/roll in degrees (aircraft convention:
// yaw compass heading, pitch nose-up positive, roll right-wing-down positive).
export function matFromPose(pos, yawDeg, pitchDeg, rollDeg, scale = 1) {
  let m = matTranslate(pos.x, pos.y, pos.z);
  m = matMultiply(m, matRotateY(-yawDeg * DEG));
  m = matMultiply(m, matRotateX(pitchDeg * DEG));
  m = matMultiply(m, matRotateZ(-rollDeg * DEG));
  if (scale !== 1) m = matMultiply(m, matScale(scale, scale, scale));
  return m;
}
// Aircraft basis vectors for a pose. Forward points out of the nose (-z local).
export function poseBasis(yawDeg, pitchDeg, rollDeg) {
  const yaw = yawDeg * DEG, pitch = pitchDeg * DEG, roll = rollDeg * DEG;
  const fwd = v3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const rightFlat = v3(Math.cos(yaw), 0, Math.sin(yaw));
  const upFlat = vCross(rightFlat, fwd);
  const right = vAdd(vScale(rightFlat, Math.cos(roll)), vScale(upFlat, -Math.sin(roll)));
  const up = vAdd(vScale(rightFlat, Math.sin(roll)), vScale(upFlat, Math.cos(roll)));
  return { fwd: vNorm(fwd), right: vNorm(right), up: vNorm(up) };
}
export function headingOf(vec) {
  return wrapDeg(Math.atan2(vec.x, -vec.z) / DEG);
}

// Deterministic value noise: same world every visit, no assets needed.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0; h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz) * 2 - 1;
}
export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.55, freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    freq *= 2.13; amp *= 0.5;
  }
  return sum;
}
// Small seeded RNG for scenery scatter.
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export function hexColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
