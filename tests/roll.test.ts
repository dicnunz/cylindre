import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseHTML } from "linkedom";
import { Machine } from "../src/physics";
import { Roll } from "../src/roll";
import { DURATION, LANES, PINS } from "../src/score";

test("the live score preserves pin times and plots only measured impacts", async (t) => {
  const { document } = parseHTML(
    readFileSync(new URL("../index.html", import.meta.url), "utf8"),
  );
  Object.defineProperty(globalThis, "document", {
    value: document,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "document");
  });

  const roll = new Roll();
  const rows = Array.from(document.querySelectorAll("#lanes li"));
  assert.equal(rows.length, LANES.length);
  const times = (lane: number, kind: string) =>
    Array.from(
      rows[lane].querySelectorAll<HTMLElement>(kind),
      (mark) => (parseFloat(mark.style.left) * DURATION) / 100,
    );
  const checkTimes = (actual: number[], expected: number[]) => {
    assert.equal(actual.length, expected.length);
    expected.forEach((value, i) =>
      assert.ok(Math.abs(actual[i] - value) < 0.00001),
    );
  };

  for (const holdLane of [2, undefined]) {
    const machine = await Machine.create({ holdLane });
    try {
      roll.reset(machine, holdLane);
      assert.equal(document.querySelectorAll(".hit").length, 0);
      assert.equal(rows[2].classList.contains("held"), holdLane === 2);

      assert.equal(
        rows[2].firstElementChild?.textContent,
        holdLane === 2 ? "3   D3 held" : "3   D3",
      );

      // A graphics failure partway through a run must keep the earlier contacts.
      while (machine.time < 6) machine.step();
      assert.ok(machine.events.length > 0);
      roll.reset(machine, holdLane);
      assert.equal(
        document.querySelectorAll(".hit").length,
        machine.events.length,
      );
      machine.onImpact = (event) => roll.impact(event);
      while (!machine.done) machine.step();

      for (const lane of LANES.keys()) {
        checkTimes(
          times(lane, ".pin"),
          PINS.filter((p) => p.lane === lane).map((p) => p.time),
        );
        checkTimes(
          times(lane, ".hit"),
          machine.events.filter((e) => e.lane === lane).map((e) => e.time),
        );
      }
      assert.equal(
        rows[2].lastElementChild?.textContent,
        holdLane === 2 ? "0 / 15" : "15 / 15",
      );
      assert.equal(
        document.querySelectorAll(".hit").length,
        holdLane === 2 ? 61 : 76,
      );
    } finally {
      machine.dispose();
    }
  }
});
