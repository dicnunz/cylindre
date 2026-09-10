import test from "node:test";
import assert from "node:assert/strict";
import { Machine } from "../src/physics";
import { LANES, SCORE } from "../src/score";

async function perform(options = {}) {
  const machine = await Machine.create(options);
  let escaped = 0,
    peakSpeed = 0;
  let callbackCount = 0;
  machine.onImpact = () => callbackCount++;
  while (!machine.done) {
    machine.step();
    for (const { body } of machine.balls) {
      const p = body.translation(),
        v = body.linvel();
      if (p.y < 1 || Math.abs(p.x) > 4.2 || p.z > 6.8 || p.z < -0.6) escaped++;
      peakSpeed = Math.max(peakSpeed, Math.hypot(v.x, v.y, v.z));
    }
  }
  const events = machine.events.map((e) => ({ ...e }));
  const positions = machine.balls.map((b) => ({
    id: b.id,
    lane: b.lane,
    ...b.body.translation(),
  }));
  machine.dispose();
  return { events, positions, escaped, peakSpeed, callbackCount };
}

test("76 physical marbles complete the score reproducibly in three fresh worlds", async () => {
  const a = await perform(),
    b = await perform(),
    c = await perform();
  assert.deepEqual(b.events, a.events);
  assert.deepEqual(c.events, a.events);
  assert.deepEqual(b.positions, a.positions);
  assert.deepEqual(c.positions, a.positions);
  assert.equal(a.events.length, SCORE.length);
  assert.equal(a.callbackCount, a.events.length);
  assert.equal(new Set(a.events.map((e) => e.ball)).size, SCORE.length);
  assert.equal(a.escaped, 0);
  assert.ok(
    a.positions.every(
      (p) =>
        p.y >= 1.7 && p.y < 2 && p.z > 1.95 && p.z < 6.5 && Math.abs(p.x) < 3.9,
    ),
    "every ball is in the collection tray",
  );
  let maxTimingError = 0;
  for (let lane = 0; lane < LANES.length; lane++) {
    const intended = SCORE.filter((n) => n.lane === lane);
    const impacts = a.events.filter((n) => n.lane === lane);
    assert.equal(
      impacts.length,
      intended.length,
      `lane ${lane} missing a note`,
    );
    for (let i = 0; i < intended.length; i++) {
      assert.equal(impacts[i].midi, intended[i].midi);
      maxTimingError = Math.max(
        maxTimingError,
        Math.abs(impacts[i].time - intended[i].time - 1.3975),
      );
    }
  }
  assert.ok(maxTimingError < 0.05, `travel jitter ${maxTimingError}`);
  console.log(
    JSON.stringify({
      notes: a.events.length,
      runs: 3,
      maxTimingErrorSeconds: maxTimingError,
      peakBallSpeed: a.peakSpeed,
      lastImpact: a.events.at(-1)?.time,
    }),
  );
});

test("holding the physical lower shutter prevents every note on that lane", async () => {
  const run = await perform({ holdLane: 2 });
  assert.equal(run.events.filter((e) => e.lane === 2).length, 0);
  assert.equal(run.events.length, SCORE.filter((e) => e.lane !== 2).length);
  assert.ok(run.positions.filter((p) => p.lane === 2).every((p) => p.y > 6));
  assert.equal(run.escaped, 0);
});

test("removing an instrument collider eliminates its notes without changing the score", async () => {
  const run = await perform({ removeBarLane: 4 });
  assert.equal(run.events.filter((e) => e.lane === 4).length, 0);
  assert.equal(run.events.length, SCORE.filter((e) => e.lane !== 4).length);
  assert.equal(run.escaped, 0);
});
