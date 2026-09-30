import * as THREE from 'three';
import { clamp, damp, noise1, wrapAngle } from '../core/math';
import { GyroscopeController } from '../input/GyroscopeController';
import { InputManager } from '../input/InputManager';

const PITCH_LIMIT = 1.22; // ~70°: límite natural hacia arriba y abajo
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Cámara en primera persona. Combina giroscopio o mouse/touch con temblor de mano,
 * balanceo al caminar, sacudones por eventos y zoom óptico.
 */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  /** Posición de los ojos (la maneja NavigationSystem). */
  readonly base = new THREE.Vector3(0, 1.6, 0);
  yaw = 0;
  pitch = 0;
  private smoothYaw = 0;
  private smoothPitch = 0;
  private yawOffset = 0;
  private yawOffsetTarget = 0;
  zoom = 1;
  zoomTarget = 1;
  handheld = 0;
  bob = 0;
  private bobPhase = 0;
  private shakeAmount = 0;
  private smoothQ = new THREE.Quaternion();
  private targetQ = new THREE.Quaternion();
  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
  private baseFov = 62;
  private lookTarget: THREE.Vector3 | null = null;
  private lookWeight = 0;
  private lookWeightTarget = 0;
  inputLocked = false;
  /** Posición de ojo real tras el balanceo. */
  readonly eye = new THREE.Vector3();

  constructor(
    private gyro: GyroscopeController,
    private input: InputManager,
  ) {
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.05, 60);
    this.camera.rotation.order = 'YXZ';
  }

  get usingGyro(): boolean {
    return this.input.mode === 'gyro' && this.gyro.active;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    // en vertical se mantiene un campo horizontal razonable
    this.baseFov = aspect >= 1 ? 62 : clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(27)) / aspect)), 62, 92);
    this.camera.updateProjectionMatrix();
  }

  /** Yaw actual de la mirada (radianes, 0 = -Z). */
  get currentYaw(): number {
    this.tmpE.setFromQuaternion(this.camera.quaternion, 'YXZ');
    return this.tmpE.y;
  }

  /** Alinea la mirada horizontal (al llegar a un nodo o en eventos). */
  alignYaw(target: number, instant = false): void {
    if (this.usingGyro) {
      this.tmpE.setFromQuaternion(this.gyro.quaternion, 'YXZ');
      const deviceYaw = this.tmpE.y;
      this.yawOffsetTarget = this.yawOffset + wrapAngle(target - (deviceYaw + this.yawOffset));
      if (instant) this.yawOffset = this.yawOffsetTarget;
    } else {
      this.yaw = this.yaw + wrapAngle(target - this.yaw);
      if (instant) this.smoothYaw = this.yaw;
    }
  }

  setLookAt(target: THREE.Vector3 | null, weight = 1): void {
    if (target) this.lookTarget = target.clone();
    this.lookWeightTarget = target ? weight : 0;
  }

  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  zoomBy(delta: number): void {
    this.zoomTarget = clamp(this.zoomTarget + delta, 1, 3);
  }

  update(dt: number, time: number): void {
    // --- entrada
    const look = this.input.consumeLook();
    if (!this.inputLocked) {
      if (this.usingGyro) {
        this.yawOffsetTarget += look.dx;
        this.yawOffset += look.dx;
      } else {
        this.yaw += look.dx;
        this.pitch = clamp(this.pitch + look.dy, -PITCH_LIMIT, PITCH_LIMIT);
      }
    }

    // --- orientación objetivo
    if (this.usingGyro) {
      this.gyro.update();
      this.yawOffset = damp(this.yawOffset, this.yawOffsetTarget, 4, dt);
      this.tmpE.setFromQuaternion(this.gyro.quaternion, 'YXZ');
      const pitch = clamp(this.tmpE.x, -PITCH_LIMIT, PITCH_LIMIT);
      const roll = this.tmpE.z * 0.6;
      this.tmpE.set(pitch, this.tmpE.y + this.yawOffset, roll, 'YXZ');
      this.targetQ.setFromEuler(this.tmpE);
      this.smoothQ.slerp(this.targetQ, 1 - Math.exp(-dt * 22));
    } else {
      this.smoothYaw = damp(this.smoothYaw, this.yaw, 16, dt);
      this.smoothPitch = damp(this.smoothPitch, this.pitch, 16, dt);
      this.tmpE.set(this.smoothPitch, this.smoothYaw, 0, 'YXZ');
      this.targetQ.setFromEuler(this.tmpE);
      this.smoothQ.copy(this.targetQ);
    }

    // --- mirada forzada por eventos (final, cintas)
    this.lookWeight = damp(this.lookWeight, this.lookWeightTarget, 3, dt);
    const q = this.tmpQ.copy(this.smoothQ);
    if (this.lookTarget && this.lookWeight > 0.001) {
      const m = new THREE.Matrix4().lookAt(this.eye, this.lookTarget, UP);
      const lq = new THREE.Quaternion().setFromRotationMatrix(m);
      q.slerp(lq, this.lookWeight);
    }

    // --- temblor de mano, balanceo al caminar y sacudones
    const hh = this.handheld;
    const nYaw = (noise1(time * 0.55 + 3) - 0.5) * 0.014 * hh + (noise1(time * 2.1 + 9) - 0.5) * 0.003 * hh;
    const nPitch = (noise1(time * 0.47 + 17) - 0.5) * 0.012 * hh + Math.sin(time * 1.6) * 0.0015 * hh;
    const nRoll = (noise1(time * 0.35 + 31) - 0.5) * 0.02 * hh;
    this.bobPhase += dt * 7.6 * this.bob;
    const bobPitch = Math.sin(this.bobPhase * 2) * 0.008 * this.bob;
    this.shakeAmount = damp(this.shakeAmount, 0, 3, dt);
    const s = this.shakeAmount;
    const sy = (Math.random() - 0.5) * s * 0.05;
    const sp = (Math.random() - 0.5) * s * 0.05;
    this.tmpE.set(nPitch + bobPitch + sp, nYaw + sy, nRoll, 'YXZ');
    q.multiply(new THREE.Quaternion().setFromEuler(this.tmpE));
    this.camera.quaternion.copy(q);

    this.eye.copy(this.base);
    this.eye.y += Math.abs(Math.sin(this.bobPhase)) * 0.035 * this.bob;
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.eye.addScaledVector(side, Math.sin(this.bobPhase) * 0.018 * this.bob);
    this.camera.position.copy(this.eye);

    // --- zoom
    this.zoom = damp(this.zoom, this.zoomTarget, 6, dt);
    const fov = this.baseFov / this.zoom;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}
