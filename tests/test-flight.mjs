// Headless playtest of the pure flight model and contract scoring.
// Run: node tests/test-flight.mjs
import assert from 'node:assert';
import { FlightModel } from '../game/src/flight.js';
import { MISSIONS, ContractRun } from '../game/src/missions.js';
import { terrainHeight, AIRFIELDS, onRunway } from '../game/src/world.js';
import { v3, angleDelta, clamp } from '../game/src/math3d.js';

const idle = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0, brake: false };
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

check('airfields sit on graded flat ground', () => {
  for (const field of Object.values(AIRFIELDS)) {
    assert(Math.abs(terrainHeight(field.cx, field.cz) - field.elev) < 2.5);
    assert(onRunway(field, field.cx, field.cz));
  }
});

check('full throttle take-off roll lifts off', () => {
  const f = new FlightModel();
  let airborne = false;
  for (let t = 0; t < 40 && !airborne; t += 1 / 60) {
    const input = { ...idle, throttleDelta: 0.62, pitch: f.speed > 27 ? 0.8 : 0 };
    const events = f.step(1 / 60, input, { wind: v3() });
    if (events.includes('takeoff')) airborne = true;
  }
  assert(airborne && !f.onGround && f.speed > 24, `speed ${f.speed}`);
});

check('banked turn changes heading and stall drops the nose', () => {
  const f = new FlightModel();
  f.placeAt(v3(0, 400, 0), 0, 0, 0, 62);
  f.throttle = 0.75;
  const startHeading = f.heading;
  for (let t = 0; t < 6; t += 1 / 60) {
    f.step(1 / 60, { ...idle, roll: 0.85 }, { wind: v3() });
  }
  assert(angleDelta(f.heading, startHeading) > 28, `heading ${f.heading}`);
  const slow = new FlightModel();
  slow.placeAt(v3(0, 400, 0), 0, 14, 0, 17);
  slow.throttle = 0;
  let stalled = false;
  for (let t = 0; t < 3; t += 1 / 60) {
    if (slow.step(1 / 60, idle, { wind: v3() }).includes('stall')) stalled = true;
  }
  assert(stalled && slow.pitch < 6, `pitch ${slow.pitch}`);
});

check('ring pass scores by accuracy and builds combo', () => {
  const run = new ContractRun(MISSIONS[0]);
  const ring = run.nextRing;
  const before = v3(ring.pos.x, ring.pos.y, ring.pos.z + 60);
  const after = v3(ring.pos.x, ring.pos.y, ring.pos.z - 60);
  const event = run.checkRing(before, after);
  assert(event && event.type === 'ring' && event.accuracy > 0.95);
  assert(run.score >= 950 && run.combo === 1 && run.ringIndex === 1);
});

check('autopilot flies the dawn route through every ring', () => {
  const mission = MISSIONS[0];
  const f = new FlightModel();
  f.reset(AIRFIELDS[mission.start]);
  f.fuel = mission.fuel;
  const run = new ContractRun(mission);
  let prev = { ...f.pos };
  for (let t = 0; t < 420 && !run.ringsDone && !f.crashed; t += 1 / 60) {
    const target = run.nextRing.pos;
    const wantHeading = f.headingTo(target);
    const headingError = angleDelta(wantHeading, f.heading);
    const dist = Math.hypot(target.x - f.pos.x, target.z - f.pos.z);
    let wantPitch = clamp(Math.atan2(target.y - f.pos.y, Math.max(dist, 60)) * 57.3, -14, 16);
    const clearance = f.pos.y - Math.max(terrainHeight(f.pos.x, f.pos.z), 0);
    if (!f.onGround && clearance < 58) wantPitch = Math.max(wantPitch, 11);
    const desiredRoll = clamp(headingError * 2.1, -50, 50);
    const input = {
      pitch: f.onGround ? (f.speed > 27 ? 0.85 : 0)
        : clamp((wantPitch - f.pitch) / 9, -1, 1),
      roll: clamp((desiredRoll - f.roll) / 26, -1, 1),
      rudder: 0,
      throttleDelta: f.speed < 57 ? 0.62 : f.speed > 67 ? -0.62 : 0,
      brake: false,
    };
    f.step(1 / 60, input, { wind: mission.wind });
    run.checkRing(prev, f.pos);
    prev = { ...f.pos };
    run.time += 1 / 60;
  }
  assert(!f.crashed, f.crashed || '');
  assert(run.ringsDone, `only ${run.ringIndex}/${mission.rings.length} rings in ${run.time.toFixed(0)}s`);
  assert(f.fuel > 25, `fuel ${f.fuel}`);
  console.log(`   autopilot: ${run.ringsHit} rings, score ${run.score}, `
    + `${run.time.toFixed(0)}s, fuel ${f.fuel.toFixed(0)}%`);
});

check('gentle touchdown grades better than a slam', () => {
  const grade = (sink) => {
    const run = new ContractRun(MISSIONS[0]);
    run.ringIndex = MISSIONS[0].rings.length;
    run.ringsHit = MISSIONS[0].rings.length;
    run.score = 5200; run.time = 240;
    const f = new FlightModel();
    f.fuel = 55; f.hull = 100;
    return run.gradeLanding({
      field: 'gull', sink, speed: 31, centreline: 3, headingError: 2,
    }, f);
  };
  assert(grade(1.1).landingPoints > grade(5.8).landingPoints + 350);
});

console.log(`\n${passed} checks passed`);
