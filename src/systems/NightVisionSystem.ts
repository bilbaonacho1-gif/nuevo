import * as THREE from 'three';
import type { Game } from '../Game';
import { damp } from '../core/math';

/**
 * Visión nocturna: iluminador infrarrojo montado en la cámara + imagen verde/gris.
 * Permite ver en la oscuridad total, pero consume el doble de batería.
 */
export class NightVisionSystem {
  /** Mezcla visual 0..1 (transición suave). */
  mix = 0;
  readonly ir: THREE.SpotLight;
  private flash = 0;

  constructor(private game: Game) {
    this.ir = new THREE.SpotLight(0xffffff, 0, 11, Math.PI / 3.2, 0.6, 1.6);
    this.ir.castShadow = false;
    game.scene.add(this.ir, this.ir.target);
  }

  get on(): boolean {
    return this.game.state.nightVision;
  }

  toggle(): void {
    const g = this.game;
    if (!g.state.inventory.camera || !g.canControlCamera) return;
    if (!g.state.cameraOn) {
      if (!g.camcorder.powerOn('player')) return;
      this.set(true);
      return;
    }
    this.set(!g.state.nightVision);
  }

  set(on: boolean): void {
    const g = this.game;
    if (on === g.state.nightVision) return;
    g.state.nightVision = on;
    g.state.syncViewState();
    g.audio.play(on ? 'nvOn' : 'nvOff', { bus: 'ui', volume: 0.8 });
    if (on) {
      this.flash = 1;
      g.story.onFirst('nvUsed');
    }
    g.bus.emit('nv:toggle', { on });
  }

  /** Destello verde al "calentar" el tubo intensificador. */
  get warmup(): number {
    return this.flash;
  }

  update(dt: number): void {
    const g = this.game;
    const target = g.state.cameraOn && g.state.nightVision ? 1 : 0;
    this.mix = damp(this.mix, target, 9, dt);
    this.flash = damp(this.flash, 0, 2.2, dt);
    // durante una cinta grabada con visión nocturna, el iluminador acompaña a la cámara de la cinta
    const tapeNV = g.vhs.playing ? g.vhs.fx.nv : 0;
    const cam = g.vhs.playing ? g.vhs.tapeCam : g.cam.camera;
    this.ir.position.copy(cam.position);
    const dir = cam.getWorldDirection(tmp);
    this.ir.target.position.copy(cam.position).addScaledVector(dir, 4);
    this.ir.intensity = (g.vhs.playing ? tapeNV : this.mix) * 26;
  }
}

const tmp = new THREE.Vector3();
