import * as THREE from 'three';
import { getTextures } from '../assets/textures';
import { Door } from '../entities/Door';
import { LampFixture, LightPool } from './lighting';
import { createMaterials } from './materials';
import { ModelLibrary } from './ModelLibrary';
import { buildBasement, buildFinalRoom } from './rooms/basement';
import { RoomContext } from './rooms/context';
import { buildBedroom, buildEntrance, buildHallway, buildKitchen, buildLiving } from './rooms/upstairs';

/** La casa ensamblada: geometría, puertas, luces, objetos interactivos y referencias para eventos. */
export class House {
  readonly root: THREE.Group;
  readonly doors: Record<string, Door>;
  readonly hotspots: Record<string, THREE.Object3D>;
  readonly refs: Record<string, THREE.Object3D>;
  readonly lights: LightPool;
  readonly ambient: THREE.HemisphereLight;
  /** Mallas que bloquean la línea de visión (paredes, pisos, puertas). */
  readonly occluders: THREE.Object3D[] = [];
  private animated: ((dt: number, t: number) => void)[];
  private tvScreens: THREE.ShaderMaterial[];
  private pendulumRunning = true;
  readonly models = new ModelLibrary();

  constructor(scene: THREE.Scene) {
    const mats = createMaterials(getTextures());
    const ctx = new RoomContext(mats);
    this.root = ctx.root;
    // cada habitación se fusiona por separado: mejor frustum culling y raycasts más baratos
    const rooms: [string, (c: RoomContext) => void][] = [
      ['entrance', buildEntrance],
      ['hallway', buildHallway],
      ['living', buildLiving],
      ['kitchen', buildKitchen],
      ['bedroom', buildBedroom],
      ['basement', buildBasement],
      ['final', buildFinalRoom],
    ];
    for (const [name, build] of rooms) {
      build(ctx);
      // los haces de luz de luna (transparentes) no bloquean la vista ni la interacción
      this.occluders.push(...ctx.batch.build(this.root, name).filter((m) => !(m.material as THREE.Material).transparent));
    }
    this.doors = ctx.doors;
    for (const d of Object.values(this.doors)) {
      d.pivot.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) this.occluders.push(o);
      });
    }
    this.hotspots = ctx.hotspots;
    this.refs = ctx.refs;
    this.animated = ctx.animated;
    this.tvScreens = ctx.tvScreens;
    scene.add(this.root);

    // luz ambiente mínima: la oscuridad es parte del diseño
    this.ambient = new THREE.HemisphereLight(0x3a4660, 0x120e0a, 0.3);
    scene.add(this.ambient);
    this.lights = new LightPool(scene, ctx.fixtures, 4);

    // modelos opcionales en public/models (por ejemplo, descargados de Sketchfab)
    void this.models.applyTo(ctx.replaceable);
  }

  fixture(id: string): LampFixture | undefined {
    return this.lights.get(id);
  }

  stopClock(): void {
    this.pendulumRunning = false;
  }

  get clockRunning(): boolean {
    return this.pendulumRunning;
  }

  update(dt: number, t: number, playerPos: THREE.Vector3): void {
    this.lights.update(dt, t, playerPos);
    for (const d of Object.values(this.doors)) d.update(dt);
    for (const fn of this.animated) fn(dt, t);
    for (const s of this.tvScreens) s.uniforms.uTime.value = t;
    const pend = this.refs.clockPendulum;
    if (pend && this.pendulumRunning) pend.rotation.z = Math.sin(t * Math.PI) * 0.18;
  }
}
