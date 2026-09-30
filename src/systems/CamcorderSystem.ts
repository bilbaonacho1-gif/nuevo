import type { Game } from '../Game';
import { CameraPowerReason, GameStateId } from '../core/types';
import { damp, lerp } from '../core/math';
import { LoopHandle } from '../audio/AudioSystem';

/**
 * La videocámara como objeto: encendido/apagado con su animación, contador de grabación,
 * zoom con motor audible y composición final del "look" (ojo desnudo / cámara / visión nocturna / cinta).
 */
export class CamcorderSystem {
  /** Tiempo de la animación de encendido (0..1, 1 = terminado). */
  private powerAnim = 1;
  /** Tiempo de la animación de apagado (0..1, 1 = terminado). */
  private offAnim = 1;
  /** Ganancia automática: arranca sobreexpuesta y se ajusta. */
  private autoGain = 1;
  /** Fundido a negro manual (eventos / transiciones). */
  fade = 1;
  fadeTarget = 0;
  fadeSpeed = 1.5;
  /** Forzado externo de estática/negro (eventos, final). */
  forcedStatic = 0;
  forcedBlack = 0;
  private zoomLoop: LoopHandle | null = null;
  recordSeconds = 0;

  constructor(private game: Game) {}

  /** Enciende la cámara. Devuelve false si no hay batería o no se puede. */
  powerOn(reason: CameraPowerReason): boolean {
    const g = this.game;
    const s = g.state;
    if (s.cameraOn || !s.inventory.camera) return false;
    if (g.battery.empty && reason !== 'script') {
      g.audio.play('batteryLow', { bus: 'ui' });
      g.hud.flashBattery();
      g.hud.toast('BATTERY 0%');
      return false;
    }
    s.cameraOn = true;
    s.cameraOnFor = 0;
    s.syncViewState();
    this.powerAnim = 0;
    this.offAnim = 1;
    this.autoGain = 2.6;
    g.audio.play('camOn', { bus: 'ui' });
    g.bus.emit('camera:power', { on: true, reason });
    return true;
  }

  powerOff(reason: CameraPowerReason): void {
    const g = this.game;
    const s = g.state;
    if (!s.cameraOn) return;
    if (s.nightVision) g.nightVision.set(false);
    s.cameraOn = false;
    s.cameraOffFor = 0;
    s.syncViewState();
    this.offAnim = 0;
    g.cam.zoomTarget = 1;
    g.audio.play(reason === 'battery' ? 'batteryDead' : 'camOff', { bus: 'ui' });
    g.bus.emit('camera:power', { on: false, reason });
  }

  toggle(): void {
    if (!this.game.canControlCamera) return;
    if (this.game.state.cameraOn) this.powerOff('player');
    else this.powerOn('player');
  }

  zoom(delta: number): void {
    if (!this.game.state.cameraOn || !this.game.canControlCamera) return;
    this.game.cam.zoomBy(delta);
  }

  update(dt: number): void {
    const g = this.game;
    const s = g.state;
    if (s.cameraOn) {
      s.cameraOnFor += dt;
      s.recordedTime += dt;
      this.recordSeconds += dt;
    } else s.cameraOffFor += dt;

    this.powerAnim = Math.min(1, this.powerAnim + dt / 0.45);
    this.offAnim = Math.min(1, this.offAnim + dt / 0.9);
    this.autoGain = damp(this.autoGain, 1, 1.8, dt);
    this.fade = damp(this.fade, this.fadeTarget, this.fadeSpeed * 3, dt);

    // motor de zoom audible
    const zooming = Math.abs(g.cam.zoom - g.cam.zoomTarget) > 0.02;
    if (zooming && !this.zoomLoop) this.zoomLoop = g.audio.loop('zoomMotor', { bus: 'ui', volume: 0.7 });
    if (!zooming && this.zoomLoop) {
      this.zoomLoop.stop(0.1);
      this.zoomLoop = null;
    }

    this.compose(dt);
  }

  /** Arma los parámetros de post-proceso para el cuadro actual. */
  private compose(dt: number): void {
    const g = this.game;
    const s = g.state;
    const p = g.post.params;
    const gl = g.glitch;
    const tape = s.is(GameStateId.VHS) ? g.vhs.fx : null;
    const camOn = s.cameraOn || !!tape;
    const nv = tape ? tape.nv : g.nightVision.mix;

    // encendido: la imagen se abre desde una línea con estática; apagado: colapsa y queda negro
    let squeeze = 0;
    let stat = gl.staticAmt;
    if (this.powerAnim < 1) {
      squeeze = Math.max(0, 1 - this.powerAnim * 2.2);
      stat = Math.max(stat, (1 - this.powerAnim) * 0.8);
    }
    let offBlack = 0;
    if (this.offAnim < 1) {
      squeeze = Math.max(squeeze, Math.min(1, this.offAnim * 4));
      // tras el colapso, un instante negro y aparece la vista a ojo
      offBlack = this.offAnim < 0.25 ? 0 : Math.max(0, 1 - (this.offAnim - 0.25) / 0.75);
    }

    const eyeTarget = camOn ? 0 : 1;
    p.eye = this.offAnim < 0.25 ? 0 : damp(p.eye, eyeTarget, 10, dt);
    if (camOn) p.eye = 0;

    const camExposure = lerp(1.9, 6.0, nv);
    p.exposure = camOn ? camExposure * this.autoGain * (tape ? tape.exposure : 1) : 0.85;
    p.nv = nv;
    p.tape = tape ? 1 : 0;
    p.bleed = tape ? 0.65 : 0;
    p.noise = camOn ? lerp(0.055, 0.15, nv) + (tape ? 0.03 : 0) + gl.glitch * 0.05 : 0.03;
    p.scan = camOn ? lerp(0.05, 0.09, nv) : 0;
    p.chroma = camOn ? 0.0012 + gl.glitch * 0.006 : 0.0004;
    p.vignette = camOn ? lerp(0.45, 0.25, nv) : 0.85;
    p.glitch = camOn ? gl.glitch + (tape ? tape.glitch : 0) : 0;
    p.tracking = camOn ? Math.min(1, gl.tracking + (tape ? tape.tracking : 0)) : 0;
    p.static = Math.min(1, stat + (tape ? tape.static : 0) + this.forcedStatic);
    p.distort = gl.distort;
    p.squeeze = squeeze;
    p.flash = g.nightVision.warmup * 0.25 * nv;
    p.blackout = Math.min(1, Math.max(this.fade, offBlack, gl.dropout * (camOn ? 1 : 0), this.forcedBlack, tape ? tape.black : 0));
  }
}
