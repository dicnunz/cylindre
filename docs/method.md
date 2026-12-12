# Method and references

The machine uses Three.js for rendering, Rapier's WASM build for rigid-body dynamics, and the browser's Web Audio API for impact synthesis. It runs entirely on the client. The simulation builds its geometry and synthesizes its audio locally. The linked recording is a separate download.

## Design basis

- [Museum Speelklok: musical boxes](https://www.museumspeelklok.nl/en/musical-boxes/). Pinned cylinders encode a finite musical program. The exposed barrel and readable pin rows follow this mechanical principle.
- [Wintergatan: mechanism documentation](https://wintergatan.net/pages/test). Separation of programming, triggers, marble paths, instruments, and collectors informed the functional layout. No CAD or music from Wintergatan is used.
- [Exploratorium: Rolling Through the Bay](https://www.exploratorium.edu/exhibits/rolling-through-the-bay). Visible gravity paths and structural depth informed the open construction.
- [Grieg: Peer Gynt Suite No. 1, Op. 46](<https://imslp.org/wiki/Peer_Gynt_Suite_No.1%2C_Op.46_(Grieg%2C_Edvard)>). The original nineteenth-century composition is public domain. This project contains its own compact transcription and synthesizes all audio; it uses no modern edition or recording.

## Numerical model

The fixed step is 1/120 second. The guides and shutters use ideal zero-friction surfaces for repeatable timing; the balls slide along the paired rails. Other contact surfaces use friction. Spheres use continuous collision detection, with four CCD substeps available and eight solver iterations. The paired rail cylinders and all musical contact surfaces are solid colliders. Transparent magazine walls have matching visible geometry.

The motor supplies prescribed angular motion. The same pin angles drive the visible barrel and idealized cam dwell functions. Gates use `setNextKinematicTranslation`; only reset constructs new ball bodies. If rendering falls behind, simulated time slows instead of dropping physics steps.

Each ball can excite one instrument once. Physical rebounds continue; they do not create repeated synthesized notes. Bar resonator tubes are a visual acoustic interpretation, not simulated air columns. Drum membranes are represented by rigid contact surfaces.

- [Rapier: kinematic positioning](https://rapier.rs/docs/user_guides/javascript/rigid_body_position/)
- [Rapier: collision events](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection/)
- [Rapier: continuous collision detection](https://rapier.rs/docs/user_guides/javascript/rigid_body_ccd/)
- [Rapier: determinism](https://rapier.rs/docs/user_guides/javascript/determinism/)
- [Web Audio output timestamps](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp)

The repeatability claim is restricted to the tested builds. It does not assert identical floating-point results across every browser or operating system. Audio callback counts establish event correspondence; the requested 3 ms attack offset is not a measurement of speaker latency.

## Reading the score

The [score](https://dicnunz.github.io/cylindre/?score) lays out one turn of the barrel from left to right. Each row corresponds to one gate. The ticks come from [the pin positions](../src/score.ts). The dots come from [contact events](../src/physics.ts), so the distance between a tick and a dot shows the delay through the escapement and down the rail. This timing display draws on Stephen Malinowski’s [Music Animation Machine](https://www.musanim.com/pdf/ViewersGuideMAMQuickTime.pdf). Here row order follows the hardware.

To check the distinction, append `?score` to the local preview URL. Choose **Hold gate 3** and wait for the end. The third row reads **0 / 15** and the total is **61 impacts**. Choose **Release gate 3**. The counters reset, the pins stay in place and the next run finishes at **15 / 15** and **76 impacts**. Pause stops both the simulation and the playhead. The playhead is hidden for reduced motion.

Both views need WebAssembly. The score skips loading the 3D renderer and can also take over on graphics context loss, retaining the performance’s contact history.

## Original recording and checks (v1.0.0)

On an Apple M3 Mac running macOS 26.6.2, the headless suite produced all 76 notes in each of three fresh worlds, with identical event records and final positions. Every ball finished in the collection tray. Travel from cam release to impact ranged from 1.350 to 1.445 seconds, a maximum deviation of 47.5 ms around the midpoint. The final impact occurred at 32.317 seconds of the 36-second performance.

Holding one lane's shutter retained its 15 balls and suppressed its 15 notes while the other 61 completed. Removing another lane's bar suppressed its 13 notes while the other 63 completed.

The 1920 × 1080 Chrome recording completed with 76 simulation events, 76 audio callbacks, and 76 audible synthesis triggers. Measured frame intervals during that run had a 16.7 ms median and 17.6 ms 95th percentile; the per-frame physics work had a 3.2 ms 95th percentile. This is one measured machine and browser, not a general hardware benchmark.

The browser UI was also exercised at 390 × 844: whole-machine framing, pause, resume, and reset. Desktop drag inspection disables the automatic tour. Safari and Firefox have not been validated.

## Demo capture

The demo combines `canvas.captureStream(60)` with a stream from the same Web Audio graph used live. H.264/AAC encoding and loudness normalization are the only post-production changes; no notes or trajectories were edited. The source recording is 1920 × 1080 at 60 fps.

In the 3D view, after enabling sound, `window.cylindre.record()` in the browser console restarts and downloads a complete WebM tour. The `?capture` URL option hides the interface for media capture.
