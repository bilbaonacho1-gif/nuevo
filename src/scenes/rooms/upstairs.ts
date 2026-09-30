import * as THREE from 'three';
import { toTexture } from '../../assets/canvas';
import { childDrawing, clockFace, familyPhoto, newspaper, notePaper, stickyNote, tapeLabel } from '../../assets/images';
import { buildBatteryPack, buildCamcorder, buildCassette, buildKey } from '../../entities/Actors';
import { boxMesh, buildSlab, buildWall, hitBox, planeMesh } from '../builders';
import { CEIL_UP } from '../layout';
import { makeFixture } from '../lighting';
import { glowMaterial } from '../materials';
import * as P from '../props';
import { RoomContext } from './context';

const H = CEIL_UP;
const lam = (tex: THREE.Texture) => new THREE.MeshLambertMaterial({ map: tex });

/** ENTRADA — donde está la cámara. */
export function buildEntrance(c: RoomContext): void {
  const { m, batch } = c;
  buildSlab(batch, m.floorWood, -2, 2, -3, 1.5, -0.05);
  buildSlab(batch, m.ceiling, -2, 2, -3, 1.5, H + 0.05);
  buildWall(batch, { axis: 'x', pos: 1.5, from: -2, to: 2, side: -1, floorY: 0, height: H, material: m.wallEntrance, openings: [{ at: 0, width: 1.0, top: 2.1 }] });
  buildWall(batch, { axis: 'z', pos: -2, from: -3, to: 1.5, side: 1, floorY: 0, height: H, material: m.wallEntrance, openings: [{ at: -0.6, width: 0.8, top: 2.0, bottom: 1.0 }] });
  buildWall(batch, { axis: 'z', pos: 2, from: -3, to: 1.5, side: -1, floorY: 0, height: H, material: m.wallEntrance });
  buildWall(batch, { axis: 'x', pos: -3, from: -2, to: 2, side: 1, floorY: 0, height: H, material: m.wallEntrance, openings: [{ at: 0, width: 1.5, top: 2.3 }] });

  // exterior: porche y noche detrás de la puerta
  buildSlab(batch, m.concreteFloor, -3, 3, 1.5, 5, -0.12);
  const night = planeMesh(10, 6, m.windowGlass, 0, 2.2, 5.5, Math.PI);
  c.static(night, 0, 2.2, 5.5, Math.PI);
  const sideWin = P.windowUnit(m, 0.8, 1.0, 1.6);
  c.static(sideWin, -1.97, 1.5, -0.6, Math.PI / 2);

  const front = c.door({ id: 'front', axis: 'x', pos: 1.5, at: 0, floorY: 0, width: 1.0, height: 2.1, swing: 1, openAngle: 1.25, open: true });
  void front;

  // mesa de entrada con la cámara
  const t = P.table(m, 0.9, 0.38, 0.8);
  c.static(t, 1.76, 0, -1.2, Math.PI / 2, 'console_table');
  const cam = buildCamcorder(1);
  const camGroup = c.dynamic(cam.group, 1.72, 0.8, -1.15, -2.2);
  const note = planeMesh(0.07, 0.05, lam(toTexture(stickyNote('NO LA APAGUES'), { repeat: false })), 0, 0.132, 0.02, 0);
  note.rotation.x = -Math.PI / 2;
  camGroup.add(note);
  c.refs.cameraLed = new THREE.Mesh(); // marcador; el LED se controla vía material
  c.refs.cameraLed.userData.material = cam.led;
  c.pickup('camera', camGroup);
  c.refs.cameraItem = camGroup;

  c.static(P.coatRack(m), -1.6, 0, 1.0, 0, 'coat_rack');
  c.static(P.rug(m, 1.2, 2.4), 0, 0, -0.6);
  const frame = P.picture(m, 0.45, 0.35, lam(toTexture(notePaper(3, 6), { repeat: false })));
  c.static(frame.group, -1.91, 1.6, -2.2, Math.PI / 2);

  const bulb = glowMaterial(0xffc98a, 3);
  const lamp = P.ceilingLamp(m, bulb, 0.3, false);
  c.static(lamp, 0, H, -1.7);
  c.fixture(makeFixture('entranceLamp', 'entrance', new THREE.Vector3(0, H - 0.4, -1.7), 0xffb070, 6, 5, 'soft', [bulb]));
  c.fixture(makeFixture('porchMoon', 'entrance', new THREE.Vector3(0, 2.3, 2.8), 0x6a84c0, 7, 7, 'steady'));
}

/** PASILLO PRINCIPAL — largo y angosto: el lugar natural para la figura al fondo. */
export function buildHallway(c: RoomContext): void {
  const { m, batch } = c;
  buildSlab(batch, m.floorWood, -0.75, 0.75, -16, -3, -0.05);
  buildSlab(batch, m.ceiling, -0.75, 0.75, -16, -3, H + 0.05);
  buildWall(batch, {
    axis: 'z',
    pos: -0.75,
    from: -3,
    to: -16,
    side: 1,
    floorY: 0,
    height: H,
    material: m.wallHall,
    openings: [
      { at: -5.5, width: 0.95, top: 2.1 },
      { at: -12.5, width: 0.95, top: 2.1 },
    ],
  });
  buildWall(batch, { axis: 'z', pos: 0.75, from: -3, to: -16, side: -1, floorY: 0, height: H, material: m.wallHall, openings: [{ at: -8.0, width: 0.95, top: 2.1 }] });
  buildWall(batch, { axis: 'x', pos: -16, from: -0.75, to: 0.75, side: 1, floorY: 0, height: H, material: m.wallHall, openings: [{ at: 0, width: 0.9, top: 2.05 }] });

  c.door({ id: 'living', axis: 'z', pos: -0.75, at: -5.5, floorY: 0, width: 0.95, height: 2.1, swing: -1 });
  const kitchen = c.door({ id: 'kitchen', axis: 'z', pos: 0.75, at: -8.0, floorY: 0, width: 0.95, height: 2.1, swing: 1 });
  kitchen.setAjar(0.75);
  kitchen.update(10);
  c.door({ id: 'bedroom', axis: 'z', pos: -0.75, at: -12.5, floorY: 0, width: 0.95, height: 2.1, swing: -1, locked: true });
  c.door({ id: 'basement', axis: 'x', pos: -16, at: 0, floorY: 0, width: 0.9, height: 2.05, swing: 1, locked: true });

  // restos de cinta policial en el marco del sótano
  const tapeMat = new THREE.MeshLambertMaterial({ color: 0xa08a1a, side: THREE.DoubleSide });
  const strip1 = planeMesh(1.0, 0.07, tapeMat, 0, 1.3, -15.93);
  strip1.rotation.z = 0.25;
  const strip2 = planeMesh(0.5, 0.07, tapeMat, 0.25, 0.9, -15.92);
  strip2.rotation.z = -1.1;
  c.static(strip1, 0, 1.3, -15.9);
  c.static(strip2, 0.3, 0.85, -15.89);

  c.static(P.rug(m, 0.8, 11.5), 0, 0, -9.6);

  // fotografía familiar (cambia al mirarla con la cámara después del primer avistamiento)
  const photoNormal = lam(toTexture(familyPhoto('normal'), { repeat: false }));
  const photoFigure = lam(toTexture(familyPhoto('figure'), { repeat: false }));
  const photo = P.picture(m, 0.5, 0.375, photoNormal);
  c.dynamic(photo.group, 0.655, 1.55, -5.0, -Math.PI / 2);
  photo.image.userData.normal = photoNormal;
  photo.image.userData.figure = photoFigure;
  c.refs.photoHall = photo.image;
  c.hotspot('photoHall', photo.group);

  // reloj de péndulo (se detiene tras el primer avistamiento)
  const clock = P.wallClock(m, lam(toTexture(clockFace(), { repeat: false })));
  c.dynamic(clock.group, -0.61, 1.55, -9.8, Math.PI / 2);
  c.refs.clockPendulum = clock.pendulum;
  c.refs.clock = clock.group;

  const landscape = P.picture(m, 0.6, 0.4, lam(toTexture(notePaper(9, 0), { repeat: false })));
  c.static(landscape.group, 0.655, 1.6, -11.0, -Math.PI / 2);
  c.static(P.phoneTable(m), 0.5, 0, -13.9, -Math.PI / 2, 'phone_table');

  // interruptor de luz
  const sw = new THREE.Group();
  sw.add(boxMesh(0.08, 0.12, 0.015, m.enamel, 0, 0, 0));
  sw.add(boxMesh(0.02, 0.04, 0.02, m.plastic, 0, 0, 0.012));
  c.dynamic(sw, 0.67, 1.25, -3.45, -Math.PI / 2);
  c.hotspot('switchHall', sw);

  const bulb = glowMaterial(0xffc98a, 3);
  c.static(P.ceilingLamp(m, bulb, 0.3), 0, H, -7.0);
  c.fixture(makeFixture('hallLamp', 'hallway', new THREE.Vector3(0, H - 0.4, -7.0), 0xffb070, 10, 7, 'soft', [bulb]));
  const sconceGlow = glowMaterial(0xffb880, 2.2);
  const sconce = P.wallSconce(m, sconceGlow);
  c.static(sconce, 0.665, 1.95, -13.6, -Math.PI / 2);
  c.fixture(makeFixture('hallSconce', 'hallway', new THREE.Vector3(0.55, 2.0, -13.6), 0xff9a60, 5, 5, 'broken', [sconceGlow]));

  // hotspots para caminar a lo largo del pasillo
  c.hotspot('walk:E1', hitBox(1.4, 2.4, 1.6, 0, 1.2, 0.2));
  c.hotspot('walk:H1', hitBox(1.4, 2.4, 1.6, 0, 1.2, -4.6));
  c.hotspot('walk:H2', hitBox(1.4, 2.4, 1.8, 0, 1.2, -8.6));
  c.hotspot('walk:H3', hitBox(1.4, 2.4, 1.8, 0, 1.2, -13.2));
  for (const id of ['walk:E1', 'walk:H1', 'walk:H2', 'walk:H3']) c.root.add(c.hotspots[id]);
}

/** SALA DE ESTAR — muebles cubiertos, chimenea, la primera cinta. */
export function buildLiving(c: RoomContext): void {
  const { m, batch } = c;
  buildSlab(batch, m.floorWood, -7, -0.75, -9, -3, -0.05);
  buildSlab(batch, m.ceiling, -7, -0.75, -9, -3, H + 0.05);
  buildWall(batch, { axis: 'x', pos: -3, from: -7, to: -0.75, side: -1, floorY: 0, height: H, material: m.wallLiving, openings: [{ at: -4.8, width: 1.2, top: 2.1, bottom: 0.9 }] });
  buildWall(batch, { axis: 'x', pos: -9, from: -7, to: -0.75, side: 1, floorY: 0, height: H, material: m.wallLiving });
  buildWall(batch, { axis: 'z', pos: -7, from: -9, to: -3, side: 1, floorY: 0, height: H, material: m.wallLiving });
  buildWall(batch, { axis: 'z', pos: -0.75, from: -9, to: -3, side: -1, floorY: 0, height: H, material: m.wallLiving, openings: [{ at: -5.5, width: 0.95, top: 2.1 }] });

  c.static(P.windowUnit(m, 1.2, 1.2, 2.6), -4.8, 1.5, -3.03, Math.PI);
  c.static(P.fireplace(m), -6.75, 0, -6.0, Math.PI / 2, 'fireplace');
  c.static(P.coveredSofa(m, 2.0), -4.2, 0, -8.4, 0, 'sofa');
  c.static(P.coveredArmchair(m), -5.9, 0, -4.3, 2.3, 'armchair');
  c.static(P.table(m, 1.0, 0.55, 0.45), -4.2, 0, -6.6, 0, 'coffee_table');
  c.static(P.rug(m, 2.4, 1.6), -4.2, 0, -6.4);
  c.static(P.cardboardBox(m, 0.5, 0.4, 0.4), -1.5, 0, -8.5, 0.2);
  c.static(P.cardboardBox(m, 0.4, 0.3, 0.4), -1.45, 0.4, -8.45, -0.3);
  c.static(P.cardboardBox(m, 0.55, 0.45, 0.45), -2.2, 0, -8.55, 0.1);

  // TV + videocasetera
  c.static(P.tvStandWithVcr(m), -4.2, 0, -3.35, Math.PI);
  const tvScreenMat = m.tvOff.clone();
  const tv = P.crtTV(m, tvScreenMat, 0.48);
  c.dynamic(tv.group, -4.3, 0.5, -3.4, Math.PI);
  c.refs.livingTVScreen = tv.screen;

  // fotos sobre la chimenea
  for (const [z, seed] of [
    [-5.55, 5],
    [-6.45, 6],
  ] as const) {
    const ph = P.picture(m, 0.2, 0.26, lam(toTexture(familyPhoto('normal'), { repeat: false })));
    c.static(ph.group, -6.5, 1.3, z, Math.PI / 2 - 0.2 * (seed - 5.5));
  }
  const portrait = P.picture(m, 0.7, 0.52, lam(toTexture(familyPhoto('normal'), { repeat: false })));
  c.dynamic(portrait.group, -6.67, 2.0, -6.0, Math.PI / 2);
  c.hotspot('photoLiving', portrait.group);

  // cinta 01
  const tape = buildCassette(toTexture(tapeLabel('TAPE 01', 11), { repeat: false }));
  c.dynamic(tape, -4.05, 0.455, -6.5, 0.4);
  c.pickup('tape01', tape);

  const shade = glowMaterial(0xffb070, 1.6);
  const lamp = P.floorLamp(m, shade);
  c.static(lamp.group, -6.4, 0, -8.5);
  c.fixture(makeFixture('livingLamp', 'living', new THREE.Vector3(-6.4, 1.45, -8.5), 0xffa860, 8, 6, 'soft', [shade]));
  c.fixture(makeFixture('livingMoon', 'living', new THREE.Vector3(-4.8, 2.0, -3.7), 0x5a78b8, 5, 5.5, 'steady'));
}

/** COCINA — la silla, el diario, la primera batería. */
export function buildKitchen(c: RoomContext): void {
  const { m, batch } = c;
  buildSlab(batch, m.floorTiles, 0.75, 6.5, -11, -5, -0.05);
  buildSlab(batch, m.ceiling, 0.75, 6.5, -11, -5, H + 0.05);
  buildWall(batch, { axis: 'x', pos: -5, from: 0.75, to: 6.5, side: -1, floorY: 0, height: H, material: m.wallKitchen });
  buildWall(batch, { axis: 'x', pos: -11, from: 0.75, to: 6.5, side: 1, floorY: 0, height: H, material: m.wallKitchen });
  buildWall(batch, { axis: 'z', pos: 6.5, from: -11, to: -5, side: -1, floorY: 0, height: H, material: m.wallKitchen, openings: [{ at: -7.6, width: 1.1, top: 2.1, bottom: 1.0 }] });
  buildWall(batch, { axis: 'z', pos: 0.75, from: -11, to: -5, side: 1, floorY: 0, height: H, material: m.wallKitchen, openings: [{ at: -8.0, width: 0.95, top: 2.1 }] });

  c.static(P.windowUnit(m, 1.1, 1.1, 2.4), 6.47, 1.55, -7.6, -Math.PI / 2);
  c.static(P.table(m, 1.4, 0.9, 0.78, m.woodLight), 4.4, 0, -8.3, 0, 'kitchen_table');
  c.static(P.chair(m, m.woodLight), 4.4, 0, -7.55, Math.PI, 'chair');
  c.static(P.chair(m, m.woodLight), 4.4, 0, -9.05, 0, 'chair');
  c.static(P.chair(m, m.woodLight), 5.4, 0, -8.3, -Math.PI / 2, 'chair');
  // la silla del evento: corrida, mirando hacia la ventana
  const evChair = c.dynamic(P.chair(m, m.woodLight), 3.35, 0, -8.45, Math.PI / 2 + 0.3);
  c.refs.kitchenChair = evChair;

  c.static(P.counter(m, 3.0), 3.2, 0, -10.68, 0, 'counter');
  c.static(boxMesh(0.55, 0.05, 0.4, m.metal, 0, 0, 0), 3.0, 0.88, -10.65);
  c.static(P.fridge(m), 6.05, 0, -10.45, 0, 'fridge');
  c.static(P.stove(m), 6.18, 0, -5.9, -Math.PI / 2, 'stove');
  c.static(P.shelf(m, 1.2, 0.5, 0.25, 1), 3.2, 1.6, -10.85);

  const news = planeMesh(0.22, 0.29, lam(toTexture(newspaper(), { repeat: false })), 0, 0, 0);
  c.dynamic(news, 6.15, 1.25, -10.11, 0.05);
  c.hotspot('newspaper', news);
  const list = planeMesh(0.2, 0.25, lam(toTexture(notePaper(21, 9), { repeat: false })), 0, 0, 0);
  c.dynamic(list, 5.88, 0.95, -10.11, -0.08);
  c.hotspot('noteList', list);

  const tape = buildCassette(toTexture(tapeLabel('TAPE 02', 12), { repeat: false }));
  c.dynamic(tape, 4.15, 0.8, -8.15, -0.7);
  c.pickup('tape02', tape);

  const battery = buildBatteryPack();
  c.dynamic(battery, 2.2, 0.9, -10.55, 0.3);
  c.pickup('battery1', battery);

  const bulb = glowMaterial(0xffd0a0, 3.5);
  const hanging = P.ceilingLamp(m, bulb, 0.65, false);
  c.dynamic(hanging, 4.4, H, -8.3);
  c.animated.push((_dt, t) => {
    hanging.rotation.z = Math.sin(t * 0.9) * 0.03;
    hanging.rotation.x = Math.sin(t * 0.63) * 0.02;
  });
  c.fixture(makeFixture('kitchenBulb', 'kitchen', new THREE.Vector3(4.4, H - 0.7, -8.3), 0xffc080, 7, 6, 'soft', [bulb]));
  c.fixture(makeFixture('kitchenMoon', 'kitchen', new THREE.Vector3(6.0, 1.9, -7.6), 0x5a78b8, 5, 5.5, 'steady'));
}

/** DORMITORIO — cuarto de Clara: dibujo, ropero entreabierto, la llave del sótano. */
export function buildBedroom(c: RoomContext): void {
  const { m, batch } = c;
  buildSlab(batch, m.floorWood, -6.5, -0.75, -16, -10, -0.05);
  buildSlab(batch, m.ceiling, -6.5, -0.75, -16, -10, H + 0.05);
  buildWall(batch, { axis: 'x', pos: -16, from: -6.5, to: -0.75, side: 1, floorY: 0, height: H, material: m.wallBedroom });
  buildWall(batch, { axis: 'x', pos: -10, from: -6.5, to: -0.75, side: -1, floorY: 0, height: H, material: m.wallBedroom });
  buildWall(batch, { axis: 'z', pos: -6.5, from: -16, to: -10, side: 1, floorY: 0, height: H, material: m.wallBedroom, openings: [{ at: -13.0, width: 1.1, top: 2.1, bottom: 0.9 }] });
  buildWall(batch, { axis: 'z', pos: -0.75, from: -16, to: -10, side: -1, floorY: 0, height: H, material: m.wallBedroom, openings: [{ at: -12.5, width: 0.95, top: 2.1 }] });

  c.static(P.windowUnit(m, 1.1, 1.2, 2.4), -6.47, 1.5, -13.0, Math.PI / 2);
  c.static(P.bed(m, 1.0, 1.9), -4.8, 0, -15.0, 0, 'bed');
  c.static(P.table(m, 0.45, 0.4, 0.55), -3.95, 0, -15.55, 0, 'nightstand');
  c.static(P.wardrobe(m), -5.6, 0, -10.32, Math.PI, 'wardrobe');
  c.static(P.chair(m), -1.5, 0, -15.3, 0.6, 'chair');
  c.static(P.cardboardBox(m, 0.35, 0.25, 0.35), -6.1, 0, -15.6, 0.3);
  c.static(P.rug(m, 1.4, 1.0), -3.6, 0, -13.2);

  const drawing = planeMesh(0.5, 0.375, lam(toTexture(childDrawing(), { repeat: false })), 0, 0, 0);
  c.dynamic(drawing, -3.2, 1.35, -10.085, Math.PI);
  c.hotspot('drawing', drawing);

  const tape = buildCassette(toTexture(tapeLabel('TAPE 03', 13), { repeat: false }));
  c.dynamic(tape, -3.9, 0.565, -15.45, 0.9);
  c.pickup('tape03', tape);

  // gancho con la llave del sótano
  c.static(boxMesh(0.12, 0.04, 0.03, m.wood, 0, 0, 0), -0.835, 1.55, -11.5, Math.PI / 2);
  const key = buildKey();
  c.dynamic(key, -0.86, 1.52, -11.5, Math.PI / 2);
  c.pickup('key', key, 0.2, -0.03);

  const lampGlow = glowMaterial(0xffb080, 1.4);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.14, 10, 1, true), lampGlow);
  (lampShade.material as THREE.Material).side = THREE.DoubleSide;
  c.static(lampShade, -4.1, 0.78, -15.7);
  c.static(P.cardboardBox(m, 0.03, 0.2, 0.03), -4.1, 0.55, -15.7);
  c.fixture(makeFixture('bedLamp', 'bedroom', new THREE.Vector3(-4.1, 0.85, -15.6), 0xff9a58, 4, 4.5, 'soft', [lampGlow]));
  c.fixture(makeFixture('bedMoon', 'bedroom', new THREE.Vector3(-6.0, 1.9, -13.0), 0x5a78b8, 5, 5.5, 'steady'));
}
