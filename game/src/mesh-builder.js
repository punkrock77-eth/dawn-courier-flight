// mesh-builder.js — builds merged low-poly geometry with flat shading.
// Every primitive appends interleaved [pos, normal, color] triangles to one
// array, so a whole island of trees and houses is a single draw call.

import { v3, vSub, vCross, vNorm, matIdentity, matMultiply, matFromPose } from './math3d.js';

export class MeshBuilder {
  constructor() {
    this.data = [];
    this.transform = matIdentity();
  }
  setTransform(matrix) { this.transform = matrix; return this; }
  identity() { this.transform = matIdentity(); return this; }
  pose(pos, yaw, pitch, roll, scale = 1) {
    this.transform = matFromPose(pos, yaw, pitch, roll, scale);
    return this;
  }
  point(p) {
    const m = this.transform;
    return v3(
      m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
      m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
      m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14]);
  }
  tri(a, b, c, color) {
    const pa = this.point(a), pb = this.point(b), pc = this.point(c);
    const n = vNorm(vCross(vSub(pb, pa), vSub(pc, pa)));
    for (const p of [pa, pb, pc]) {
      this.data.push(p.x, p.y, p.z, n.x, n.y, n.z, color[0], color[1], color[2]);
    }
    return this;
  }
  quad(a, b, c, d, color) { // a-b-c-d around the rim
    return this.tri(a, b, c, color).tri(a, c, d, color);
  }
  // Axis-aligned box in local space; colors: one color, or {top, side, bottom}.
  box(x0, y0, z0, x1, y1, z1, colors) {
    const top = colors.top || colors, side = colors.side || colors;
    const bottom = colors.bottom || side;
    const c = (x, y, z) => v3(x, y, z);
    this.quad(c(x0, y1, z1), c(x1, y1, z1), c(x1, y1, z0), c(x0, y1, z0), top);
    this.quad(c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1), bottom);
    this.quad(c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1), side);
    this.quad(c(x1, y0, z0), c(x0, y0, z0), c(x0, y1, z0), c(x1, y1, z0), side);
    this.quad(c(x1, y0, z1), c(x1, y0, z0), c(x1, y1, z0), c(x1, y1, z1), side);
    this.quad(c(x0, y0, z0), c(x0, y0, z1), c(x0, y1, z1), c(x0, y1, z0), side);
    return this;
  }
  // Roof prism: ridge along z at the centre of x, sitting on y0.
  roofPrism(x0, y0, z0, x1, y1, z1, color, gableColor) {
    const xm = (x0 + x1) / 2, c = (x, y, z) => v3(x, y, z);
    this.quad(c(x0, y0, z1), c(xm, y1, z1), c(xm, y1, z0), c(x0, y0, z0), color);
    this.quad(c(xm, y1, z1), c(x1, y0, z1), c(x1, y0, z0), c(xm, y1, z0), color);
    this.tri(c(x1, y0, z0), c(x0, y0, z0), c(xm, y1, z0), gableColor || color);
    this.tri(c(x0, y0, z1), c(x1, y0, z1), c(xm, y1, z1), gableColor || color);
    return this;
  }
  // Lathe around the z axis: profile is [[z, radius], ...] nose to tail.
  latheZ(profile, segments, color, capEnds = true) {
    const ring = (z, r) => {
      const pts = [];
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        pts.push(v3(Math.cos(a) * r, Math.sin(a) * r, z));
      }
      return pts;
    };
    let prev = ring(profile[0][0], profile[0][1]);
    for (let s = 1; s < profile.length; s++) {
      const next = ring(profile[s][0], profile[s][1]);
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        this.quad(prev[i], prev[j], next[j], next[i],
          typeof color === 'function' ? color(s, i) : color);
      }
      prev = next;
    }
    if (capEnds) {
      const [z0, r0] = profile[0], [z1, r1] = profile[profile.length - 1];
      const first = ring(z0, r0), last = ring(z1, r1);
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        this.tri(v3(0, 0, z0), first[j], first[i], typeof color === 'function' ? color(0, i) : color);
        this.tri(v3(0, 0, z1), last[i], last[j], typeof color === 'function' ? color(99, i) : color);
      }
    }
    return this;
  }
  // Lathe around the y axis (lighthouse, water tower): profile [[y, radius], ...].
  latheY(profile, segments, color) {
    const ring = (y, r) => {
      const pts = [];
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        pts.push(v3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      return pts;
    };
    let prev = ring(profile[0][0], profile[0][1]);
    for (let s = 1; s < profile.length; s++) {
      const next = ring(profile[s][0], profile[s][1]);
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        this.quad(prev[j], prev[i], next[i], next[j],
          typeof color === 'function' ? color(s, i) : color);
      }
      prev = next;
    }
    return this;
  }
  cone(cx, cy, cz, radius, height, segments, color) {
    const apex = v3(cx, cy + height, cz);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      this.tri(v3(cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius),
        v3(cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius), apex, color);
    }
    return this;
  }
  sphere(cx, cy, cz, radius, segments, rings, color, squashY = 1) {
    const pt = (i, j) => {
      const theta = (i / segments) * Math.PI * 2;
      const phi = (j / rings) * Math.PI;
      return v3(cx + radius * Math.sin(phi) * Math.cos(theta),
        cy + radius * Math.cos(phi) * squashY,
        cz + radius * Math.sin(phi) * Math.sin(theta));
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segments; i++) {
        this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color);
      }
    }
    return this;
  }
  // Torus in the local XY plane, facing +z (a flight ring before posing).
  torus(radius, tube, segments, tubeSegments, color) {
    const pt = (i, j) => {
      const a = (i / segments) * Math.PI * 2;
      const b = (j / tubeSegments) * Math.PI * 2;
      const r = radius + tube * Math.cos(b);
      return v3(r * Math.cos(a), r * Math.sin(a), tube * Math.sin(b));
    };
    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < tubeSegments; j++) {
        this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color);
      }
    }
    return this;
  }
  // Flat disc in the local XY plane facing +z (prop blur, blob shadow uses XZ).
  disc(radius, segments, color) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      this.tri(v3(0, 0, 0), v3(Math.cos(a0) * radius, Math.sin(a0) * radius, 0),
        v3(Math.cos(a1) * radius, Math.sin(a1) * radius, 0), color);
    }
    return this;
  }
  groundDisc(cx, cy, cz, radius, segments, color) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      this.tri(v3(cx, cy, cz), v3(cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius),
        v3(cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius), color);
    }
    return this;
  }
  // Tapered wing: root chord at x0, tip chord at x1, thickness th, sweep in z.
  wing(x0, x1, chordRoot, chordTip, thickness, zCentre, colorTop, colorBottom) {
    const t = thickness / 2, c = (x, y, z) => v3(x, y, z);
    const rLead = zCentre - chordRoot / 2, rTrail = zCentre + chordRoot / 2;
    const tLead = zCentre - chordTip / 2 + (chordRoot - chordTip) * 0.22;
    const tTrail = tLead + chordTip;
    this.quad(c(x0, t, rTrail), c(x1, t, tTrail), c(x1, t, tLead), c(x0, t, rLead), colorTop);
    this.quad(c(x0, -t, rLead), c(x1, -t, tLead), c(x1, -t, tTrail), c(x0, -t, rTrail), colorBottom);
    this.quad(c(x0, -t, rLead), c(x0, t, rLead), c(x1, t, tLead), c(x1, -t, tLead), colorTop);
    this.quad(c(x1, -t, tTrail), c(x1, t, tTrail), c(x0, t, rTrail), c(x0, -t, rTrail), colorTop);
    this.quad(c(x1, -t, tLead), c(x1, t, tLead), c(x1, t, tTrail), c(x1, -t, tTrail), colorTop);
    return this;
  }
  build() { return new Float32Array(this.data); }
  get vertexCount() { return this.data.length / 9; }
}

export { matMultiply };
