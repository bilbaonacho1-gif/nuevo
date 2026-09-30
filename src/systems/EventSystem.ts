import type { Game } from '../Game';
import { lerp, rand } from '../core/math';

export interface NarrativeEvent {
  id: string;
  /** Condición evaluada varias veces por segundo. */
  when: () => boolean;
  /** Segundos que la condición debe sostenerse antes de disparar. */
  delay?: number;
  run: () => void | Promise<void>;
}

export interface AmbientEvent {
  id: string;
  weight: number;
  when?: () => boolean;
  run: () => void;
  /** Tiempo mínimo antes de repetir este mismo evento. */
  cooldown: number;
}

/**
 * Sistema de eventos narrativos (se disparan una sola vez, según el estado de la historia)
 * y "director de tensión" para eventos ambientales menores: nunca cada 20 segundos,
 * más frecuentes a medida que la tensión sube.
 */
export class EventSystem {
  private narrative: NarrativeEvent[] = [];
  private held = new Map<string, number>();
  private fired = new Set<string>();
  private ambient: AmbientEvent[] = [];
  private lastRun = new Map<string, number>();
  private nextAmbient = 40;
  private evalTimer = 0;
  /** Momento del último evento importante: el director deja respirar después. */
  lastMajor = 0;
  tension = 0;

  constructor(private game: Game) {}

  add(e: NarrativeEvent): void {
    this.narrative.push(e);
  }

  addAmbient(e: AmbientEvent): void {
    this.ambient.push(e);
  }

  hasFired(id: string): boolean {
    return this.fired.has(id);
  }

  /** Dispara manualmente (y marca como ocurrido). */
  fire(id: string): void {
    const e = this.narrative.find((n) => n.id === id);
    if (!e || this.fired.has(id)) return;
    this.fired.add(id);
    this.lastMajor = this.game.state.time;
    void e.run();
  }

  setTension(t: number): void {
    this.tension = Math.max(this.tension, t);
    this.game.audio.setTension(this.tension);
  }

  update(dt: number): void {
    const g = this.game;
    this.evalTimer -= dt;
    if (this.evalTimer <= 0) {
      this.evalTimer = 0.2;
      for (const e of this.narrative) {
        if (this.fired.has(e.id)) continue;
        if (e.when()) {
          const h = (this.held.get(e.id) ?? 0) + 0.2;
          this.held.set(e.id, h);
          if (h >= (e.delay ?? 0)) {
            this.fired.add(e.id);
            this.lastMajor = g.state.time;
            void e.run();
          }
        } else this.held.delete(e.id);
      }
    }

    // director ambiental
    const t = g.state.time;
    if (t < this.nextAmbient) return;
    if (!g.state.isFree || t - this.lastMajor < 12) {
      this.nextAmbient = t + 4;
      return;
    }
    const pool = this.ambient.filter((a) => (a.when?.() ?? true) && t - (this.lastRun.get(a.id) ?? -999) > a.cooldown);
    this.nextAmbient = t + lerp(55, 20, this.tension) * rand(0.75, 1.3);
    if (!pool.length) return;
    let r = Math.random() * pool.reduce((s, a) => s + a.weight, 0);
    for (const a of pool) {
      r -= a.weight;
      if (r <= 0) {
        this.lastRun.set(a.id, t);
        a.run();
        break;
      }
    }
  }
}
