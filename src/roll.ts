import { DURATION, LANES, PINS } from "./score";
import type { Impact, Machine } from "./physics";

function position(seconds: number) {
  return (seconds / DURATION) * 100 + "%";
}

function instrument(midi: number, lane: number) {
  if (lane >= 7) return lane === 7 ? "Low drum" : "High drum";
  const note = [
    "C",
    "C♯",
    "D",
    "D♯",
    "E",
    "F",
    "F♯",
    "G",
    "G♯",
    "A",
    "A♯",
    "B",
  ];
  return note[midi % 12] + (Math.floor(midi / 12) - 1);
}

function placeMark(track: HTMLElement, kind: "pin" | "hit", time: number) {
  const mark = document.createElement("i");
  mark.className = kind;
  mark.style.left = position(time);
  track.append(mark);
}

// Horizontal distances are simulation time, including the trip down a rail.
// Pins can exist without a corresponding hit. Only collision callbacks add hits.
export class Roll {
  private readonly cursor = document.querySelector<HTMLElement>("#cursor")!;
  private readonly list = document.querySelector<HTMLOListElement>("#lanes")!;
  private readonly rows = LANES.map((midi, lane) => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    const name = instrument(midi, lane);
    const track = document.createElement("span");
    track.className = "track";
    track.setAttribute("aria-hidden", "true");
    const pins = PINS.filter((pin) => pin.lane === lane);
    for (const pin of pins) placeMark(track, "pin", pin.time);
    const count = document.createElement("span");
    row.append(label, track, count);
    this.list.append(row);
    return { row, label, name, track, count, pins: pins.length, hits: 0 };
  });

  constructor() {
    document.body.classList.add("score");
    document.querySelector<HTMLElement>("#roll")!.hidden = false;
    document.querySelector<HTMLElement>("#camera")!.hidden = true;
    const axis = document.querySelector<HTMLElement>("#axis")!;
    for (let t = 0; t <= DURATION; t += 6) {
      const tick = document.createElement("span");
      tick.style.left = position(t);
      tick.textContent = t + "s";
      axis.append(tick);
    }
  }

  private update(lane: number) {
    const { row, label, name, hits, count, pins } = this.rows[lane];
    const held = row.classList.contains("held");
    label.textContent = lane + 1 + "   " + (held ? "Held" : name);
    count.textContent = hits + " / " + pins;
    row.setAttribute(
      "aria-label",
      "Gate " +
        (lane + 1) +
        ", " +
        name +
        (held ? ", held" : "") +
        ", " +
        hits +
        " impacts from " +
        pins +
        " pins",
    );
  }

  reset(machine: Machine, heldLane?: number) {
    for (const [lane, entry] of this.rows.entries()) {
      entry.row.classList.toggle("held", lane === heldLane);
      entry.track.querySelectorAll(".hit").forEach((el) => el.remove());
      entry.hits = 0;
      this.update(lane);
    }
    for (const event of machine.events) this.impact(event);
    this.render(machine.time);
  }

  impact(event: Impact) {
    const entry = this.rows[event.lane];
    placeMark(entry.track, "hit", event.time);
    entry.hits++;
    this.update(event.lane);
  }

  render(seconds: number) {
    this.cursor.style.transform = "translateX(" + position(seconds) + ")";
  }
}
