import * as THREE from 'three';
import { toTexture } from '../assets/canvas';
import { clockFace, familyPhoto, newspaper, notePaper, photoWall, tapeLabel } from '../assets/images';
import { getTextures } from '../assets/textures';
import { createTVStaticMaterial } from '../effects/TVStaticMaterial';
import { Door, DoorOptions } from '../entities/Door';
import type { Box2, InteractiveItem, Waypoint } from '../types';
import { StaticBatch, boxMesh, buildSlab, buildWall, planeMesh, WallSpec } from './builders';
import { LampFixture, LightPool, makeFixture } from './lighting';
import { Materials, createMaterials, glowMaterial } from './materials';
import * as P from './props';

/** Altura de techo. */
export const H = 2.9;
/** Posición inicial del jugador (ojos) y hacia dónde mira (-Z). */
export const SPAWN = new THREE.Vector3(0, 1.6, 2.6);

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lam = (tex: THREE.Texture) => new THREE.MeshLambertMaterial({ map: tex });

/**
 * Casa Carvajal: pasillo largo, sala (este), estudio de Salgado (oeste) y el santuario al fondo.
 * Todo procedural. La geometría estática se fusiona por habitación para reducir draw calls.
 */
export class HouseBuilder {
  readonly group = new THREE.Group();
  readonly colliders: Box2[] = [];
  /** Cajas que bloquean la vista de la entidad (paredes, puertas, muebles altos). */
  readonly occluders: THREE.Object3D[] = [];
  readonly interactiveItems: InteractiveItem[] = [];
  readonly doors: Record<string, Door> = {};
  readonly refs: Record<string, THREE.Object3D> = {};
  readonly fixtures: LampFixture[] = [];
  readonly waypoints = new Map<string, Waypoint>();
  lights!: LightPool;
  private batch = new StaticBatch();
  private m: Materials;
  private tvScreens: THREE.ShaderMaterial[] = [];
  private animated: ((dt: number, t: number) => void)[] = [];
  private pendulum: THREE.Object3D | null = null;
  clockRunning = true;

  constructor(scene: THREE.Scene) {
    this.m = createMaterials(getTextures());
    this.group.name = 'casa-carvajal';
    const rooms: [string, () => void][] = [
      ['hallway', () => this.buildHallway()],
      ['living', () => this.buildLivingRoom()],
      ['study', () => this.buildStudy()],
      ['shrine', () => this.buildShrine()],
    ];
    for (const [name, build] of rooms) {
      build();
      const meshes = this.batch.build(this.group, name);
      this.occluders.push(...meshes.filter((mm) => !(mm.material as THREE.Material).transparent));
    }
    for (const d of Object.values(this.doors)) {
      d.pivot.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) this.occluders.push(o);
      });
    }
    this.buildWaypoints();
    scene.add(this.group);
    scene.add(new THREE.HemisphereLight(0x3a4660, 0x120e0a, 0.28));
    this.lights = new LightPool(scene, this.fixtures, 4);
  }

  // ------------------------------------------------------------------ helpers
  private wall(spec: Omit<WallSpec, 'floorY' | 'height'> & { height?: number }): void {
    buildWall(this.batch, { floorY: 0, height: H, colliders: this.colliders, ...spec });
  }

  private slabs(x0: number, x1: number, z0: number, z1: number, floor: THREE.Material): void {
    buildSlab(this.batch, floor, x0, x1, z0, z1, -0.05);
    buildSlab(this.batch, this.m.ceiling, x0, x1, z0, z1, H + 0.05);
  }

  /** Hornea un mueble en la geometría estática y opcionalmente agrega su colisión. */
  private place(obj: THREE.Object3D, x: number, y: number, z: number, rotY = 0, collide?: [number, number]): void {
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    const tmp = new THREE.Group();
    tmp.add(obj);
    this.batch.addGroup(tmp);
    if (collide) this.box(x, z, collide[0], collide[1]);
  }

  private dynamic<T extends THREE.Object3D>(obj: T, x: number, y: number, z: number, rotY = 0): T {
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    this.group.add(obj);
    return obj;
  }

  private box(x: number, z: number, w: number, d: number, enabled?: () => boolean): void {
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, enabled });
  }

  private door(id: string, o: Omit<DoorOptions, 'material' | 'frameMaterial' | 'knobMaterial'>): Door {
    const d = new Door({ ...o, material: this.m.door, frameMaterial: this.m.wood, knobMaterial: this.m.metalLight });
    this.group.add(d.group);
    this.doors[id] = d;
    // la hoja cerrada bloquea el paso
    const t = 0.2;
    if (o.axis === 'x') this.box(o.at, o.pos, o.width, t, () => d.isClosed);
    else this.box(o.pos, o.at, t, o.width, () => d.isClosed);
    return d;
  }

  private item(item: Omit<InteractiveItem, 'collected'>): InteractiveItem {
    const full: InteractiveItem = { ...item, collected: false };
    this.interactiveItems.push(full);
    return full;
  }

  private addFixture(f: LampFixture): LampFixture {
    this.fixtures.push(f);
    return f;
  }

  // ------------------------------------------------------------------ pasillo
  private buildHallway(): void {
    const m = this.m;
    this.slabs(-1.5, 1.5, -18, 4, m.floorWood);
    this.wall({ axis: 'z', pos: -1.5, from: 4, to: -18, side: 1, material: m.wallHall, openings: [{ at: -9.5, width: 1.0, top: 2.15 }] });
    this.wall({ axis: 'z', pos: 1.5, from: 4, to: -18, side: -1, material: m.wallHall, openings: [{ at: -5.5, width: 1.6, top: 2.4 }] });
    this.wall({ axis: 'x', pos: 4, from: -1.5, to: 1.5, side: -1, material: m.wallEntrance, openings: [{ at: 0, width: 1.1, top: 2.2 }] });

    const front = this.door('front', { id: 'front', axis: 'x', pos: 4, at: 0, floorY: 0, width: 1.1, height: 2.2, swing: 1, locked: true });
    void front;
    this.item({ id: 'front', kind: 'door', label: 'PUERTA DE ENTRADA', position: v(0, 1.2, 3.9), reach: 2.2 });

    this.place(P.rug(m, 1.1, 18), 0, 0, -7);
    this.place(P.coatRack(m), -1.1, 0, 3.4, 0, [0.4, 0.4]);
    this.place(P.phoneTable(m), 1.2, 0, 1.0, -Math.PI / 2, [0.4, 0.55]);

    // retratos: uno cambia cuando se lo mira a través de la cámara
    const normal = lam(toTexture(familyPhoto('normal'), { repeat: false }));
    const figure = lam(toTexture(familyPhoto('figure'), { repeat: false }));
    const photo = P.picture(m, 0.62, 0.46, normal);
    this.dynamic(photo.group, -1.415, 1.62, -2.5, Math.PI / 2);
    photo.image.userData.normal = normal;
    photo.image.userData.figure = figure;
    this.refs.portrait = photo.image;
    this.item({ id: 'portrait', kind: 'photo', label: 'FOTOGRAFÍA', position: v(-1.4, 1.62, -2.5), reach: 2.0 });

    const p2 = P.picture(m, 0.5, 0.38, lam(toTexture(familyPhoto('normal'), { repeat: false })));
    this.place(p2.group, 1.415, 1.6, -13, -Math.PI / 2);

    const clock = P.wallClock(m, lam(toTexture(clockFace(), { repeat: false })));
    this.dynamic(clock.group, 1.36, 1.55, -8.4, -Math.PI / 2);
    this.pendulum = clock.pendulum;
    this.refs.clock = clock.group;

    for (const [id, z, mode] of [
      ['hallLamp1', -1.0, 'soft'],
      ['hallLamp2', -12.0, 'broken'],
    ] as const) {
      const bulb = glowMaterial(0xffc98a, 3);
      this.place(P.ceilingLamp(m, bulb, 0.3), 0, H, z);
      this.addFixture(makeFixture(id, 'hallway', v(0, H - 0.42, z), 0xffb070, id === 'hallLamp1' ? 8 : 6, 7, mode, [bulb]));
    }
    const sconceGlow = glowMaterial(0xffb880, 2);
    this.place(P.wallSconce(m, sconceGlow), -1.415, 1.95, -15.5, Math.PI / 2);
    this.addFixture(makeFixture('hallSconce', 'hallway', v(-1.2, 2.0, -15.5), 0xff9a60, 4, 5, 'dying', [sconceGlow]));
  }

  // ------------------------------------------------------------------ sala
  private buildLivingRoom(): void {
    const m = this.m;
    this.slabs(1.5, 9, -9, -2, m.floorWood);
    this.wall({ axis: 'x', pos: -9, from: 1.5, to: 9, side: 1, material: m.wallLiving });
    this.wall({ axis: 'x', pos: -2, from: 1.5, to: 9, side: -1, material: m.wallLiving, openings: [{ at: 6, width: 1.4, top: 2.1, bottom: 0.9 }] });
    this.wall({ axis: 'z', pos: 9, from: -9, to: -2, side: -1, material: m.wallLiving });
    this.wall({ axis: 'z', pos: 1.5, from: -9, to: -2, side: 1, material: m.wallLiving, openings: [{ at: -5.5, width: 1.6, top: 2.4 }] });

    this.place(P.windowUnit(m, 1.4, 1.2, 2.6), 6, 1.5, -2.03, Math.PI);
    this.addFixture(makeFixture('livingMoon', 'living', v(6, 2.0, -2.7), 0x5a78b8, 5, 6, 'steady'));

    // TV con estática: la única luz "viva" de la sala
    this.place(P.tvStandWithVcr(m), 8.5, 0, -5.5, -Math.PI / 2, [0.5, 0.95]);
    const tvMat = createTVStaticMaterial(1.5);
    this.tvScreens.push(tvMat);
    const tv = P.crtTV(m, tvMat, 0.52);
    this.dynamic(tv.group, 8.55, 0.5, -5.6, -Math.PI / 2);
    this.addFixture(makeFixture('livingTV', 'living', v(8.0, 0.9, -5.6), 0xb8c8ff, 5, 5.5, 'tv'));

    this.place(P.coveredSofa(m, 2.1), 4.4, 0, -5.5, Math.PI / 2, [0.95, 2.2]);
    this.place(P.table(m, 1.1, 0.6, 0.45), 6.4, 0, -5.5, Math.PI / 2, [0.65, 1.15]);
    this.place(P.coveredArmchair(m), 8.0, 0, -2.9, -2.4, [0.9, 0.9]);
    this.place(P.shelf(m, 1.6, 1.8, 0.4, 4), 5.2, 0, -8.72, 0, [1.7, 0.45]);
    this.place(P.cardboardBox(m, 0.6, 0.5, 0.5), 2.3, 0, -8.5, 0.2, [0.65, 0.6]);
    this.place(P.cardboardBox(m, 0.45, 0.35, 0.45), 2.35, 0.5, -8.45, -0.3);
    this.place(P.rug(m, 2.6, 1.8), 6.3, 0, -5.5);
    const shade = glowMaterial(0xffb070, 1.5);
    const lamp = P.floorLamp(m, shade);
    this.place(lamp.group, 2.2, 0, -2.6, 0, [0.3, 0.3]);
    this.addFixture(makeFixture('livingLamp', 'living', v(2.2, 1.45, -2.6), 0xffa860, 6, 6, 'soft', [shade]));

    // cinta 1 sobre la mesa ratona
    const tape = this.cassette('CINTA 01', 21);
    this.dynamic(tape, 6.35, 0.455, -5.45, 0.3);
    this.item({ id: 'tape-1', kind: 'tape', label: 'TOMAR CINTA VHS', position: v(6.35, 0.5, -5.45), object: tape, tapeIndex: 0 });

    // batería 1 en el estante
    const bat = this.batteryPack();
    this.dynamic(bat, 5.0, 0.92, -8.68, 0.2);
    this.item({ id: 'battery-1', kind: 'battery', label: 'BATTERY PACK', position: v(5.0, 1.0, -8.7), object: bat, reach: 2.4 });
  }

  // ------------------------------------------------------------------ estudio
  private buildStudy(): void {
    const m = this.m;
    this.slabs(-9, -1.5, -13, -6, m.floorWood);
    this.wall({ axis: 'x', pos: -13, from: -9, to: -1.5, side: 1, material: m.wallBedroom });
    this.wall({ axis: 'x', pos: -6, from: -9, to: -1.5, side: -1, material: m.wallBedroom });
    this.wall({ axis: 'z', pos: -9, from: -13, to: -6, side: 1, material: m.wallBedroom, openings: [{ at: -9.5, width: 1.1, top: 2.1, bottom: 0.9 }] });
    this.wall({ axis: 'z', pos: -1.5, from: -13, to: -6, side: -1, material: m.wallBedroom, openings: [{ at: -9.5, width: 1.0, top: 2.15 }] });

    this.door('study', { id: 'study', axis: 'z', pos: -1.5, at: -9.5, floorY: 0, width: 1.0, height: 2.15, swing: -1, openAngle: 1.6 });
    this.item({ id: 'door-study', kind: 'door', label: 'PUERTA', position: v(-1.5, 1.2, -9.5), reach: 2.0 });

    this.place(P.windowUnit(m, 1.1, 1.2, 2.4), -8.97, 1.5, -9.5, Math.PI / 2);
    this.addFixture(makeFixture('studyMoon', 'study', v(-8.4, 2.0, -9.5), 0x5a78b8, 4, 5.5, 'steady'));

    // escritorio de Salgado
    this.place(P.table(m, 1.6, 0.8, 0.78), -6.3, 0, -11.9, 0, [1.65, 0.85]);
    this.place(P.chair(m), -6.3, 0, -11.1, Math.PI, [0.5, 0.5]);
    const deskGlow = glowMaterial(0xffb080, 1.6);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 0.15, 10, 1, true), deskGlow);
    (shade.material as THREE.Material).side = THREE.DoubleSide;
    this.place(shade, -5.7, 1.0, -12.1);
    this.place(boxMesh(0.03, 0.2, 0.03, m.metal, 0, 0, 0), -5.7, 0.88, -12.1);
    this.addFixture(makeFixture('deskLamp', 'study', v(-5.7, 1.05, -12.0), 0xff9a58, 4, 5, 'soft', [deskGlow]));

    const tape = this.cassette('CINTA 02', 22);
    this.dynamic(tape, -6.6, 0.8, -11.85, -0.4);
    this.item({ id: 'tape-2', kind: 'tape', label: 'TOMAR CINTA VHS', position: v(-6.6, 0.85, -11.85), object: tape, tapeIndex: 1 });

    const report = planeMesh(0.21, 0.28, lam(toTexture(notePaper(31, 12), { repeat: false })), 0, 0, 0);
    report.rotation.x = -Math.PI / 2;
    this.dynamic(report, -5.95, 0.785, -11.8, 0);
    report.rotation.set(-Math.PI / 2, 0, 0.2);
    this.item({ id: 'note-report', kind: 'note', label: 'INFORME', position: v(-5.95, 0.8, -11.8) });

    // biblioteca con la segunda batería
    this.place(P.shelf(m, 1.8, 2.2, 0.4, 5), -3.2, 0, -12.75, 0, [1.9, 0.45]);
    for (let i = 0; i < 5; i++) {
      const row = P.vhsRow(m, 30, 1.6, 40 + i * 9);
      row.position.set(-3.2, 0.075 + (i * 2.12) / 5, -12.75);
      this.group.add(row);
    }
    const bat = this.batteryPack();
    this.dynamic(bat, -2.7, 1.76, -12.6, -0.3);
    this.item({ id: 'battery-2', kind: 'battery', label: 'BATTERY PACK', position: v(-2.7, 1.85, -12.6), object: bat, reach: 2.4 });

    // pared de investigación: fotos de cuadros de video, todas con la figura detrás
    const board = planeMesh(2.4, 1.2, lam(toTexture(photoWall(), { repeat: false })), 0, 0, 0);
    this.dynamic(board, -5.5, 1.55, -6.085, Math.PI);
    this.item({ id: 'board', kind: 'note', label: 'PARED DE FOTOS', position: v(-5.5, 1.55, -6.1), reach: 2.6 });
    const clipping = planeMesh(0.26, 0.34, lam(toTexture(newspaper(), { repeat: false })), 0, 0, 0);
    this.dynamic(clipping, -3.9, 1.5, -6.08, Math.PI);
    this.item({ id: 'clipping', kind: 'note', label: 'RECORTE DE DIARIO', position: v(-3.9, 1.5, -6.1) });

    this.place(P.cardboardBox(m, 0.6, 0.45, 0.5), -8.4, 0, -6.6, 0.3, [0.65, 0.55]);
    this.place(P.rug(m, 2.2, 1.5), -5.8, 0, -9.4);
  }

  // ------------------------------------------------------------------ santuario
  private buildShrine(): void {
    const m = this.m;
    this.slabs(-4.5, 4.5, -25, -18, m.concreteFloor);
    this.wall({ axis: 'x', pos: -18, from: -4.5, to: 4.5, side: -1, material: m.concrete, openings: [{ at: 0, width: 1.6, top: 2.4 }] });
    this.wall({ axis: 'x', pos: -18, from: -1.5, to: 1.5, side: 1, material: m.wallHall, openings: [{ at: 0, width: 1.6, top: 2.4 }] });
    this.wall({ axis: 'x', pos: -25, from: -4.5, to: 4.5, side: 1, material: m.concrete, openings: [{ at: 0, width: 1.2, top: 2.3 }] });
    this.wall({ axis: 'z', pos: -4.5, from: -25, to: -18, side: 1, material: m.concrete });
    this.wall({ axis: 'z', pos: 4.5, from: -25, to: -18, side: -1, material: m.concrete, openings: [{ at: -21.5, width: 1.4, top: 2.2, bottom: 1.0 }] });

    // ventana tapiada: la luna se filtra entre tablas
    this.place(P.windowUnit(m, 1.4, 1.2, 2.2), 4.47, 1.6, -21.5, -Math.PI / 2);
    for (let b = 0; b < 4; b++) {
      const plank = boxMesh(0.04, 0.16, 1.7, m.wood, 0, 0, 0);
      plank.rotation.x = b % 2 === 0 ? 0.08 : -0.06;
      this.place(plank, 4.38, 1.15 + b * 0.3, -21.5);
    }
    this.addFixture(makeFixture('shrineMoon', 'shrine', v(3.8, 2.0, -21.5), 0x5a78b8, 4, 6, 'steady'));

    // puerta de salida sellada
    this.door('exit', { id: 'exit', axis: 'x', pos: -25, at: 0, floorY: 0, width: 1.2, height: 2.3, swing: 1, locked: true });
    this.item({ id: 'exit', kind: 'exit', label: 'PUERTA DE SALIDA', position: v(0, 1.2, -24.9), reach: 2.4 });

    // altar con la tercera cinta, círculo de tiza y velas
    this.place(boxMesh(1.3, 0.9, 0.8, m.wood, 0, 0, 0), 0, 0.45, -22.3, 0, [1.35, 0.85]);
    const circle = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.56, 48), new THREE.MeshBasicMaterial({ color: 0x3a1210, side: THREE.DoubleSide }));
    circle.rotation.x = -Math.PI / 2;
    this.place(circle, 0, 0.012, -22.3);
    const candleGlow = glowMaterial(0xffb060, 4);
    for (const [x, z] of [
      [-0.5, -22.05],
      [0.5, -22.05],
      [-0.4, -22.55],
      [0.45, -22.6],
    ]) {
      this.place(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.18, 8), m.enamel), x, 0.99, z);
      this.place(new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), candleGlow), x, 1.1, z);
    }
    this.addFixture(makeFixture('candles', 'shrine', v(0, 1.3, -22.0), 0xff9440, 4, 5, 'soft', [candleGlow]));

    const tape = this.cassette('LA ÚLTIMA', 23);
    this.dynamic(tape, 0.05, 0.915, -22.25, 0.15);
    this.item({ id: 'tape-3', kind: 'tape', label: 'TOMAR CINTA VHS', position: v(0.05, 0.95, -22.25), object: tape, tapeIndex: 2 });

    // el archivo de la entidad: cientos de cintas
    for (const z of [-19.6, -21.6, -23.6]) {
      this.place(P.shelf(m, 1.8, 2.0, 0.4, 4), -4.22, 0, z, Math.PI / 2, [0.45, 1.85]);
      for (let lvl = 0; lvl < 4; lvl++) {
        const row = P.vhsRow(m, 50, 1.7, 60 + lvl * 13 + Math.round(-z));
        row.position.set(-4.2, 0.075 + (lvl * 1.92) / 4, z);
        row.rotation.y = Math.PI / 2;
        this.group.add(row);
      }
    }
    this.place(P.chair(m), 2.6, 0, -23.8, -2.4, [0.5, 0.5]);
    this.place(P.tripod(m), 3.4, 0, -19.0, 0.4, [0.5, 0.5]);
  }

  // ------------------------------------------------------------------ objetos
  private cassette(label: string, seed: number): THREE.Group {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.188, 0.025, 0.104), new THREE.MeshLambertMaterial({ color: 0x121212 }));
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.04), new THREE.MeshLambertMaterial({ map: toTexture(tapeLabel(label, seed), { repeat: false }) }));
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(0, 0.0131, -0.02);
    g.add(shell, lbl);
    return g;
  }

  private batteryPack(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.07), new THREE.MeshLambertMaterial({ color: 0x202226 }));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.02, 0.072), new THREE.MeshLambertMaterial({ color: 0xb8a040 }));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), glowMaterial(0x40ff60, 2));
    body.position.y = strip.position.y = 0.025;
    led.position.set(0.04, 0.052, 0.025);
    g.add(body, strip, led);
    return g;
  }

  // ------------------------------------------------------------------ rutas de la entidad
  private buildWaypoints(): void {
    const add = (id: string, room: string, x: number, z: number, links: string[]) => this.waypoints.set(id, { id, room, position: v(x, 0, z), links });
    add('H0', 'hallway', 0, 2.4, ['H1']);
    add('H1', 'hallway', 0, -1.5, ['H0', 'H2']);
    add('H2', 'hallway', 0, -5.5, ['H1', 'H3', 'L0']);
    add('H3', 'hallway', 0, -9.5, ['H2', 'H4', 'S0']);
    add('H4', 'hallway', 0, -13.2, ['H3', 'H5']);
    add('H5', 'hallway', 0, -16.8, ['H4', 'R0']);
    add('L0', 'living', 2.6, -5.5, ['H2', 'L1', 'L4']);
    add('L1', 'living', 3.6, -3.0, ['L0', 'L2']);
    add('L2', 'living', 7.6, -3.6, ['L1', 'L3']);
    add('L3', 'living', 7.4, -7.9, ['L2', 'L4']);
    add('L4', 'living', 3.4, -7.9, ['L3', 'L0']);
    add('S0', 'study', -2.6, -9.5, ['H3', 'S1', 'S4']);
    add('S1', 'study', -4.2, -7.2, ['S0', 'S2']);
    add('S2', 'study', -8.2, -7.4, ['S1', 'S3']);
    add('S3', 'study', -8.2, -11.6, ['S2', 'S4']);
    add('S4', 'study', -4.4, -11.0, ['S3', 'S0']);
    add('R0', 'shrine', 0, -19.2, ['H5', 'R1', 'R2']);
    add('R1', 'shrine', -2.9, -20.3, ['R0', 'R3']);
    add('R2', 'shrine', 3.0, -20.6, ['R0', 'R4']);
    add('R3', 'shrine', -2.8, -24.1, ['R1', 'R5']);
    add('R4', 'shrine', 3.0, -24.0, ['R2', 'R5']);
    add('R5', 'shrine', 0, -24.1, ['R3', 'R4']);
  }

  /** Habitación en la que está un punto. */
  roomAt(p: THREE.Vector3): string {
    if (p.z < -18) return 'shrine';
    if (p.x > 1.5) return 'living';
    if (p.x < -1.5) return 'study';
    return 'hallway';
  }

  stopClock(): void {
    this.clockRunning = false;
  }

  fixture(id: string): LampFixture | undefined {
    return this.lights.get(id);
  }

  update(dt: number, t: number, focus: THREE.Vector3): void {
    this.lights.update(dt, t, focus);
    for (const d of Object.values(this.doors)) d.update(dt);
    for (const s of this.tvScreens) s.uniforms.uTime.value = t;
    for (const fn of this.animated) fn(dt, t);
    if (this.pendulum && this.clockRunning) this.pendulum.rotation.z = Math.sin(t * Math.PI) * 0.18;
  }
}
