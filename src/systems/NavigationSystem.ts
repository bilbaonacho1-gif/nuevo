import * as THREE from 'three';
import type { Game } from '../Game';
import { NodeId } from '../core/types';
import { NODES, pathBetween } from '../scenes/layout';

/**
 * Movimiento por nodos: el jugador se para en puntos de la casa y mira a su alrededor
 * moviendo el celular. Tocar una puerta o el fondo del pasillo lo hace caminar hasta ahí.
 */
export class NavigationSystem {
  current: NodeId = 'E1';
  moving = false;
  private path: THREE.Vector3[] = [];
  private seg = 0;
  private segT = 0;
  private target: NodeId = 'E1';
  private stepTimer = 0;
  private speed = 1.35;
  private onArrive: (() => void) | null = null;
  private from = new THREE.Vector3();

  constructor(private game: Game) {}

  get node() {
    return NODES[this.current];
  }

  teleport(id: NodeId, yaw?: number): void {
    this.current = id;
    this.moving = false;
    this.game.state.node = id;
    this.game.state.walking = false;
    this.game.cam.base.copy(NODES[id].position);
    this.game.cam.bob = 0;
    if (yaw !== undefined) this.game.cam.alignYaw(yaw, true);
  }

  moveTo(id: NodeId, onArrive?: () => void, speed = 1.35): boolean {
    if (this.moving || id === this.current) return false;
    this.path = [this.game.cam.base.clone(), ...pathBetween(this.current, id).map((p) => p.clone())];
    this.seg = 0;
    this.segT = 0;
    this.target = id;
    this.speed = speed;
    this.moving = true;
    this.onArrive = onArrive ?? null;
    this.stepTimer = 0.15;
    this.game.state.walking = true;
    this.game.bus.emit('node:leave', { id: this.current, to: id });
    return true;
  }

  update(dt: number): void {
    const cam = this.game.cam;
    if (!this.moving) {
      cam.bob = Math.max(0, cam.bob - dt * 3);
      return;
    }
    cam.bob = Math.min(1, cam.bob + dt * 3);
    let remaining = this.speed * dt;
    while (remaining > 0 && this.seg < this.path.length - 1) {
      const a = this.path[this.seg];
      const b = this.path[this.seg + 1];
      const len = a.distanceTo(b);
      const left = len * (1 - this.segT);
      if (remaining >= left) {
        remaining -= left;
        this.seg++;
        this.segT = 0;
      } else {
        this.segT += remaining / Math.max(len, 0.0001);
        remaining = 0;
      }
    }
    if (this.seg >= this.path.length - 1) {
      cam.base.copy(this.path[this.path.length - 1]);
      this.arrive();
      return;
    }
    const a = this.path[this.seg];
    const b = this.path[this.seg + 1];
    this.from.copy(a).lerp(b, this.segT);
    cam.base.copy(this.from);

    // pasos
    this.stepTimer -= dt;
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.56;
      const onStairs = this.from.y < 1.2 && this.from.y > -1.2;
      const concrete = this.from.y < -1 || NODES[this.target].footstep === 'concrete';
      this.game.audio.play(onStairs ? 'footWood' : concrete ? 'footConcrete' : 'footWood', { volume: 0.55 });
      if (onStairs && Math.random() < 0.5) this.game.audio.play('creak', { volume: 0.3, rate: 1.2 });
    }
  }

  private arrive(): void {
    const prev = this.current;
    this.current = this.target;
    this.moving = false;
    this.game.state.node = this.current;
    this.game.state.walking = false;
    this.game.bus.emit('node:enter', { id: this.current, from: prev });
    const cb = this.onArrive;
    this.onArrive = null;
    cb?.();
  }
}
