import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Machine } from "./physics";
import { LANES, SCORE, DURATION } from "./score";

type V3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
export class MachineView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(39, 1, 0.1, 100);
  controls: OrbitControls;
  machine: Machine;
  root = new THREE.Group();
  barrel = new THREE.Group();
  wheels: THREE.Group[] = [];
  ballMeshes: THREE.InstancedMesh;
  gateMeshes: THREE.Mesh[] = [];
  gateLinks: THREE.Mesh[] = [];
  bars = new Map<number, THREE.Mesh>();
  strikes = new Map<number, number>();
  mode: "Tour" | "Overview" | "Inspect" = "Tour";
  private staticParts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private dummy = new THREE.Object3D();
  private aim = new THREE.Vector3(0, 4, 0.7);
  private mats: Record<string, THREE.MeshStandardMaterial>;
  constructor(machine: Machine, host: HTMLElement) {
    this.machine = machine;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color("#182023");
    this.scene.fog = new THREE.Fog("#182023", 28, 65);
    this.scene.add(this.root);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.045).texture;
    this.scene.environmentIntensity = 0.7;
    room.dispose();
    pmrem.dispose();
    const grain = this.grainTexture();
    this.mats = {
      brass: new THREE.MeshStandardMaterial({
        color: "#b69752",
        metalness: 0.82,
        roughness: 0.29,
      }),
      edge: new THREE.MeshStandardMaterial({
        color: "#dfc58c",
        metalness: 0.8,
        roughness: 0.23,
      }),
      dark: new THREE.MeshStandardMaterial({
        color: "#243638",
        metalness: 0.72,
        roughness: 0.3,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: "#c4d3d5",
        metalness: 0.95,
        roughness: 0.17,
      }),
      wood: new THREE.MeshStandardMaterial({
        color: "#4d2f1c",
        map: grain,
        roughness: 0.48,
        metalness: 0.03,
      }),
      black: new THREE.MeshStandardMaterial({
        color: "#151c1d",
        roughness: 0.7,
      }),
      bar: new THREE.MeshStandardMaterial({
        color: "#dfc183",
        metalness: 0.78,
        roughness: 0.29,
      }),
      track: new THREE.MeshStandardMaterial({
        color: "#294a4a",
        metalness: 0.75,
        roughness: 0.3,
      }),
      glass: new THREE.MeshStandardMaterial({
        color: "#bedcd8",
        metalness: 0.08,
        roughness: 0.12,
        transparent: true,
        opacity: 0.035,
        depthWrite: false,
      }),
      wall: new THREE.MeshStandardMaterial({
        color: "#a8b9b4",
        metalness: 0.62,
        roughness: 0.27,
      }),
    };
    this.lights();
    this.structure();
    this.physicsGeometry();
    this.programBarrel();
    this.optimize(this.barrel);
    for (const w of this.wheels) this.optimize(w);
    this.flush();
    this.ballMeshes = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.14, 24, 16),
      this.mats.steel,
      machine.balls.length,
    );
    this.ballMeshes.castShadow = true;
    this.ballMeshes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.ballMeshes);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.copy(this.aim);
    this.controls.minDistance = 4;
    this.controls.maxDistance = 50;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.22;
    this.controls.addEventListener("start", () => {
      this.mode = "Inspect";
      document.querySelector("#camera")!.textContent = "Inspect";
    });
    this.resize();
    this.camera.position.set(
      ...((this.camera.aspect < 1 ? [12, 13, 39] : [12, 11.5, 19]) as V3),
    );
    this.controls.update();
  }
  grainTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    let seed = 712;
    for (let x = 0; x < 128; x++) {
      seed = (seed * 16807) % 2147483647;
      const v = 155 + (seed % 60);
      ctx.fillStyle = `rgb(${v},${v * 0.85},${v * 0.66})`;
      ctx.fillRect(x, 0, 1, 512);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 1);
    return texture;
  }
  add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: V3 = [0, 0, 0],
    quat?: THREE.Quaternion,
    parent?: THREE.Object3D,
  ) {
    if (parent) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      if (quat) m.quaternion.copy(quat);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        quat ?? new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    const parts = this.staticParts.get(mat) ?? [];
    parts.push(g);
    this.staticParts.set(mat, parts);
    return null;
  }
  box(
    size: V3,
    pos: V3,
    mat: THREE.Material,
    rounded = 0.025,
    parent?: THREE.Object3D,
  ) {
    return this.add(
      new RoundedBoxGeometry(...size, 2, rounded),
      mat,
      pos,
      undefined,
      parent,
    );
  }
  rod(a: V3, b: V3, r: number, mat: THREE.Material, parent?: THREE.Object3D) {
    const av = new THREE.Vector3(...a),
      bv = new THREE.Vector3(...b),
      delta = bv.clone().sub(av);
    return this.add(
      new THREE.CylinderGeometry(r, r, delta.length(), 12),
      mat,
      av.add(bv).multiplyScalar(0.5).toArray() as V3,
      new THREE.Quaternion().setFromUnitVectors(UP, delta.normalize()),
      parent,
    );
  }
  ring(
    r: number,
    t: number,
    pos: V3,
    mat: THREE.Material,
    parent?: THREE.Object3D,
    axis = "x",
  ) {
    return this.add(
      new THREE.TorusGeometry(r, t, 10, 72),
      mat,
      pos,
      axis === "x"
        ? new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2)
        : new THREE.Quaternion(),
      parent,
    );
  }
  lights() {
    this.scene.add(new THREE.HemisphereLight("#d6e6f0", "#352d25", 0.7));
    const key = new THREE.DirectionalLight("#fff0d6", 2.5);
    key.position.set(-5, 13, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {
      left: -10,
      right: 10,
      top: 12,
      bottom: -7,
      near: 1,
      far: 40,
    });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.018;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight("#a3d1e5", 2.3);
    rim.position.set(5, 9, -6);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight("#ffd395", 0.6);
    fill.position.set(0, 3, 10);
    this.scene.add(fill);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({
        color: "#222c2e",
        roughness: 0.57,
        metalness: 0.15,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.13;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }
  structure() {
    const { wood, brass, edge, dark, black } = this.mats;
    this.box([9.8, 0.32, 10], [0, 0.12, 1.7], wood, 0.12);
    this.box([9.9, 0.055, 10.08], [0, 0.29, 1.7], brass, 0.02);
    this.box([9.55, 0.13, 9.75], [0, 0.38, 1.7], dark, 0.05);
    for (const x of [-4.25, 4.25]) {
      for (const z of [-1.75, 3.6]) {
        this.box([0.4, 0.22, 0.5], [x, 0.5, z], brass);
        this.box([0.23, 5.8, 0.25], [x, 3.5, z], wood);
        this.box(
          [0.055, 5.7, 0.28],
          [x + Math.sign(x) * 0.145, 3.5, z],
          brass,
          0.01,
        );
        this.box([0.4, 0.18, 0.45], [x, 6.4, z], brass);
      }
      this.rod([x, 0.7, -1.75], [x, 5.8, 3.6], 0.04, brass);
      this.rod([x, 0.7, 3.6], [x, 5.8, -1.75], 0.04, brass);
      this.box([0.24, 0.24, 6], [x, 6.5, 0.8], wood);
      this.box([0.25, 0.11, 6], [x, 6.65, 0.8], brass);
      for (let z = -1.7; z < 4; z += 0.65)
        this.add(new THREE.CylinderGeometry(0.038, 0.038, 0.025, 6), edge, [
          x,
          6.72,
          z,
        ]);
    }
    for (const z of [-1.75, 3.6]) {
      this.box([8.5, 0.23, 0.25], [0, 1, z], wood);
      this.box([8.5, 0.09, 0.3], [0, 1.14, z], brass);
    }
    this.box([8.6, 0.25, 0.25], [0, 6.5, -1.75], wood);
    for (const x of [-4.25, 4.25]) {
      this.box([0.55, 1.8, 0.52], [x, 7.1, -1.75], wood, 0.06);
      this.ring(0.3, 0.08, [x, 7.35, -1.75], brass);
    }
    this.rod([-4.65, 7.35, -1.75], [4.65, 7.35, -1.75], 0.12, brass);
    // Paired flywheels share the powered shaft with the programming barrel.
    for (const x of [-4.55, 4.55]) {
      const g = new THREE.Group();
      g.position.set(x, 7.35, -1.75);
      this.root.add(g);
      this.wheels.push(g);
      this.ring(1.3, 0.095, [0, 0, 0], brass, g);
      this.ring(1.15, 0.035, [0, 0, 0], edge, g);
      this.rod([-0.13, 0, 0], [0.13, 0, 0], 0.27, dark, g);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        this.rod(
          [0, 0.22 * Math.cos(a), 0.22 * Math.sin(a)],
          [0, 1.26 * Math.cos(a), 1.26 * Math.sin(a)],
          0.055,
          brass,
          g,
        );
      }
      for (let i = 0; i < 56; i++) {
        const a = (i * Math.PI) / 28;
        const tooth = this.box(
          [0.18, 0.11, 0.12],
          [0, 1.32 * Math.cos(a), 1.32 * Math.sin(a)],
          edge,
          0.012,
          g,
        )!;
        tooth.rotation.x = a;
      }
    }
    // Engraved maker plate is part of the object, not a HUD.
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#a98a4a";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = "#302c23";
    ctx.textAlign = "center";
    ctx.font = "38px Georgia";
    ctx.fillText("CYLINDRE", 256, 59);
    ctx.font = "14px Arial";
    ctx.fillText("ÉTUDE POUR BILLES ET CYLINDRE", 256, 93);
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.41),
      new THREE.MeshStandardMaterial({
        map: new THREE.CanvasTexture(c),
        metalness: 0.45,
        roughness: 0.4,
      }),
    );
    plaque.position.set(0, 0.72, 4.52);
    this.root.add(plaque);
    this.box([1.78, 0.51, 0.04], [0, 0.72, 4.5], black);
  }
  physicsGeometry() {
    for (const box of this.machine.staticBoxes) {
      const { kind, lane } = box;
      const mat =
        kind === "bar"
          ? this.mats.bar
          : kind.includes("wall")
            ? this.mats.dark
            : kind.includes("magazine")
              ? this.mats.glass
              : kind.includes("tray")
                ? this.mats.dark
                : this.mats.track;
      const geo = new THREE.BoxGeometry(...box.size);
      const quat = box.rotation
        ? new THREE.Quaternion(...box.rotation)
        : undefined;
      if (kind === "bar") {
        const m = this.add(geo, mat.clone(), box.position, quat, this.root)!;
        this.bars.set(lane!, m);
        const [x, y, z] = box.position;
        // Air columns suggest tuning; the rigid bar collider is the sound source.
        const len = 1.45 - (lane ?? 0) * 0.07;
        for (const dz of [-0.24, 0.24]) {
          this.rod(
            [x, y - 0.19, z + dz],
            [x, y - len, z + dz],
            0.13,
            this.mats.brass,
          );
          this.ring(
            0.14,
            0.025,
            [x, y - len, z + dz],
            this.mats.edge,
            undefined,
            "z",
          )?.rotateX(Math.PI / 2);
        }
        for (const dx of [-0.23, 0.23])
          this.box(
            [0.07, 0.08, 0.55],
            [x + dx, y - 0.12, z],
            this.mats.black,
            0.01,
          );
        const c = document.createElement("canvas");
        c.width = 128;
        c.height = 64;
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#d4c099";
        ctx.font = "22px Georgia";
        ctx.textAlign = "center";
        const midi = LANES[lane ?? 0];
        ctx.fillText(
          ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][
            midi % 12
          ],
          64,
          42,
        );
        const label = new THREE.Mesh(
          new THREE.PlaneGeometry(0.34, 0.17),
          new THREE.MeshBasicMaterial({
            map: new THREE.CanvasTexture(c),
            transparent: true,
          }),
        );
        label.position.set(x, y + 0.02, z + 0.8);
        label.rotation.x = -Math.PI / 2;
        this.root.add(label);
      } else this.add(geo, mat, box.position, quat);
    }
    for (const part of this.machine.staticCylinders) {
      const drum = part.kind === "drum";
      const geo = new THREE.CylinderGeometry(
        part.radius,
        part.radius,
        part.halfHeight * 2,
        drum ? 64 : 12,
      );
      const q = new THREE.Quaternion(...part.rotation);
      if (drum) {
        const m = this.add(
          geo,
          this.mats.bar.clone(),
          part.position,
          q,
          this.root,
        )!;
        this.bars.set(part.lane, m);
        const [x, y, z] = part.position;
        this.add(
          new THREE.CylinderGeometry(
            part.radius * 0.94,
            part.radius * 0.73,
            0.58,
            48,
          ),
          this.mats.wood,
          [x, y - 0.33, z],
        );
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          this.rod(
            [x + Math.sin(a) * 0.27, y - 0.55, z + Math.cos(a) * 0.27],
            [x + Math.sin(a) * 0.3, y - 0.06, z + Math.cos(a) * 0.3],
            0.012,
            this.mats.brass,
          );
        }
      } else this.add(geo, this.mats.steel, part.position, q);
    }
    for (const gate of this.machine.gates) {
      const m = this.box(
        [0.46, 0.006, 0.46],
        [0, 0, 0],
        this.mats.edge,
        0.012,
        this.root,
      )!;
      this.gateMeshes.push(m);
      const link = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 1, 12),
        this.mats.brass,
      );
      link.castShadow = true;
      this.root.add(link);
      this.gateLinks.push(link);
    }
    for (let lane = 0; lane < LANES.length; lane++) {
      const x = (lane - (LANES.length - 1) / 2) * 0.8;
      // Vertical bracing and cross ties keep the magazine and rails structurally legible.
      this.rod([x, 1.15, 2.9], [x, 2.3, 2.9], 0.055, this.mats.brass);
      this.rod([x, 1.15, -0.2], [x, 5.7, -0.2], 0.04, this.mats.dark);
      this.rod([x, 6.2, -0.24], [x, 7.35, -0.65], 0.035, this.mats.brass);

      const count = SCORE.filter((n) => n.lane === lane).length;
      const high = 6.12 + count * 0.29 + 0.4;
      for (const dx of [-0.185, 0.185])
        for (const z of [-0.185, 0.185])
          this.rod([x + dx, 6.1, z], [x + dx, high, z], 0.019, this.mats.brass);
      for (const y of [6.55, high]) {
        this.box([0.43, 0.045, 0.035], [x, y, -0.2], this.mats.edge, 0.005);
        this.box([0.43, 0.045, 0.035], [x, y, 0.2], this.mats.edge, 0.005);
        this.box([0.035, 0.045, 0.43], [x - 0.2, y, 0], this.mats.edge, 0.005);
        this.box([0.035, 0.045, 0.43], [x + 0.2, y, 0], this.mats.edge, 0.005);
      }
      // Cantilevered escapement carriage attached to the barrel frame.
      this.box([0.55, 0.07, 0.14], [x, 6, -0.38], this.mats.dark, 0.01);
      this.rod([x, 6, -0.38], [x, 6, -1.75], 0.045, this.mats.brass);
      this.rod([x, 6, -1.75], [x, 6.5, -1.75], 0.04, this.mats.brass);
      this.rod([x, 7.35, -0.55], [x, 6.38, -0.55], 0.028, this.mats.edge);
      this.ring(0.065, 0.02, [x, 7.35, -0.57], this.mats.dark);
      // Side supports and cross bolts under the gravity trough.
      for (const z of [0.3, 1.25, 2.2]) {
        const y = 4.45 - ((z - 1.25) * 2.5) / 3.1;
        this.box([0.76, 0.06, 0.12], [x, y - 0.12, z], this.mats.dark, 0.015);
        for (const dx of [-0.37, 0.37])
          this.add(
            new THREE.CylinderGeometry(0.035, 0.035, 0.045, 6),
            this.mats.edge,
            [x + dx, y - 0.065, z],
          );
      }
    }
  }
  programBarrel() {
    const g = this.barrel;
    g.position.set(0, 7.35, -1.75);
    this.root.add(g);
    this.add(
      new THREE.CylinderGeometry(1.02, 1.02, 7.1, 96, 1, true),
      this.mats.wood,
      [0, 0, 0],
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        Math.PI / 2,
      ),
      g,
    );
    for (let lane = 0; lane < LANES.length; lane++) {
      const x = (lane - (LANES.length - 1) / 2) * 0.8;
      this.ring(1.028, 0.013, [x, 0, 0], this.mats.brass, g);
    }
    for (const x of [-3.6, 3.6]) {
      this.add(
        new THREE.CylinderGeometry(1.08, 1.08, 0.13, 96),
        this.mats.brass,
        [x, 0, 0],
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          Math.PI / 2,
        ),
        g,
      );
      this.ring(1.06, 0.025, [x, 0, 0], this.mats.edge, g);
    }
    for (const note of SCORE) {
      const a = (-note.time / DURATION) * Math.PI * 2;
      const x = (note.lane - (LANES.length - 1) / 2) * 0.8;
      this.rod(
        [x, Math.sin(a) * 1.025, Math.cos(a) * 1.025],
        [x, Math.sin(a) * 1.17, Math.cos(a) * 1.17],
        0.035,
        this.mats.edge,
        g,
      );
    }
  }
  optimize(group: THREE.Group) {
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const child of [...group.children])
      if (child instanceof THREE.Mesh) {
        child.updateMatrix();
        const geo = child.geometry.index
          ? child.geometry.toNonIndexed()
          : child.geometry.clone();
        geo.applyMatrix4(child.matrix);
        const list = parts.get(child.material) ?? [];
        list.push(geo);
        parts.set(child.material, list);
        group.remove(child);
        child.geometry.dispose();
      }
    for (const [mat, geos] of parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      for (const geo of geos) geo.dispose();
    }
  }
  flush() {
    for (const [mat, parts] of this.staticParts) {
      const geo = mergeGeometries(parts, false);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !mat.transparent;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      for (const p of parts) p.dispose();
    }
    this.staticParts.clear();
  }
  impact(lane: number, time: number) {
    this.strikes.set(lane, time);
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  render(dt: number) {
    for (let i = 0; i < this.machine.balls.length; i++) {
      const body = this.machine.balls[i].body,
        p = body.translation(),
        q = body.rotation();
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.quaternion.set(q.x, q.y, q.z, q.w);
      this.dummy.updateMatrix();
      this.ballMeshes.setMatrixAt(i, this.dummy.matrix);
    }
    this.ballMeshes.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.machine.gates.length; i++) {
      const p = this.machine.gates[i].body.translation();
      this.gateMeshes[i].position.set(p.x, p.y, p.z);
      const link = this.gateLinks[i];
      const from = new THREE.Vector3(p.x, p.y, -0.95),
        to = new THREE.Vector3(p.x, p.y, p.z);
      const delta = to.clone().sub(from);
      link.position.copy(from.add(to).multiplyScalar(0.5));
      link.quaternion.setFromUnitVectors(UP, delta.clone().normalize());
      link.scale.y = delta.length();
    }
    this.barrel.rotation.x = -this.machine.phase * Math.PI * 2;
    for (const w of this.wheels) w.rotation.x = this.barrel.rotation.x;
    for (const [lane, m] of this.bars) {
      const age = this.machine.time - (this.strikes.get(lane) ?? -100);
      (m.material as THREE.MeshStandardMaterial).emissive.set("#d9a34b");
      (m.material as THREE.MeshStandardMaterial).emissiveIntensity =
        age < 0.22 ? 0.18 * Math.exp(-age * 14) : 0;
    }
    if (this.mode !== "Inspect") {
      const t = this.machine.time;
      const portrait = this.camera.aspect < 1;
      let position: V3, target: V3;
      if (this.mode === "Overview" || portrait) {
        position = portrait ? [12, 13, 39] : [11, 11.5, 19];
        target = [0, 5, 1.3];
      } else {
        // A continuous dolly arc slows above the strike bed, then returns to the whole machine.
        const cycle = (t % DURATION) / DURATION;
        const close = Math.pow(Math.sin(cycle * Math.PI), 4);
        const az = 0.5 + Math.sin(cycle * Math.PI * 2) * 0.16;
        const distance = 23 - close * 12;
        position = [
          Math.sin(az) * distance,
          11.6 - close * 4.6,
          Math.cos(az) * distance,
        ];
        target = [
          Math.sin(cycle * Math.PI * 2) * 0.8,
          4.8 - close * 1.5,
          0.6 + close * 1.8,
        ];
      }
      const blend = 1 - Math.exp(-Math.min(dt, 0.1) * 1.7);
      this.camera.position.lerp(new THREE.Vector3(...position), blend);
      this.controls.target.lerp(new THREE.Vector3(...target), blend);
    }
    this.controls.update();
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }
  beginTour() {
    this.mode = "Tour";
    this.camera.position.set(11, 11.6, 20);
    this.controls.target.set(0, 4.8, 0.6);
    this.controls.update();
  }
  reset(machine: Machine) {
    this.machine = machine;
    this.strikes.clear();
  }
}
