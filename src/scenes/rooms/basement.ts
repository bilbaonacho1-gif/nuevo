import * as THREE from 'three';
import { toTexture } from '../../assets/canvas';
import { photoWall, tapeLabel } from '../../assets/images';
import { createTVStaticMaterial } from '../../components/TVStaticMaterial';
import { buildBackpack, buildBatteryPack, buildCassette } from '../../entities/Actors';
import { boxMesh, buildSlab, buildWall, hitBox, planeMesh, worldBox } from '../builders';
import { CEIL_BASEMENT, FLOOR_BASEMENT } from '../layout';
import { makeFixture } from '../lighting';
import { glowMaterial } from '../materials';
import * as P from '../props';
import { RoomContext } from './context';

const FY = FLOOR_BASEMENT;
const HB = CEIL_BASEMENT - FLOOR_BASEMENT;
const lam = (tex: THREE.Texture) => new THREE.MeshLambertMaterial({ map: tex });

/** ESCALERA + SÓTANO — estantes llenos de cintas, TV con estática, la cuarta cinta. */
export function buildBasement(c: RoomContext): void {
  const { m, batch } = c;

  // --- escalera
  buildWall(batch, { axis: 'z', pos: -0.6, from: -16, to: -20.5, side: 1, floorY: FY, height: 5.6, material: m.concrete });
  buildWall(batch, { axis: 'z', pos: 0.6, from: -16, to: -20.5, side: -1, floorY: FY, height: 5.6, material: m.concrete });
  const steps = P.stairs(m, 1.2, -16.1, 0, FY, 15, 0.28);
  c.static(steps, 0, 0, 0);
  // techo inclinado sobre la escalera
  const len = Math.hypot(4.6, 3.0);
  const slope = new THREE.Mesh(worldBox(1.2, 0.1, len, [3, 3]), m.concrete);
  slope.rotation.x = -Math.atan2(3.0, 4.6);
  // static() sólo fija la rotación en Y: la inclinación en X se conserva
  c.static(slope, 0, 1.15, -18.3, 0);
  const bulbStair = glowMaterial(0xffb070, 2);
  c.static(P.ceilingLamp(m, bulbStair, 0.15, false), 0, 1.8, -17.2);
  c.fixture(makeFixture('stairBulb', 'basement', new THREE.Vector3(0, 1.5, -17.3), 0xff9a50, 4, 5, 'dying', [bulbStair]));

  // --- sótano
  buildSlab(batch, m.concreteFloor, -3.5, 3.5, -27, -20.5, FY - 0.05);
  buildSlab(batch, m.concrete, -3.5, 3.5, -27, -20.5, CEIL_BASEMENT + 0.05);
  buildWall(batch, { axis: 'x', pos: -20.5, from: -3.5, to: 3.5, side: -1, floorY: FY, height: HB, material: m.concrete, openings: [{ at: 0, width: 1.2, top: HB + 1 }] });
  buildWall(batch, { axis: 'x', pos: -27, from: -3.5, to: 3.5, side: 1, floorY: FY, height: HB, material: m.concrete, openings: [{ at: -2.0, width: 0.85, top: 1.95 }] });
  buildWall(batch, { axis: 'z', pos: -3.5, from: -27, to: -20.5, side: 1, floorY: FY, height: HB, material: m.concrete });
  buildWall(batch, { axis: 'z', pos: 3.5, from: -27, to: -20.5, side: -1, floorY: FY, height: HB, material: m.concrete });

  // caños por el techo
  for (const [z, r] of [
    [-21.4, 0.05],
    [-23.8, 0.035],
  ] as const) {
    c.static(P.pipe(m, 7, r), 0, CEIL_BASEMENT - 0.15, z);
  }

  // estantes con cientos de cintas (instanciadas)
  for (const z of [-22.3, -24.2]) {
    const sh = P.shelf(m, 1.7, 2.0, 0.4, 4);
    c.static(sh, -3.22, FY, z, Math.PI / 2, 'vhs_shelf');
    for (let lvl = 0; lvl < 4; lvl++) {
      const row = P.vhsRow(m, 52, 1.6, 17 + lvl * 7 + Math.round(z));
      c.dynamic(row, -3.2, FY + 0.075 + (lvl * 1.92) / 4, z, Math.PI / 2);
    }
  }
  c.hotspot('shelfTapes', c.dynamic(hitBox(0.5, 2.0, 3.8, -3.2, FY + 1.0, -23.25)));

  // TV con estática y silla enfrente (la cuarta cinta está sobre la silla)
  const tvMat = createTVStaticMaterial(1.8);
  c.tvScreens.push(tvMat);
  c.static(P.cardboardBox(m, 0.7, 0.55, 0.5), 2.45, FY, -26.3, -0.63);
  const tv = P.crtTV(m, tvMat, 0.46);
  c.dynamic(tv.group, 2.45, FY + 0.55, -26.3, -0.63);
  c.fixture(makeFixture('basementTV', 'basement', new THREE.Vector3(2.1, FY + 0.85, -25.8), 0xb8c8ff, 5, 5, 'tv'));
  const tvChair = P.chair(m);
  c.dynamic(tvChair, 1.65, FY, -25.25, 2.51);
  const tape4 = buildCassette(toTexture(tapeLabel('TAPE 04', 14), { repeat: false }));
  c.dynamic(tape4, 1.65, FY + 0.475, -25.25, 1.2);
  c.hotspot('tape04', tape4);

  // banco de trabajo con la segunda batería
  c.static(P.table(m, 1.4, 0.6, 0.9), 3.1, FY, -22.4, Math.PI / 2, 'workbench');
  c.static(boxMesh(0.3, 0.12, 0.2, m.metal, 0, 0, 0), 3.15, FY + 0.96, -22.9, 0.3);
  const battery = buildBatteryPack();
  c.dynamic(battery, 3.05, FY + 0.9, -22.1, 1.1);
  c.hotspot('battery2', battery);

  c.static(P.boiler(m), 2.75, FY, -21.25, 0, 'boiler');
  c.static(P.cardboardBox(m, 0.6, 0.5, 0.5), -2.5, FY, -26.4, 0.4);
  c.static(P.cardboardBox(m, 0.5, 0.4, 0.4), -2.45, FY + 0.5, -26.35, -0.2);
  c.static(P.cardboardBox(m, 0.55, 0.45, 0.5), 3.0, FY, -24.1, 0.1);

  const backpack = buildBackpack();
  c.dynamic(backpack, -0.9, FY, -25.7, 0.8);
  c.hotspot('backpack', backpack);

  const bulb = glowMaterial(0xffb070, 3);
  c.static(P.ceilingLamp(m, bulb, 0.3, false), 0, CEIL_BASEMENT, -23.6);
  c.fixture(makeFixture('basementBulb', 'basement', new THREE.Vector3(0, CEIL_BASEMENT - 0.4, -23.6), 0xff9a50, 7, 6, 'dying', [bulb]));

  c.door({ id: 'final', axis: 'x', pos: -27, at: -2.0, floorY: FY, width: 0.85, height: 1.95, swing: 1, locked: true });

  c.hotspot('walk:S1', c.dynamic(hitBox(1.4, 2.2, 1.6, 0, FY + 1.1, -21.5)));
  c.hotspot('walk:S2', c.dynamic(hitBox(1.6, 2.2, 1.6, 1.2, FY + 1.1, -24.6)));
  c.hotspot('walk:stairs', c.dynamic(hitBox(1.1, 2.4, 2.4, 0, -1.0, -18.6)));
}

/** HABITACIÓN FINAL — fotos de todos los que entraron. Una silla. La última cinta. */
export function buildFinalRoom(c: RoomContext): void {
  const { m, batch } = c;
  const ceil = FY + 2.4;
  buildSlab(batch, m.concreteFloor, -3.3, -0.7, -30.2, -27, FY - 0.05);
  buildSlab(batch, m.concrete, -3.3, -0.7, -30.2, -27, ceil + 0.05);
  buildWall(batch, { axis: 'x', pos: -27, from: -3.3, to: -0.7, side: -1, floorY: FY, height: 2.4, material: m.concrete, openings: [{ at: -2.0, width: 0.85, top: 1.95 }] });
  buildWall(batch, { axis: 'x', pos: -30.2, from: -3.3, to: -0.7, side: 1, floorY: FY, height: 2.4, material: m.concrete });
  buildWall(batch, { axis: 'z', pos: -3.3, from: -30.2, to: -27, side: 1, floorY: FY, height: 2.4, material: m.concrete });
  buildWall(batch, { axis: 'z', pos: -0.7, from: -30.2, to: -27, side: -1, floorY: FY, height: 2.4, material: m.concrete });

  const wallTex = toTexture(photoWall(), { repeat: false });
  const wallMat = lam(wallTex);
  const wall = planeMesh(2.4, 1.2, wallMat, 0, 0, 0);
  c.dynamic(wall, -2.0, FY + 1.45, -30.12, 0);
  c.hotspot('photoWall', wall);
  c.static(planeMesh(2.4, 1.1, wallMat, 0, 0, 0), -3.22, FY + 1.4, -28.6, Math.PI / 2);
  c.static(planeMesh(2.4, 1.1, wallMat, 0, 0, 0), -0.78, FY + 1.4, -28.6, -Math.PI / 2);

  const chair = P.chair(m);
  c.dynamic(chair, -2.0, FY, -29.2, 0);
  c.refs.finalChair = chair;
  const tape = buildCassette(toTexture(tapeLabel('LA ÚLTIMA', 15), { repeat: false }));
  c.dynamic(tape, -2.0, FY + 0.475, -29.15, 0.2);
  c.hotspot('tape05', tape);
  c.static(P.tripod(m), -2.95, FY, -29.75, 0.4, 'tripod');

  const bulb = glowMaterial(0xffc890, 2.5);
  c.static(P.ceilingLamp(m, bulb, 0.35, false), -2.0, ceil, -28.7);
  c.fixture(makeFixture('finalBulb', 'final', new THREE.Vector3(-2.0, ceil - 0.45, -28.7), 0xffb070, 5, 5, 'steady', [bulb]));
}
