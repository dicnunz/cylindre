# Cylindre

A mechanical music machine in the browser. A pinned barrel operates paired escapements, releasing 76 steel balls onto gravity rails. Their collisions play seven tuned bars and two bass drums.

[Run the machine](https://dicnunz.github.io/cylindre/) · [Follow the live score](https://dicnunz.github.io/cylindre/?score) · [Watch the performance](https://github.com/dicnunz/cylindre/releases/download/v1.0.0/cylindre.mp4)

[![The barrel, escapements, rails and instruments in Cylindre](docs/poster.jpg)](https://dicnunz.github.io/cylindre/)

Choose **Sound on** to hear Grieg’s *In the Hall of the Mountain King* from the beginning. In the 3D view, drag to inspect a part, scroll to move closer or choose **Overview** to watch the entire mechanism.

Try **Hold gate 3**. The barrel starts again with one shutter locked. Fifteen balls stay in the magazine and the impact count stops at 61. **Release gate 3** restarts all nine lanes. The same score drives both runs.

In the [live score](https://dicnunz.github.io/cylindre/?score), a tick marks a barrel pin. A dot appears only when a ball hits an instrument, about 1.4 seconds later. With gate 3 held, the third row still has 15 ticks and no dots. The score runs the same simulation and opens automatically when WebGL 2 is unavailable.

## Run locally

Node.js 22 or later.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npm run preview
```

## Mechanism

The barrel's pin angles encode the score. Idealized cam linkages retract two physical shutters in sequence: the upper shutter holds the stack while the lower releases one ball, then the magazine refills. Rapier simulates every ball at 120 Hz with gravity, friction, continuous collision detection, and solid rail and instrument colliders. No ball is repositioned during a performance.

Contact-start events are the only source of notes. Metal-bar and membrane modes are synthesized with Web Audio. Impact speed controls loudness. Subsequent bounces of the same ball are damped electronically. The renderer reads the same body transforms and geometry used by the simulation.

The motor and cam linkages are prescribed kinematics. The instruments are rigid colliders. Balls remain in the collection tray until restart.

## Checks

The headless tests run the complete performance in three fresh worlds and compare every impact and final ball position. They also check retention and timing, hold a shutter closed to suppress its lane, and remove an instrument collider to confirm its notes disappear. The score test compares each plotted time with the pin list and collision log, including a switch to the score six seconds into a performance.

[Validation and references](docs/method.md) describes the tested environment, timing bounds, and mechanical sources. Browser audio requires a user gesture. Output latency depends on the device.
