import * as THREE from 'three';
import type { Game } from '../Game';
import { LoopHandle } from '../audio/AudioSystem';
import { damp } from '../core/math';
import { GameStateId, TapeId } from '../core/types';
import { ACTOR_POSES, buildLucia, buildPlayerAvatar } from '../entities/Actors';
import { Humanoid } from '../entities/Humanoid';
import { MonsterPose } from '../entities/Monster';
import { TAPES, TapeDef } from '../story/tapes';

export interface TapeFX {
  nv: number;
  glitch: number;
  tracking: number;
  static: number;
  black: number;
  exposure: number;
}

/** Lo que una cinta puede manipular mientras se reproduce. */
export class TapeRuntime {
  readonly cam: THREE.PerspectiveCamera;
  readonly fx: TapeFX = { nv: 0, glitch: 0, tracking: 0.08, static: 0, black: 0, exposure: 1 };
  /** Posición/orientación del jugador al empezar la cinta. */
  readonly playerPos = new THREE.Vector3();
  readonly playerDir = new THREE.Vector3();
  playerYaw = 0;
  private restores: (() => void)[] = [];

  constructor(
    readonly game: Game,
    readonly lucia: Humanoid,
    readonly avatar: Humanoid,
    cam: THREE.PerspectiveCamera,
  ) {
    this.cam = cam;
  }

  shoot(from: THREE.Vector3, to: THREE.Vector3, fov = 55, shake = 1, t = 0): void {
    this.cam.position.copy(from);
    // cámara en mano: temblor leve
    const j = shake * 0.012;
    const target = to.clone().add(new THREE.Vector3(Math.sin(t * 1.7) * j * 6, Math.sin(t * 2.3 + 1) * j * 4, Math.cos(t * 1.3) * j * 3));
    this.cam.lookAt(target);
    if (Math.abs(this.cam.fov - fov) > 0.01) {
      this.cam.fov = fov;
      this.cam.updateProjectionMatrix();
    }
  }

  monster(pos: THREE.Vector3 | null, lookAt?: THREE.Vector3, pose: MonsterPose = 'stand'): void {
    this.game.monster.actor(pos, lookAt, pose);
  }

  placeActor(h: Humanoid, pos: THREE.Vector3 | null, faceTo?: THREE.Vector3, pose?: keyof typeof ACTOR_POSES): void {
    if (!pos) {
      h.root.visible = false;
      return;
    }
    h.root.visible = true;
    h.root.position.copy(pos);
    if (faceTo) h.root.rotation.set(0, Math.atan2(faceTo.x - pos.x, faceTo.z - pos.z), 0);
    if (pose) h.applyPose(ACTOR_POSES[pose]);
  }

  /** Cambia algo de la escena sólo durante la cinta (puertas, luces). */
  override(apply: () => () => void): void {
    this.restores.push(apply());
  }

  restoreAll(): void {
    this.restores.reverse().forEach((r) => r());
    this.restores = [];
  }
}

/**
 * Reproductor de cintas: la cámara reproduce grabaciones hechas dentro de la misma casa.
 * Cada cinta es una pequeña cinemática renderizada en vivo con la escena 3D real.
 */
export class VHSSystem {
  playing: TapeDef | null = null;
  t = 0;
  readonly tapeCam = new THREE.PerspectiveCamera(55, 1, 0.05, 60);
  readonly lucia: Humanoid;
  readonly avatar: Humanoid;
  private rt: TapeRuntime;
  private shot = -1;
  private shotStart = 0;
  private lineIdx = 0;
  private cueIdx = 0;
  private hiss: LoopHandle | null = null;
  private onEnd: ((completed: boolean) => void) | null = null;
  private ending = false;
  private endTimer = 0;
  private cut = 0;
  private liveClock = 0;
  private pendingCompleted = false;

  constructor(private game: Game) {
    this.lucia = buildLucia();
    const av = buildPlayerAvatar();
    this.avatar = av.body;
    game.scene.add(this.lucia.root, this.avatar.root);
    this.rt = new TapeRuntime(game, this.lucia, this.avatar, this.tapeCam);
  }

  get fx(): TapeFX {
    return this.rt.fx;
  }

  get activeCamera(): THREE.Camera | null {
    return this.playing ? this.tapeCam : null;
  }

  /** Punto desde donde el pool de luces elige lámparas durante la cinta. */
  get lightFocus(): THREE.Vector3 | null {
    return this.playing ? this.tapeCam.position : null;
  }

  setAspect(aspect: number): void {
    this.tapeCam.aspect = aspect;
    this.tapeCam.updateProjectionMatrix();
  }

  /** Reloj en pantalla durante la reproducción (fecha trabada de la cinta). */
  get clock(): { date: string; seconds: number } {
    const tape = this.playing;
    if (!tape) return { date: '', seconds: 0 };
    if (tape.liveClock && this.shot >= tape.liveClock) return { date: 'OCT 14 1998', seconds: this.liveClock + (this.t - this.shotStart) };
    return { date: tape.date, seconds: tape.clock + Math.max(0, this.t) };
  }

  play(id: TapeId, onEnd?: (completed: boolean) => void): void {
    const g = this.game;
    const tape = TAPES[id];
    if (!tape || this.playing) return;
    this.playing = tape;
    this.onEnd = onEnd ?? null;
    this.t = -1.4; // inserción de la cinta
    this.shot = -1;
    this.lineIdx = 0;
    this.cueIdx = 0;
    this.ending = false;
    this.cut = 0;
    const cam = g.cam.camera;
    this.rt.playerPos.copy(g.cam.base);
    cam.getWorldDirection(this.rt.playerDir);
    this.rt.playerYaw = Math.atan2(-this.rt.playerDir.x, -this.rt.playerDir.z);
    this.liveClock = g.hud.cameraClock;
    Object.assign(this.rt.fx, { nv: 0, glitch: 0, tracking: 0.08, static: 0.9, black: 1, exposure: 1 });
    this.tapeCam.position.copy(cam.position);
    this.tapeCam.quaternion.copy(cam.quaternion);
    g.monster.suspendForTape();
    g.monster.entity.setSkinGlow(2);
    g.state.set(GameStateId.VHS);
    g.cam.inputLocked = true;
    // en escritorio se libera el mouse para poder apretar STOP
    g.input.exitLock();
    g.audio.play('tapeInsert', { bus: 'ui' });
    g.hud.setTapeMode(tape);
    g.bus.emit('tape:start', { id });
  }

  /** El jugador aprieta STOP. */
  stop(): void {
    if (!this.playing || this.ending || this.playing.final) return;
    this.finish(false);
  }

  private finish(completed: boolean): void {
    if (this.ending) return;
    this.ending = true;
    this.endTimer = 0.9;
    this.rt.fx.static = 1;
    this.game.audio.play('static', { duration: 0.5, bus: 'tape', volume: 0.6 });
    this.pendingCompleted = completed;
  }

  private cleanup(): void {
    const g = this.game;
    const tape = this.playing!;
    this.hiss?.stop(0.2);
    this.hiss = null;
    this.rt.restoreAll();
    this.lucia.root.visible = false;
    this.avatar.root.visible = false;
    g.monster.resumeFromTape();
    g.monster.entity.setSkinGlow(1);
    this.playing = null;
    g.cam.inputLocked = false;
    g.hud.setTapeMode(null);
    g.state.markWatched(tape.id);
    if (!tape.final) {
      g.audio.play('tapeEject', { bus: 'ui' });
      g.state.set(GameStateId.EXPLORATION);
      g.state.syncViewState();
    }
    g.bus.emit('tape:end', { id: tape.id, completed: this.pendingCompleted });
    const cb = this.onEnd;
    this.onEnd = null;
    cb?.(this.pendingCompleted);
  }

  update(dt: number): void {
    const tape = this.playing;
    if (!tape) return;
    const g = this.game;
    const fx = this.rt.fx;

    if (this.ending) {
      this.endTimer -= dt;
      fx.static = 1;
      if (this.endTimer <= 0) this.cleanup();
      return;
    }

    this.t += dt;
    if (this.t < 0) {
      fx.black = 1;
      fx.static = this.t > -0.5 ? 0.8 : 0;
      return;
    }
    if (!this.hiss) this.hiss = g.audio.loop('tapeHiss', { bus: 'tape', volume: 0.9 });

    // shot actual
    let acc = 0;
    let idx = tape.shots.length;
    for (let i = 0; i < tape.shots.length; i++) {
      if (this.t < acc + tape.shots[i].dur) {
        idx = i;
        break;
      }
      acc += tape.shots[i].dur;
    }
    if (idx >= tape.shots.length) {
      this.finish(true);
      return;
    }
    if (idx !== this.shot) {
      this.shot = idx;
      this.shotStart = acc;
      this.cut = 0.28;
      fx.nv = tape.shots[idx].nv ? 1 : 0;
      fx.exposure = tape.shots[idx].exposure ?? 1;
      fx.black = 0;
      if (idx > 0) g.audio.play('static', { duration: 0.25, bus: 'tape', volume: 0.35 });
      tape.shots[idx].enter?.(this.rt);
    }
    const shot = tape.shots[idx];
    const st = this.t - this.shotStart;
    shot.update?.(this.rt, st / shot.dur, st);
    this.lucia.update(dt);
    this.avatar.update(dt);

    // corte con estática entre planos
    this.cut = Math.max(0, this.cut - dt);
    fx.static = damp(fx.static, 0, 8, dt) + (this.cut > 0 ? this.cut * 2.5 : 0);

    // subtítulos
    while (this.lineIdx < tape.lines.length && tape.lines[this.lineIdx].at <= this.t) {
      const line = tape.lines[this.lineIdx++];
      g.hud.subtitle(line.text, line.dur);
      g.audio.play(line.whisper ? 'voiceWhisper' : 'voice', { duration: line.dur * 0.85, bus: 'tape', volume: line.whisper ? 0.3 : 0.22 });
    }
    // eventos de la cinta
    const cues = tape.cues ?? [];
    while (this.cueIdx < cues.length && cues[this.cueIdx].at <= this.t) cues[this.cueIdx++].run(this.rt);
  }
}
