import * as THREE from 'three';
import type { Game } from '../Game';
import { NodeId } from '../core/types';

export interface Interactable {
  id: string;
  object: THREE.Object3D;
  /** Texto de ayuda; null = no disponible ahora. */
  label: () => string | null;
  /** Distancia máxima desde los ojos. */
  range?: number;
  /** Nodos desde los que se puede usar. */
  nodes?: NodeId[];
  /** Los hotspots de caminata tienen prioridad baja frente a objetos. */
  low?: boolean;
  onInteract: () => void;
}

/**
 * Raycast desde el toque (o desde el centro del visor) contra los objetos interactivos.
 * Las paredes bloquean: no se puede agarrar algo a través de un muro.
 */
export class InteractionSystem {
  private items = new Map<string, Interactable>();
  private byObject = new Map<THREE.Object3D, Interactable>();
  private raycaster = new THREE.Raycaster();
  private hover: Interactable | null = null;
  private tick = 0;
  enabled = true;

  constructor(private game: Game) {}

  register(i: Interactable): void {
    this.items.set(i.id, i);
    i.object.traverse((o) => this.byObject.set(o, i));
  }

  unregister(id: string): void {
    const i = this.items.get(id);
    if (!i) return;
    i.object.traverse((o) => this.byObject.delete(o));
    this.items.delete(id);
    if (this.hover === i) this.hover = null;
  }

  get(id: string): Interactable | undefined {
    return this.items.get(id);
  }

  private available(): Interactable[] {
    const node = this.game.state.node;
    return [...this.items.values()].filter((i) => (!i.nodes || i.nodes.includes(node)) && i.label() !== null && i.object.visible !== false);
  }

  private pick(ndc: THREE.Vector2): Interactable | null {
    const cam = this.game.cam.camera;
    this.raycaster.setFromCamera(ndc, cam);
    this.raycaster.far = 16;
    const list = this.available();
    if (!list.length) return null;
    const targets: THREE.Object3D[] = [...list.map((i) => i.object), ...this.game.house.occluders];
    const hits = this.raycaster.intersectObjects(targets, true);
    let lowCandidate: Interactable | null = null;
    for (const h of hits) {
      const owner = this.findOwner(h.object);
      if (!owner || !list.includes(owner)) {
        // pared / mueble: bloquea
        break;
      }
      const range = owner.range ?? (owner.low ? 14 : 3.4);
      if (h.distance > range) {
        if (owner.low) continue;
        break;
      }
      if (owner.low) {
        if (!lowCandidate) lowCandidate = owner;
        continue;
      }
      return owner;
    }
    return lowCandidate;
  }

  private findOwner(o: THREE.Object3D | null): Interactable | null {
    while (o) {
      const i = this.byObject.get(o);
      if (i) return i;
      o = o.parent;
    }
    return null;
  }

  /** Actualiza la etiqueta de ayuda de lo que está en el centro del visor. */
  update(): void {
    const g = this.game;
    if (!this.enabled || !g.canInteract) {
      if (this.hover) g.hud.setHint(null);
      this.hover = null;
      return;
    }
    if (++this.tick % 4 !== 0) return;
    const i = this.pick(new THREE.Vector2(0, 0));
    this.hover = i;
    g.hud.setHint(i ? i.label() : null);
  }

  tap(x: number, y: number, fromCenter: boolean): void {
    const g = this.game;
    if (!this.enabled || !g.canInteract) return;
    const rect = g.renderer.domElement.getBoundingClientRect();
    let target: Interactable | null = null;
    if (!fromCenter) {
      const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      target = this.pick(ndc);
    }
    if (!target) target = this.pick(new THREE.Vector2(0, 0));
    g.hud.pulseReticle(!!target);
    if (!target) return;
    g.audio.play('uiClick', { bus: 'ui' });
    g.bus.emit('interact', { id: target.id });
    target.onInteract();
  }
}
