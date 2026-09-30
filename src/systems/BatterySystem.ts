import type { Game } from '../Game';
import { GameStateId } from '../core/types';

/** Umbrales que cambian el comportamiento de la cámara. */
const THRESHOLDS = [20, 10, 5, 1] as const;

/**
 * Batería de la videocámara. Arranca en 87%, baja mientras la cámara está encendida
 * (el doble con visión nocturna) y casi no se puede recargar: sólo hay dos packs en la casa.
 */
export class BatterySystem {
  level = 87;
  /** Segundos por 1% según modo. */
  static readonly SECONDS_PER_PERCENT = { camera: 3.4, nightVision: 1.7, tape: 9 };
  /** Multiplicador extra de consumo (la entidad cerca "chupa" energía). */
  drainBoost = 1;
  frozen = false;
  private crossed = new Set<number>();

  constructor(private game: Game) {}

  get display(): number {
    return this.level <= 0 ? 0 : Math.max(1, Math.ceil(this.level));
  }

  get empty(): boolean {
    return this.level <= 0;
  }

  /** 0 = estable, 1 = totalmente inestable. */
  get instability(): number {
    const l = this.level;
    if (l > 20) return 0;
    if (l > 10) return 0.2;
    if (l > 5) return 0.45;
    if (l > 1) return 0.7;
    return 1;
  }

  update(dt: number): void {
    if (this.frozen || this.level <= 0) return;
    const s = this.game.state;
    let spp = 0;
    if (s.is(GameStateId.VHS)) spp = BatterySystem.SECONDS_PER_PERCENT.tape;
    else if (s.cameraOn) spp = s.nightVision ? BatterySystem.SECONDS_PER_PERCENT.nightVision : BatterySystem.SECONDS_PER_PERCENT.camera;
    if (!spp) return;
    this.change((-dt / spp) * this.drainBoost);
  }

  change(delta: number): void {
    const before = this.level;
    this.level = Math.min(100, Math.max(0, this.level + delta));
    for (const th of THRESHOLDS) {
      if (before > th && this.level <= th && !this.crossed.has(th)) {
        this.crossed.add(th);
        this.game.bus.emit('battery:threshold', { threshold: th });
      }
      if (this.level > th + 2) this.crossed.delete(th);
    }
    if (before > 0 && this.level <= 0) this.game.bus.emit('battery:depleted', undefined);
  }

  /** Baja inesperada (evento): la entidad se alimenta de la cámara. */
  drop(amount: number): void {
    this.change(-amount);
  }

  add(amount: number): void {
    this.change(amount);
  }
}
