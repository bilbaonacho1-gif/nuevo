import * as THREE from 'three';
import type { Game } from '../Game';
import { LoopHandle } from '../audio/AudioSystem';
import { chance, clamp, pick, rand } from '../core/math';
import { GameStateId, MonsterStateId, NodeId } from '../core/types';
import { MonsterEntity, MonsterPose } from '../entities/Monster';
import { APPROACH, AnchorDef, BASEMENT_BOUNDS, NODES } from '../scenes/layout';

type Mode = 'absent' | 'scripted' | 'stalk' | 'hunt' | 'actor';

interface Glide {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  pose: MonsterPose;
}

interface Sequence {
  onDone: () => void;
}

interface Saved {
  mode: Mode;
  present: boolean;
  pos: THREE.Vector3;
  rotY: number;
  pose: MonsterPose;
}

/** Región central del visor donde la entidad se considera "observada" (coordenadas NDC). */
const FOCUS_X = 0.72;
const FOCUS_Y = 0.82;

/**
 * Comportamiento de la entidad.
 *  - Sólo existe visualmente a través de la cámara encendida.
 *  - Mientras está en el centro del visor (observada) no se mueve.
 *  - Cuando nadie la mira, cambia de posición siguiendo rutas narrativas (no al azar).
 */
export class MonsterSystem {
  readonly entity = new MonsterEntity();
  mode: Mode = 'absent';
  state: MonsterStateId = MonsterStateId.HIDDEN;
  present = false;
  observed = false;
  inFrame = false;
  everObserved = false;
  /** Ángulo entre la dirección de la cámara y la dirección hacia la entidad (grados). */
  angle = 180;
  distance = 99;
  /** 0..1, para interferencias y audio. */
  proximity = 0;
  unobserved = 0;
  private observedTime = 0;
  private observedAtAnchor = 0;
  private seenAtAnchor = false;
  private path: AnchorDef[] = [];
  private index = 0;
  private floorY = 0;
  private stepDelay = 4;
  private cooldown = 6;
  private stalkNodes = new Set<NodeId>();
  private stalkCooldown: [number, number] = [35, 60];
  private stalkStep: [number, number] = [4, 8];
  private nearTimer = 0;
  private stared = false;
  private glide: Glide | null = null;
  private glideTick = 0;
  private seq: Sequence | null = null;
  private nudged = false;
  private huntStep: [number, number] = [2.0, 2.8];
  private attackRange = 1.4;
  private nearLoop: LoopHandle | null = null;
  private breathTimer = 0;
  private saved: Saved | null = null;
  private raycaster = new THREE.Raycaster();
  private occCache: boolean[] = [false, false, false];
  private frame = 0;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private game: Game) {
    game.scene.add(this.entity.root);
    game.bus.on('node:leave', () => this.onPlayerLeave());
  }

  // ------------------------------------------------------------------ API narrativa
  enableStalk(nodes: NodeId[], cooldown: [number, number], step: [number, number]): void {
    if (this.mode === 'hunt' || this.mode === 'actor') return;
    this.stalkNodes = new Set(nodes);
    this.stalkCooldown = cooldown;
    this.stalkStep = step;
    if (this.mode !== 'scripted') this.mode = 'stalk';
  }

  setCooldown(seconds: number): void {
    this.cooldown = seconds;
  }

  disable(): void {
    this.vanish(false);
    this.mode = 'absent';
    this.seq = null;
  }

  /** Primera aparición: al fondo del pasillo, sin susto. Se acerca cada vez que no se la mira. */
  startScripted(anchors: AnchorDef[], floorY: number, onDone: () => void): void {
    this.mode = 'scripted';
    this.seq = { onDone };
    this.floorY = floorY;
    this.path = anchors;
    this.index = 0;
    this.nudged = false;
    this.place(anchors[0], true);
  }

  startHunt(from: THREE.Vector3, pose: MonsterPose = 'stand'): void {
    this.mode = 'hunt';
    this.floorY = from.y;
    this.path = [];
    this.index = 0;
    this.placeAt(from, pose);
    this.stepDelay = 4.5;
  }

  get hunting(): boolean {
    return this.mode === 'hunt';
  }

  /** Coloca a la entidad en un punto (eventos del final). */
  placeAt(pos: THREE.Vector3, pose: MonsterPose, lookAt?: THREE.Vector3): void {
    this.present = true;
    this.glide = null;
    this.entity.placeFacing(pos, lookAt ?? this.playerFloor());
    this.entity.setPose(pose);
    this.resetCounters();
  }

  // ------------------------------------------------------------------ cintas
  suspendForTape(): void {
    if (this.mode === 'actor') return;
    this.saved = {
      mode: this.mode,
      present: this.present,
      pos: this.entity.root.position.clone(),
      rotY: this.entity.root.rotation.y,
      pose: this.entity.poseName,
    };
    this.mode = 'actor';
    this.entity.root.visible = false;
    this.stopNearLoop();
  }

  actor(pos: THREE.Vector3 | null, lookAt?: THREE.Vector3, pose: MonsterPose = 'stand'): void {
    if (!pos) {
      this.entity.root.visible = false;
      return;
    }
    this.entity.placeFacing(pos, lookAt ?? pos.clone().add(new THREE.Vector3(0, 0, 1)));
    this.entity.setPose(pose);
    this.entity.root.visible = true;
  }

  resumeFromTape(): void {
    const s = this.saved;
    this.saved = null;
    if (!s) return;
    this.mode = s.mode;
    this.present = s.present;
    this.entity.root.position.copy(s.pos);
    this.entity.root.rotation.set(0, s.rotY, 0);
    this.entity.setPose(s.pose);
    this.resetCounters();
  }

  // ------------------------------------------------------------------ internos
  private resetCounters(): void {
    this.unobserved = 0;
    this.observedTime = 0;
    this.observedAtAnchor = 0;
    this.seenAtAnchor = false;
    this.nearTimer = 0;
    this.stared = false;
  }

  private playerFloor(): THREE.Vector3 {
    const b = this.game.cam.base;
    return new THREE.Vector3(b.x, NODES[this.game.state.node].floorY, b.z);
  }

  private anchorPos(a: AnchorDef): THREE.Vector3 {
    return new THREE.Vector3(a.x, this.floorY, a.z);
  }

  private place(a: AnchorDef, first = false): void {
    this.present = true;
    this.glide = null;
    this.entity.placeFacing(this.anchorPos(a), this.playerFloor());
    this.entity.setPose(a.pose);
    this.resetCounters();
    this.stepDelay = rand(this.stalkStep[0], this.stalkStep[1]);
    if (first) this.setState(MonsterStateId.IDLE);
  }

  private vanish(emit = true): void {
    if (!this.present) return;
    this.present = false;
    this.glide = null;
    this.entity.root.visible = false;
    this.stopNearLoop();
    if (emit) this.setState(MonsterStateId.DISAPPEAR);
  }

  private setState(s: MonsterStateId): void {
    if (s === this.state) return;
    this.state = s;
    this.game.bus.emit('monster:state', { state: s });
  }

  private onPlayerLeave(): void {
    if (this.mode === 'scripted' && this.present) {
      this.vanish();
      this.finishSequence();
    } else if (this.mode === 'stalk' && this.present) {
      this.vanish();
      this.cooldown = rand(7, 14);
    }
  }

  private finishSequence(): void {
    const s = this.seq;
    this.seq = null;
    if (this.mode === 'scripted') this.mode = this.stalkNodes.size ? 'stalk' : 'absent';
    s?.onDone();
  }

  /** ¿El punto (a la altura del pecho) cae dentro del cuadro de la cámara encendida? */
  private pointInView(p: THREE.Vector3): boolean {
    if (!this.game.state.cameraOn) return false;
    const v = this.tmp2.copy(p);
    v.y += 1.4;
    v.project(this.game.cam.camera);
    return v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
  }

  private computeVisibility(): void {
    const g = this.game;
    const cam = g.cam.camera;
    const camPos = cam.position;
    const chest = this.entity.probes[1].getWorldPosition(this.tmp);
    const dir = this.tmp2.copy(chest).sub(camPos);
    const d = dir.length();
    dir.normalize();
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    this.angle = THREE.MathUtils.radToDeg(Math.acos(clamp(fwd.dot(dir), -1, 1)));
    const root = this.entity.root.position;
    this.distance = Math.hypot(root.x - camPos.x, root.z - camPos.z);
    void d;

    this.observed = false;
    this.inFrame = false;
    if (!g.state.cameraOn || g.state.is(GameStateId.VHS)) return;
    this.frame++;
    for (let i = 0; i < this.entity.probes.length; i++) {
      const wp = this.entity.probes[i].getWorldPosition(new THREE.Vector3());
      const ndc = wp.clone().project(cam);
      if (ndc.z > 1 || ndc.z < -1 || Math.abs(ndc.x) > 1.02 || Math.abs(ndc.y) > 1.02) continue;
      // oclusión por paredes (se recalcula cada pocos cuadros)
      if ((this.frame + i) % 3 === 0) {
        const to = wp.clone().sub(camPos);
        const dist = to.length();
        this.raycaster.set(camPos, to.normalize());
        this.raycaster.far = Math.max(0.01, dist - 0.2);
        this.occCache[i] = this.raycaster.intersectObjects(g.house.occluders, false).length > 0;
      }
      if (this.occCache[i]) continue;
      this.inFrame = true;
      if (Math.abs(ndc.x) < FOCUS_X && Math.abs(ndc.y) < FOCUS_Y) this.observed = true;
    }
  }

  /** Avanza hacia una nueva posición: se desliza si está en la periferia, se teletransporta si nadie mira. */
  private moveTo(pos: THREE.Vector3, pose: MonsterPose, force = false): boolean {
    const g = this.game;
    if (this.inFrame) {
      this.glide = { from: this.entity.root.position.clone(), to: pos, t: 0, dur: Math.max(0.8, this.entity.root.position.distanceTo(pos) / 0.7), pose };
      this.setState(MonsterStateId.MOVING);
      return true;
    }
    if (!force && this.pointInView(pos)) return false;
    this.entity.placeFacing(pos, this.playerFloor());
    this.entity.setPose(pose);
    this.setState(MonsterStateId.MOVING);
    if (chance(g.state.cameraOn ? 0.45 : 0.7)) g.audio.play('monsterStep', { pos: pos.clone().setY(pos.y + 0.2), volume: 0.9 });
    return true;
  }

  private updateGlide(dt: number): boolean {
    const gl = this.glide;
    if (!gl) return false;
    if (this.observed) return true; // congelada a mitad de camino
    gl.t = Math.min(1, gl.t + dt / gl.dur);
    this.glideTick -= dt;
    if (this.glideTick <= 0) {
      // movimiento entrecortado, antinatural
      this.glideTick = rand(0.08, 0.2);
      const p = this.tmp.copy(gl.from).lerp(gl.to, gl.t);
      this.entity.placeFacing(p, this.playerFloor());
    }
    if (gl.t >= 1) {
      this.entity.placeFacing(gl.to, this.playerFloor());
      this.entity.setPose(gl.pose);
      this.glide = null;
      return false;
    }
    return true;
  }

  update(dt: number): void {
    const g = this.game;
    if (this.mode === 'actor') return;
    this.cooldown -= dt;

    if (!this.present) {
      this.entity.root.visible = false;
      this.proximity = Math.max(0, this.proximity - dt);
      if (this.state !== MonsterStateId.HIDDEN && this.state !== MonsterStateId.ATTACK) this.setState(MonsterStateId.HIDDEN);
      if (this.mode === 'stalk') this.trySpawn();
      return;
    }

    this.computeVisibility();
    // regla principal: sólo se la ve a través de la cámara
    this.entity.root.visible = g.state.cameraOn;
    this.entity.animate(dt, g.state.time, this.observed || !this.inFrame);

    if (this.observed) {
      if (!this.everObserved) {
        this.everObserved = true;
        g.bus.emit('monster:observed', { first: true });
      } else if (this.observedTime === 0) g.bus.emit('monster:observed', { first: false });
      this.observedTime += dt;
      this.observedAtAnchor += dt;
      this.unobserved = 0;
      this.seenAtAnchor = true;
    } else {
      this.observedTime = 0;
      this.unobserved += dt;
    }

    const gliding = this.updateGlide(dt);
    if (!gliding) {
      if (this.mode === 'scripted') this.updateScripted();
      else if (this.mode === 'stalk') this.updateStalk(dt);
      else if (this.mode === 'hunt') this.updateHunt();
    }

    if (!this.present) return;
    if (this.observed) this.setState(MonsterStateId.OBSERVED);
    else if (this.glide) this.setState(MonsterStateId.MOVING);
    else if (this.distance < 2.6) this.setState(MonsterStateId.NEAR);
    else if (this.inFrame) this.setState(MonsterStateId.IDLE);
    else this.setState(MonsterStateId.HIDDEN);

    this.proximity = g.state.cameraOn ? clamp(1 - (this.distance - 1.2) / 6, 0, 1) * (this.inFrame ? 1 : 0.5) : 0;
    this.updateAudio(dt);
  }

  private updateScripted(): void {
    const last = this.index >= this.path.length - 1;
    const camOn = this.game.state.cameraOn;
    // el jugador todavía no la vio: esperar, y si tarda mucho, un crujido la delata
    if (!this.seenAtAnchor) {
      if (this.index === 0) {
        if (camOn && !this.nudged && this.unobserved > 11) {
          this.nudged = true;
          this.game.audio.play('creak', { pos: this.entity.root.position.clone().setY(this.floorY + 0.3), volume: 1.2, duration: 1.1 });
        }
        if (this.unobserved < (camOn ? 22 : 4)) return;
      } else if (this.unobserved < (camOn ? 6 : 3)) return;
    } else if (this.unobserved < 0.55) return;

    if (last) {
      if (!camOn) this.game.audio.play('monsterBreath', { pos: this.entity.root.position.clone().setY(this.floorY + 1.8), volume: 0.8 });
      this.vanish();
      this.finishSequence();
      return;
    }
    const next = this.path[this.index + 1];
    if (this.moveTo(this.anchorPos(next), next.pose)) {
      this.index++;
      this.resetCounters();
    }
  }

  private trySpawn(): void {
    const g = this.game;
    if (this.cooldown > 0) return;
    if (!g.state.isFree || g.state.walking || !this.stalkNodes.has(g.state.node)) return;
    const paths = APPROACH[g.state.node];
    if (!paths?.length) return;
    this.floorY = NODES[g.state.node].floorY;
    const options = paths.filter((p) => !this.pointInView(this.anchorPos(p[0])));
    if (!options.length) {
      this.cooldown = 1;
      return;
    }
    this.path = pick(options);
    this.index = 0;
    this.place(this.path[0], true);
  }

  private updateStalk(dt: number): void {
    const last = this.index >= this.path.length - 1;
    if (this.observedAtAnchor > (last ? 2.5 : 6)) this.stared = true;
    if (this.stared && this.unobserved > 0.45) {
      // se la sostuvo con la mirada: se va (cuando dejás de apuntarla)
      this.vanish();
      this.cooldown = rand(this.stalkCooldown[0], this.stalkCooldown[1]);
      return;
    }
    if (last) {
      if (!this.observed) {
        this.nearTimer += dt;
        if (this.nearTimer > 3.6) this.touch();
      } else this.nearTimer = 0;
      return;
    }
    if (this.unobserved > this.stepDelay) {
      const next = this.path[this.index + 1];
      if (this.moveTo(this.anchorPos(next), next.pose)) {
        this.index++;
        this.resetCounters();
        this.stepDelay = rand(this.stalkStep[0], this.stalkStep[1]);
      } else this.unobserved = this.stepDelay - 0.5;
    }
  }

  private updateHunt(): void {
    const target = this.playerFloor();
    const pos = this.entity.root.position;
    const dist = Math.hypot(target.x - pos.x, target.z - pos.z);
    if (dist <= this.attackRange) {
      if (this.unobserved > 0.9) this.attack();
      return;
    }
    if (this.unobserved < this.stepDelay) return;
    const dir = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z).normalize();
    const len = Math.min(1.3, dist - this.attackRange * 0.85);
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(rand(-0.3, 0.3));
    const next = pos.clone().addScaledVector(dir, len).add(side);
    next.x = clamp(next.x, BASEMENT_BOUNDS.x0, BASEMENT_BOUNDS.x1);
    next.z = clamp(next.z, BASEMENT_BOUNDS.z0, BASEMENT_BOUNDS.z1);
    next.y = this.floorY;
    const close = dist - len <= this.attackRange + 0.2;
    if (this.moveTo(next, close ? 'reach' : pick(['lean', 'stand', 'crouch'] as const), true)) {
      this.unobserved = 0;
      this.stepDelay = rand(this.huntStep[0], this.huntStep[1]);
    }
  }

  private touch(): void {
    this.game.bus.emit('monster:touch', undefined);
    this.vanish();
    this.cooldown = rand(this.stalkCooldown[0], this.stalkCooldown[1]);
  }

  private attack(): void {
    this.setState(MonsterStateId.ATTACK);
    this.mode = 'absent';
    this.present = false;
    this.stopNearLoop();
    this.game.bus.emit('monster:attack', undefined);
  }

  private updateAudio(dt: number): void {
    const g = this.game;
    const pos = this.entity.root.position.clone().setY(this.floorY + 1.7);
    if (this.distance < 6.5) {
      const loop = this.nearLoop ?? (this.nearLoop = g.audio.loop('monsterNear', { pos, volume: 0 }));
      loop.setPosition(pos);
      loop.setVolume((1 - this.distance / 6.5) * 0.55, 0.3);
    } else this.stopNearLoop();

    // cuando está cerca y la cámara está apagada: respiración
    if (this.distance < 3.2 && !this.observed) {
      this.breathTimer -= dt;
      if (this.breathTimer <= 0) {
        this.breathTimer = rand(3.8, 5.5);
        g.audio.play('monsterBreath', { pos, volume: 0.9 });
      }
    }
  }

  private stopNearLoop(): void {
    this.nearLoop?.stop(0.6);
    this.nearLoop = null;
  }
}
