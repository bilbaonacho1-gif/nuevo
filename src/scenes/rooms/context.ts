import * as THREE from 'three';
import { Door, DoorOptions } from '../../entities/Door';
import { StaticBatch, hitBox } from '../builders';
import { LampFixture } from '../lighting';
import { Materials } from '../materials';

/**
 * Contexto compartido por los constructores de habitaciones.
 * La geometría estática va al batch; lo interactivo o animado queda como objeto propio.
 */
export class RoomContext {
  readonly batch = new StaticBatch();
  readonly root = new THREE.Group();
  readonly fixtures: LampFixture[] = [];
  readonly doors: Record<string, Door> = {};
  /** Objetos interactivos por id (la historia les asigna comportamiento). */
  readonly hotspots: Record<string, THREE.Object3D> = {};
  /** Referencias a objetos que cambian con eventos (silla, foto, péndulo...). */
  readonly refs: Record<string, THREE.Object3D> = {};
  readonly animated: ((dt: number, t: number) => void)[] = [];
  readonly tvScreens: THREE.ShaderMaterial[] = [];
  /** Nombres de props reemplazables por modelos GLB (public/models). */
  readonly replaceable: { name: string; object: THREE.Object3D }[] = [];

  constructor(readonly m: Materials) {
    this.root.name = 'house';
  }

  /** Posiciona un grupo/objeto y lo hornea en la geometría estática. */
  static(obj: THREE.Object3D, x: number, y: number, z: number, rotY = 0, replaceName?: string): void {
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    if (replaceName) {
      // queda como objeto propio para poder reemplazarlo por un modelo externo
      this.root.add(obj);
      this.replaceable.push({ name: replaceName, object: obj });
      return;
    }
    const tmp = new THREE.Group();
    tmp.add(obj);
    this.batch.addGroup(tmp);
    tmp.remove(obj);
  }

  /** Agrega un objeto que se mueve o se interactúa (no se hornea). */
  dynamic<T extends THREE.Object3D>(obj: T, x?: number, y?: number, z?: number, rotY?: number): T {
    if (x !== undefined) obj.position.set(x, y ?? 0, z ?? 0);
    if (rotY !== undefined) obj.rotation.y = rotY;
    this.root.add(obj);
    return obj;
  }

  door(o: Omit<DoorOptions, 'material' | 'frameMaterial' | 'knobMaterial'>): Door {
    const d = new Door({ ...o, material: this.m.door, frameMaterial: this.m.wood, knobMaterial: this.m.metalLight });
    this.root.add(d.group);
    this.doors[o.id] = d;
    this.hotspots[`door:${o.id}`] = d.hit;
    return d;
  }

  hotspot(id: string, obj: THREE.Object3D): THREE.Object3D {
    this.hotspots[id] = obj;
    return obj;
  }

  /** Objetos chicos (cintas, baterías, llave): zona de toque invisible más generosa. */
  pickup(id: string, obj: THREE.Object3D, size = 0.34, lift = 0.08): THREE.Object3D {
    const hit = hitBox(size, size * 0.7, size, 0, lift, 0);
    obj.add(hit);
    return this.hotspot(id, obj);
  }

  fixture(f: LampFixture): LampFixture {
    this.fixtures.push(f);
    return f;
  }
}
