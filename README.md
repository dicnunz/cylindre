# Cylindre

A mechanical music machine in the browser. A pinned barrel operates paired escapements, releasing 76 steel balls onto gravity rails. Their collisions play seven tuned bars and two bass drums.

[Run the machine](https://dicnunz.github.io/cylindre/) · [Watch the performance](https://github.com/dicnunz/cylindre/releases/download/v1.0.0/cylindre.mp4)

![Cylindre performing](docs/poster.jpg)

Choose **Sound on** to start the performance with audio. Drag to inspect; scroll to move closer. Pause, restart, and a slow camera tour are available. The arrangement is a short transcription of Grieg's _In the Hall of the Mountain King_.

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

Contact-start events are the only source of notes. Metal-bar and membrane modes are synthesized with Web Audio; impact speed controls loudness. Subsequent bounces of the same ball are damped electronically. The renderer reads the same body transforms and geometry used by the simulation.

The motor and cam linkages are prescribed kinematics. The instruments are rigid colliders with synthesized sound, not an acoustic finite-element model. This is a finite loaded performance: balls remain in the collection tray until restart.

## Checks

The headless tests run the complete performance in three fresh worlds and compare every impact and final ball position. They also check retention and timing, hold a shutter closed to suppress its lane, and remove an instrument collider to confirm its notes disappear.

[Validation and references](docs/method.md) describes the tested environment, timing bounds, and mechanical sources. Browser audio requires a user gesture; output latency depends on the device.
