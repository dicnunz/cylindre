import RAPIER from "@dimforge/rapier3d-compat";
import {
  LANES,
  SCORE,
  DURATION,
  BALL_RADIUS,
  BARREL_PERIOD,
  LANE_X,
  PINS,
} from "./score";
export { BALL_RADIUS } from "./score";
export type Vec3 = [number, number, number];
export interface BoxDescriptor {
  position: Vec3;
  size: Vec3;
  rotation?: [number, number, number, number];
  kind: string;
  lane?: number;
}
export interface Impact {
  tick: number;
  time: number;
  ball: number;
  lane: number;
  midi: number;
  speed: number;
}
export interface MachineOptions {
  holdLane?: number;
  removeBarLane?: number;
}
export class Machine {
  static async create(options: MachineOptions = {}) {
    await RAPIER.init();
    return new Machine(options);
  }
  readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  readonly staticBoxes: BoxDescriptor[] = [];
  readonly staticCylinders: {
    position: Vec3;
    radius: number;
    halfHeight: number;
    lane: number;
    kind: string;
    rotation: [number, number, number, number];
  }[] = [];
  readonly gates: {
    body: RAPIER.RigidBody;
    lane: number;
    kind: string;
    open: number;
  }[] = [];
  readonly balls: { body: RAPIER.RigidBody; id: number; lane: number }[] = [];
  readonly events: Impact[] = [];
  readonly duration = DURATION;
  readonly ballRadius = BALL_RADIUS;
  readonly queue = new RAPIER.EventQueue(true);
  onImpact?: (event: Impact) => void;
  tick = 0;
  get time() {
    return this.tick / 120;
  }
  get phase() {
    return (this.time / BARREL_PERIOD) % 1;
  }
  get done() {
    return this.time >= this.duration;
  }
  private ballByCollider = new Map<number, (typeof this.balls)[number]>();
  private instrumentByCollider = new Map<number, number>();
  private struck = new Set<number>();
  private pinsByLane = LANES.map((_, lane) =>
    PINS.filter((n) => n.lane === lane),
  );
  private constructor(private options: MachineOptions) {
    this.world.timestep = 1 / 120;
    this.world.maxCcdSubsteps = 4;
    this.world.numSolverIterations = 8;
    const box = (
      position: Vec3,
      size: Vec3,
      kind: string,
      lane?: number,
      angle = 0,
    ) => {
      const rotation: [number, number, number, number] = [
        Math.sin(angle / 2),
        0,
        0,
        Math.cos(angle / 2),
      ];
      const desc: BoxDescriptor = { position, size, kind, lane, rotation };
      this.staticBoxes.push(desc);
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...(size.map((v) => v / 2) as Vec3))
          .setTranslation(...position)
          .setRotation({ x: rotation[0], y: 0, z: 0, w: rotation[3] })
          .setFriction(0.32)
          .setRestitution(0.06)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      );
      return collider;
    };
    LANES.forEach((_, lane) => {
      const x = LANE_X[lane],
        count = this.pinsByLane[lane].length;
      // Narrow square transparent magazine. Gaps remain larger than sphere diameter.
      const high = 6.12 + count * 0.29 + 0.4;
      box(
        [x - 0.165, (6.12 + high) / 2, 0],
        [0.04, high - 6.12, 0.34],
        "magazine",
        lane,
      );
      box(
        [x + 0.165, (6.12 + high) / 2, 0],
        [0.04, high - 6.12, 0.34],
        "magazine",
        lane,
      );
      box(
        [x, (6.12 + high) / 2, -0.165],
        [0.34, high - 6.12, 0.04],
        "magazine",
        lane,
      );
      box(
        [x, (6.12 + high) / 2, 0.165],
        [0.34, high - 6.12, 0.04],
        "magazine",
        lane,
      );
      for (const [kind, y] of [
        ["lower", 6.1],
        ["upper", 6.387],
      ] as const) {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, 0),
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.23, 0.003, 0.23)
            .setFriction(0)
            .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
          body,
        );
        this.gates.push({ body, lane, kind, open: 0 });
      }
      for (let i = 0; i < count; i++) {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(x, 6.243 + i * 0.3, 0)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = this.world.createCollider(
          RAPIER.ColliderDesc.ball(BALL_RADIUS)
            .setDensity(7.8)
            .setFriction(0.32)
            .setRestitution(0.08)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          body,
        );
        const ball = { body, id: this.balls.length, lane };
        this.balls.push(ball);
        this.ballByCollider.set(collider.handle, ball);
      }
      const theta = Math.atan2(2.5, 3.1),
        length = Math.hypot(2.5, 3.1);
      for (const offset of [-0.06, 0.06]) {
        const radius = 0.045,
          normalOffset =
            0.2 - Math.sqrt((BALL_RADIUS + radius) ** 2 - 0.06 ** 2);
        const position: Vec3 = [
          x + offset,
          4.45 + Math.cos(theta) * normalOffset,
          1.25 + Math.sin(theta) * normalOffset,
        ];
        const rotation: [number, number, number, number] = [
          Math.sin((theta + Math.PI / 2) / 2),
          0,
          0,
          Math.cos((theta + Math.PI / 2) / 2),
        ];
        this.staticCylinders.push({
          position,
          radius,
          halfHeight: length / 2,
          lane,
          kind: "track-rod",
          rotation,
        });
        // Ideal smooth guide rails: contact constrains the path; gravity supplies motion.
        this.world.createCollider(
          RAPIER.ColliderDesc.cylinder(length / 2, radius)
            .setTranslation(...position)
            .setRotation({ x: rotation[0], y: 0, z: 0, w: rotation[3] })
            .setFriction(0)
            .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
            .setRestitution(0.06),
        );
      }
      // Low safety guards leave the sphere and both load-bearing rails visible.
      box(
        [x - 0.335, 4.56, 1.25],
        [0.045, 0.28, length + 0.08],
        "rail",
        lane,
        theta,
      );
      box(
        [x + 0.335, 4.56, 1.25],
        [0.045, 0.28, length + 0.08],
        "rail",
        lane,
        theta,
      );
      box([x, 5.94, -0.34], [0.69, 0.75, 0.08], "rail", lane);
      let bar: RAPIER.Collider;
      if (lane >= 7) {
        const rotation: [number, number, number, number] = [
          Math.sin(0.045),
          0,
          0,
          Math.cos(0.045),
        ];
        this.staticCylinders.push({
          position: [x, 2.45, 3.65],
          radius: 0.315,
          halfHeight: 0.065,
          lane,
          kind: "drum",
          rotation,
        });
        bar = this.world.createCollider(
          RAPIER.ColliderDesc.cylinder(0.065, 0.315)
            .setTranslation(x, 2.45, 3.65)
            .setRotation({ x: rotation[0], y: 0, z: 0, w: rotation[3] })
            .setFriction(0.32)
            .setRestitution(0.06)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        );
      } else bar = box([x, 2.45, 3.65], [0.63, 0.13, 2.2], "bar", lane, 0.09);
      if (options.removeBarLane === lane) this.world.removeCollider(bar, true);
      else this.instrumentByCollider.set(bar.handle, lane);
      box([x - 0.335, 2.51, 3.65], [0.045, 0.22, 2.4], "rail", lane, 0.09);
      box([x + 0.335, 2.51, 3.65], [0.045, 0.22, 2.4], "rail", lane, 0.09);
    });
    box([0, 1.64, 4.25], [8, 0.18, 4.8], "collector");
    box([0, 2, 6.61], [8, 0.8, 0.14], "collector-wall");
    box([0, 2, 1.88], [8, 0.8, 0.14], "collector-wall");
    box([-3.97, 2, 4.25], [0.14, 0.8, 4.8], "collector-wall");
    box([3.97, 2, 4.25], [0.14, 0.8, 4.8], "collector-wall");
  }
  step() {
    const time = this.time;
    for (const gate of this.gates) {
      const angle = (time / BARREL_PERIOD) * Math.PI * 2;
      let age = Infinity;
      // The same pin angles are rendered on the barrel. Angular cam travel drives
      // the escapement linkage, never the audio or any dynamic sphere transform.
      for (const pin of this.pinsByLane[gate.lane]) {
        if (pin.angle <= angle)
          age = ((angle - pin.angle) * BARREL_PERIOD) / (Math.PI * 2);
        else break;
      }
      // Upper jaw holds the stack while lower jaw releases one ball; then refill.
      const open =
        this.options.holdLane === gate.lane
          ? false
          : gate.kind === "lower"
            ? age >= 0 && age < 0.3
            : age >= 0.4 && age < 0.72;
      const target = open ? 1 : 0;
      gate.open = Math.max(
        0,
        Math.min(1, gate.open + Math.sign(target - gate.open) * 0.06),
      );
      gate.body.setNextKinematicTranslation({
        x: LANE_X[gate.lane],
        y: gate.kind === "lower" ? 6.1 : 6.387,
        z: -gate.open * 0.55,
      });
    }
    const speeds = new Map(
      this.balls.map((b) => [
        b.id,
        Math.hypot(...Object.values(b.body.linvel())),
      ]),
    );
    this.world.step(this.queue);
    this.tick++;
    this.queue.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      const ball = this.ballByCollider.get(a) || this.ballByCollider.get(b);
      const lane =
        this.instrumentByCollider.get(a) ?? this.instrumentByCollider.get(b);
      if (!ball || lane === undefined || this.struck.has(ball.id)) return;
      this.struck.add(ball.id);
      const event = {
        tick: this.tick,
        time: this.time,
        ball: ball.id,
        lane,
        midi: LANES[lane],
        speed: speeds.get(ball.id) || 0,
      };
      this.events.push(event);
      this.onImpact?.(event);
    });
  }
  dispose() {
    this.queue.free();
    this.world.free();
  }
}
