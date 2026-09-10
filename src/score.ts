/** A compact original transcription of Grieg's public-domain opening theme. */
export const LANES = [47, 49, 50, 52, 54, 58, 59, 35, 42] as const;
export const BALL_RADIUS = 0.14;
export const BEAT = 0.43;
export const DURATION = 36;
export const BARREL_PERIOD = DURATION;
export interface ScoreNote {
  time: number;
  lane: number;
  midi: number;
}
const phrase: (number | null)[] = [
  47,
  49,
  50,
  52,
  54,
  50,
  54,
  null,
  52,
  49,
  52,
  null,
  50,
  47,
  50,
  null,
  47,
  49,
  50,
  52,
  54,
  50,
  54,
  59,
  58,
  54,
  50,
  54,
  59,
  null,
  null,
  null,
];
export const SCORE: ScoreNote[] = [];
for (let repeat = 0; repeat < 2; repeat++) {
  phrase.forEach((midi, i) => {
    if (midi !== null)
      SCORE.push({
        time: 0.8 + (repeat * 32 + i) * BEAT,
        lane: LANES.indexOf(midi as (typeof LANES)[number]),
        midi,
      });
  });
  for (let i = 0; i < 32; i += 4) {
    const midi = i % 8 === 0 ? 35 : 42;
    SCORE.push({
      time: 0.8 + (repeat * 32 + i) * BEAT,
      lane: LANES.indexOf(midi),
      midi,
    });
  }
}
// A final descending peal, followed by the tonic in the bass.
[59, 58, 54, 52, 50, 49, 47, 35].forEach((midi, i) =>
  SCORE.push({
    time: 29 + i * 0.28,
    lane: LANES.indexOf(midi as (typeof LANES)[number]),
    midi,
  }),
);
SCORE.sort((a, b) => a.time - b.time || a.lane - b.lane);
export const PINS = SCORE.map((note) => ({
  ...note,
  angle: (note.time / BARREL_PERIOD) * Math.PI * 2,
}));
export const LANE_X = LANES.map((_, i) => (i - (LANES.length - 1) / 2) * 0.8);
