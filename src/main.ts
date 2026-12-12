import "./style.css";
import { Machine } from "./physics";
import type { MachineView } from "./scene";
import { Roll } from "./roll";
import { InstrumentAudio } from "./audio";
import { SCORE } from "./score";

const status = document.querySelector<HTMLElement>("#status")!;
const sound = document.querySelector<HTMLButtonElement>("#sound")!;
const pauseButton = document.querySelector<HTMLButtonElement>("#pause")!;
const cameraButton = document.querySelector<HTMLButtonElement>("#camera")!;
const gate = document.querySelector<HTMLButtonElement>("#gate")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const impacts = document.querySelector<HTMLElement>("#impacts")!;
const blockedLane = 2;
const retained = SCORE.filter(note => note.lane === blockedLane).length;
let held = false;
const audio = new InstrumentAudio();
for (const button of document.querySelectorAll("button"))
  button.disabled = true;
let machine: Machine;
let view: MachineView | undefined;
let roll: Roll | undefined;
let paused = false,
  ready = false,
  unlocked = false,
  resetting = false;
let accumulator = 0,
  last = performance.now();
const frameTimes: number[] = [];
const stepTimes: number[] = [];
const parameters = new URLSearchParams(location.search);
if (parameters.has("capture")) document.body.classList.add("capture");
function refreshCameraLabel() {
  if (!view) return;
  cameraButton.textContent = view.mode === "Tour" ? "Overview" : "Tour";
  cameraButton.title = view.mode === "Tour" ? "Show the entire machine" : "Follow the moving camera";
}
function refreshCount() {
  const count = machine.events.length;
  impacts.textContent = `${count} ${count === 1 ? "impact" : "impacts"}` +
    (held ? ` · ${retained} balls held` : "");
}
function connect() {
  refreshCount();
  machine.onImpact = (e) => {
    audio.strike(e);
    view?.impact(e.lane, e.time);
    roll?.impact(e);
    refreshCount();
  };
}
async function restart(holdGate = held) {
  if (!ready || resetting) return;
  resetting = true;
  try {
    const next = await Machine.create(holdGate ? { holdLane: blockedLane } : {});
    held = holdGate;
    gate.textContent = held ? "Release gate 3" : "Hold gate 3";
    gate.title = held ? "Restart with all gates open" : "Restart with the third gate closed";
    pauseButton.disabled = false;
    machine.dispose();
    machine = next;
    view?.reset(machine);
    roll?.reset(machine, held ? blockedLane : undefined);
    audio.reset();
    connect();
    accumulator = 0;
    paused = false;
    audio.pause(document.hidden);
    pauseButton.textContent = "Pause";
    pauseButton.setAttribute("aria-label", "Pause");
    status.textContent = "";
    last = performance.now();
  } finally {
    resetting = false;
    requestFrame();
  }
}
sound.addEventListener("click", async () => {
  if (!unlocked) {
    sound.disabled = true;
    try {
      await audio.enable();
      unlocked = true;
      await restart();
    } catch {
      status.textContent = "Audio unavailable. Try again or play silently.";
      return;
    } finally {
      sound.disabled = false;
    }
  } else {
    audio.setMuted(!audio.muted);
  }
  sound.textContent = audio.muted ? "Sound on" : "Mute";
  sound.setAttribute("aria-label", sound.textContent);
});
function togglePause() {
  if (!ready || resetting) return;
  if (machine.done) return void restart();
  paused = !paused;
  last = performance.now();
  requestFrame();
  audio.pause(paused || document.hidden);
  pauseButton.textContent = paused ? "Resume" : "Pause";
  pauseButton.setAttribute("aria-label", pauseButton.textContent);
}
pauseButton.addEventListener("click", togglePause);
reset.addEventListener("click", () => void restart());
gate.addEventListener("click", () => void restart(!held));
cameraButton.addEventListener("click", () => {
  if (!view) return;
  view.mode = view.mode === "Tour" ? "Overview" : "Tour";
  refreshCameraLabel();
  requestFrame();
});
window.addEventListener("resize", () => {
  view?.resize();
  requestFrame();
});
window.addEventListener("keydown", (e) => {
  if (!ready || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    togglePause();
  }
  if (e.code === "KeyR" && e.target === document.body) void restart();
});
document.addEventListener("visibilitychange", () => {
  last = performance.now();
  accumulator = 0;
  audio.pause(document.hidden || paused);
  requestFrame();
});
// OrbitControls emits changes while damping or interpolating. Once a paused
// or finished scene is still, avoid redrawing it until the next interaction.
let pending = false;
function requestFrame() {
  if (pending || !ready || document.hidden || resetting) return;
  pending = true;
  requestAnimationFrame(animate);
}
function animate(now: number) {
  pending = false;
  const elapsed = (now - last) / 1000;
  last = now;
  if (!ready || document.hidden || resetting) return;
  if (frameTimes.length < 7200 && elapsed < 0.5)
    frameTimes.push(elapsed * 1000);
  if (!paused && !machine.done) {
    // Slow wall time under overload instead of skipping physical steps or contact events.
    accumulator += Math.min(elapsed, 0.1);
    const start = performance.now();
    while (accumulator >= 1 / 120 && !machine.done) {
      machine.step();
      accumulator -= 1 / 120;
    }
    stepTimes.push(performance.now() - start);
    if (stepTimes.length > 7200) stepTimes.shift();
  }
  if (machine.done && !pauseButton.disabled) {
    status.textContent = "Performance complete";
    pauseButton.disabled = true;
  }
  // The camera can reframe a paused shot without advancing the score.
  view?.render(elapsed);
  roll?.render(machine.time);
  if (!paused && !machine.done) requestFrame();
}
function showScore() {
  view?.controls.dispose();
  view?.renderer.domElement.remove();
  view = undefined;
  roll = new Roll();
  roll.reset(machine, held ? blockedLane : undefined);
}

try {
  machine = await Machine.create();
  if (!parameters.has("score")) {
    const canvas = document.createElement("canvas");
    try {
      const context = canvas.getContext("webgl2", {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      if (context) {
        const { MachineView } = await import("./scene");
        view = new MachineView(machine, document.querySelector("#stage")!, context);
      }
    } catch (error) {
      canvas.remove();
      console.warn("3D view unavailable. Continuing with the score.", error);
    }
  }
  if (view) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      view.mode = "Overview";
    }
    view.onInspect = refreshCameraLabel;
    refreshCameraLabel();
    view.controls.addEventListener("change", requestFrame);
    view.renderer.domElement.addEventListener("webglcontextlost", showScore, { once: true });
  } else {
    showScore();
  }
  connect();
  status.textContent = "";
  ready = true;
  for (const button of document.querySelectorAll("button"))
    button.disabled = false;
  requestFrame();
  // Readable diagnostics and capture hooks exercise the same production event path.
  Object.assign(window, {
    cylindre: {
      get state() {
        const sorted = frameTimes.slice(30).sort((a, b) => a - b);
        return {
          ready,
          time: machine.time,
          paused,
          done: machine.done,
          balls: machine.balls.length,
          impacts: machine.events.length,
          audio: audio.diagnostics,
          camera: view?.mode ?? "Score",
          frameP50: sorted[Math.floor(sorted.length * 0.5)],
          frameP95: sorted[Math.floor(sorted.length * 0.95)],
          physicsP95: stepTimes.slice().sort((a, b) => a - b)[
            Math.floor(stepTimes.length * 0.95)
          ],
          drawCalls: view?.renderer.info.render.calls ?? 0,
          triangles: view?.renderer.info.render.triangles ?? 0,
        };
      },
      get events() {
        return machine.events;
      },
      get positions() {
        return machine.balls.map((b) => ({
          id: b.id,
          lane: b.lane,
          ...b.body.translation(),
        }));
      },
      restart,
      async record() {
        if (!view) throw new Error("Recording the 3D tour requires WebGL 2.");
        await audio.enable();
        unlocked = true;
        audio.setMuted(false);
        await restart();
        view.beginTour();
        refreshCameraLabel();
        const canvas = view.renderer.domElement;
        const stream = canvas.captureStream(60);
        for (const track of audio.stream!.getAudioTracks())
          stream.addTrack(track);
        const chunks: Blob[] = [];
        const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : "video/webm";
        const recorder = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 14000000,
          audioBitsPerSecond: 192000,
        });
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        const finished = new Promise<Blob>((resolve) => {
          recorder.onstop = () => {
            stream.getVideoTracks().forEach((t) => t.stop());
            resolve(new Blob(chunks, { type: mime }));
          };
        });
        recorder.start(1000);
        const end = setInterval(() => {
          if (machine.done) {
            clearInterval(end);
            recorder.stop();
          }
        }, 100);
        const blob = await finished;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "cylindre.webm";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        return { bytes: blob.size, type: mime, events: machine.events.length };
      },
    },
  });
} catch (error) {
  console.error(error);
  document.body.classList.add("unavailable");
  status.textContent = "";
  const recording = document.querySelector<HTMLElement>("#recording")!;
  recording.hidden = false;
}
