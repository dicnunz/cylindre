import { PerspectiveCamera, Vector3 } from "three";
import assert from "node:assert/strict";
import test from "node:test";
import { framing } from "../src/camera";
import { DURATION } from "../src/score";

for (const aspect of [16 / 9, 1, 390 / 844, 320 / 780]) {
  test(`camera tour reaches the instruments and returns at aspect ${aspect.toFixed(2)}`, () => {
    const start = framing("Tour", 0, aspect);
    const middle = framing("Tour", DURATION / 2, aspect);
    const end = framing("Tour", DURATION, aspect);
    assert.ok(middle.position[2] < start.position[2] - 8);
    assert.ok(middle.target[1] < start.target[1]);
    assert.ok(middle.target[2] > start.target[2]);
    assert.deepEqual(framing("Overview", 0, aspect), framing("Overview", DURATION / 2, aspect));
    for (const key of ["position", "target"] as const)
      start[key].forEach((value, i) => assert.ok(Math.abs(value - end[key][i]) < 1e-10));
  });
}

test("overview contains the full plinth and the tallest stacks", () => {
  const corners = [-4.95, 4.95].flatMap(x => [-3.34, 6.74].map(z => new Vector3(x, -0.05, z)));
  const stacks = [-3.4, 3.4].map(x => new Vector3(x, 10.9, 0));
  for (const aspect of [21 / 9, 16 / 9, 1, 0.8, 0.75, 0.6, 390 / 844, 320 / 932]) {
    const { position, target } = framing("Overview", 0, aspect);
    const camera = new PerspectiveCamera(39, aspect, 0.1, 100);
    camera.position.set(...position);
    camera.lookAt(...target);
    camera.updateMatrixWorld();
    for (const corner of [...corners, ...stacks]) {
      const p = corner.clone().project(camera);
      assert.ok(Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.90 && Math.abs(p.z) <= 1,
        `cropped point at aspect ${aspect}: ${p.toArray()}`);
    }
  }
});
