import "./style.css";
import { Machine } from "./physics";
import { MachineView } from "./scene";
import { InstrumentAudio } from "./audio";

const status = document.querySelector<HTMLElement>("#status")!;
const sound = document.querySelector<HTMLButtonElement>("#sound")!;
const pauseButton = document.querySelector<HTMLButtonElement>("#pause")!;
const cameraButton = document.querySelector<HTMLButtonElement>("#camera")!;
const audio = new InstrumentAudio();
for (const button of document.querySelectorAll("button"))
  button.disabled = true;
let machine: Machine, view: MachineView;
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
function connect() {
  machine.onImpact = (e) => {
    audio.strike(e);
    view.impact(e.lane, e.time);
  };
}
async function restart() {
  if (resetting) return;
  resetting = true;
  try {
    const next = await Machine.create();
    machine.dispose();
    machine = next;
    view.reset(machine);
    audio.reset();
    connect();
    accumulator = 0;
    paused = false;
    audio.pause(false);
    pauseButton.textContent = "Pause";
    pauseButton.setAttribute("aria-label", "Pause");
    status.textContent = "";
    last = performance.now();
  } finally {
    resetting = false;
  }
}
sound.addEventListener("click", async () => {
  if (!unlocked) {
    await audio.enable();
    unlocked = true;
    sound.textContent = "Mute";
    sound.setAttribute("aria-label", "Mute");
    await restart();
  } else {
    audio.setMuted(!audio.muted);
    sound.textContent = audio.muted ? "Sound on" : "Mute";
    sound.setAttribute("aria-label", audio.muted ? "Enable sound" : "Mute");
  }
  sound.setAttribute("aria-pressed", String(!audio.muted));
});
function togglePause() {
  paused = !paused;
  audio.pause(paused);
  pauseButton.textContent = paused ? "Resume" : "Pause";
  pauseButton.setAttribute("aria-label", paused ? "Resume" : "Pause");
}
pauseButton.addEventListener("click", togglePause);
document
  .querySelector("#reset")!
  .addEventListener("click", () => void restart());
cameraButton.addEventListener("click", () => {
  view.mode =
    view.mode === "Tour"
      ? "Overview"
      : view.mode === "Overview"
        ? "Inspect"
        : "Tour";
  cameraButton.textContent = view.mode;
});
window.addEventListener("resize", () => view?.resize());
window.addEventListener("keydown", (e) => {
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
});
function animate(now: number) {
  requestAnimationFrame(animate);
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
  if (machine.done) status.textContent = "Performance complete";
  view.render(paused ? 0 : elapsed);
}
try {
  machine = await Machine.create();
  view = new MachineView(machine, document.querySelector("#stage")!);
  connect();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    view.mode = "Overview";
    cameraButton.textContent = "Overview";
  }
  status.textContent = "";
  ready = true;
  for (const button of document.querySelectorAll("button"))
    button.disabled = false;
  view.renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    paused = true;
    audio.pause(true);
    status.textContent = "Graphics interrupted. Reload to restore.";
  });
  requestAnimationFrame(animate);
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
          camera: view.mode,
          frameP50: sorted[Math.floor(sorted.length * 0.5)],
          frameP95: sorted[Math.floor(sorted.length * 0.95)],
          physicsP95: stepTimes.slice().sort((a, b) => a - b)[
            Math.floor(stepTimes.length * 0.95)
          ],
          drawCalls: view.renderer.info.render.calls,
          triangles: view.renderer.info.render.triangles,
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
        await audio.enable();
        unlocked = true;
        audio.setMuted(false);
        await restart();
        view.beginTour();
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
  status.textContent = "Unable to start the machine. Reload to try again.";
}
