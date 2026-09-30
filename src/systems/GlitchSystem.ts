import type { Game } from '../Game';
import { chance, damp, rand } from '../core/math';
import { GameStateId } from '../core/types';

interface Pulse {
  glitch: number;
  tracking: number;
  staticAmt: number;
  until: number;
  start: number;
}

/**
 * Interferencias de la cámara: suma batería baja, proximidad de la entidad,
 * pulsos de eventos y micro-fallas ocasionales. No exagera: la mayor parte del tiempo la imagen es limpia.
 */
export class GlitchSystem {
  glitch = 0;
  tracking = 0;
  staticAmt = 0;
  distort = 0;
  /** Cortes de imagen breves (0..1). */
  dropout = 0;
  private pulses: Pulse[] = [];
  private nextMicro = 25;
  private nextDropout = 0;
  private dropoutUntil = 0;

  constructor(private game: Game) {}

  /** Pulso de interferencia (evento narrativo, entidad, batería). */
  burst(intensity: number, duration: number, withSound = true): void {
    const t = this.game.state.time;
    this.pulses.push({ glitch: intensity, tracking: intensity * 0.8, staticAmt: intensity > 0.7 ? intensity * 0.35 : 0, start: t, until: t + duration });
    if (withSound && this.game.state.cameraOn) this.game.audio.play('interference', { duration, volume: 0.4 + intensity * 0.6, bus: 'ui' });
    this.game.hud.jitter(duration);
  }

  update(dt: number): void {
    const g = this.game;
    const t = g.state.time;
    const cam = g.state.cameraOn || g.state.is(GameStateId.VHS);
    const inst = g.battery.instability;
    const prox = g.monster.proximity;

    this.pulses = this.pulses.filter((p) => p.until > t);
    let pg = 0;
    let pt = 0;
    let ps = 0;
    for (const p of this.pulses) {
      const k = 1 - (t - p.start) / (p.until - p.start);
      pg = Math.max(pg, p.glitch * k);
      pt = Math.max(pt, p.tracking * k);
      ps = Math.max(ps, p.staticAmt * k);
    }

    // micro-fallas aleatorias mientras se graba
    if (cam && t > this.nextMicro) {
      this.nextMicro = t + rand(18, 45) * (1 - inst * 0.8);
      this.burst(rand(0.15, 0.3) + inst * 0.4, rand(0.08, 0.25), chance(0.6));
    }

    // batería crítica: la imagen se corta
    // (en el final no hay cortes: la última imagen tiene que verse)
    if (cam && inst >= 0.45 && t > this.nextDropout && !g.state.is(GameStateId.ENDING)) {
      this.nextDropout = t + rand(1.5, 6) * (1.2 - inst);
      this.dropoutUntil = t + rand(0.06, 0.18 + inst * 0.3);
      if (chance(0.5)) g.audio.play('glitchBlip', { bus: 'ui', volume: 0.6 });
    }
    const dropTarget = cam && t < this.dropoutUntil ? 1 : 0;
    this.dropout = dropTarget ? 1 : damp(this.dropout, 0, 30, dt);

    const baseGlitch = cam ? inst * 0.35 + prox * 0.35 : 0;
    const baseTrack = cam ? inst * 0.4 + prox * 0.3 : 0;
    this.glitch = damp(this.glitch, Math.min(1, baseGlitch + pg), 12, dt);
    this.tracking = damp(this.tracking, Math.min(1, baseTrack + pt), 8, dt);
    this.staticAmt = damp(this.staticAmt, Math.min(1, ps + (cam ? prox * prox * 0.08 : 0)), 14, dt);
    this.distort = damp(this.distort, cam ? prox : 0, 4, dt);
  }
}
