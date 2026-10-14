export type LookMode = 'gyro' | 'pointerlock' | 'drag';

export interface InputCallbacks {
  tap: (x: number, y: number, fromCenter: boolean) => void;
  toggleCamera: () => void;
  toggleNightVision: () => void;
  pause: () => void;
  zoom: (delta: number) => void;
  useBattery: () => void;
  stopTape: () => void;
  lockLost: () => void;
}

interface PointerInfo {
  x: number;
  y: number;
  startX: number;
  startY: number;
  startT: number;
  moved: number;
}

/**
 * Entrada unificada: mouse, touch, pointer lock y teclado.
 * El giroscopio lo maneja GyroscopeController; acá sólo se suma el arrastre horizontal para recentrar.
 */
export class InputManager {
  mode: LookMode = 'drag';
  enabled = false;
  sensitivity = 1;
  private lookX = 0;
  private lookY = 0;
  private pointers = new Map<number, PointerInfo>();
  private pinchDist = 0;
  private cb: InputCallbacks;
  private ignoreNextClick = false;
  private intentionalUnlock = false;
  private skipMoves = 0;

  constructor(
    private el: HTMLElement,
    cb: InputCallbacks,
  ) {
    this.cb = cb;
    el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKey);
    document.addEventListener('pointerlockchange', this.onLockChange);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get locked(): boolean {
    return document.pointerLockElement === this.el;
  }

  get prefersPointerLock(): boolean {
    return matchMedia('(pointer: fine)').matches && 'requestPointerLock' in this.el;
  }

  requestLock(): void {
    if (this.mode !== 'pointerlock' || this.locked) return;
    try {
      const r = this.el.requestPointerLock() as unknown;
      if (r instanceof Promise) r.catch(() => (this.mode = 'drag'));
    } catch {
      this.mode = 'drag';
    }
  }

  /** Libera el mouse a propósito (documentos, menús): no debe abrir la pausa. */
  exitLock(): void {
    if (!this.locked) return;
    this.intentionalUnlock = true;
    document.exitPointerLock();
  }

  /** Devuelve el movimiento de mirada acumulado (radianes) y lo reinicia. */
  consumeLook(): { dx: number; dy: number } {
    const out = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (this.mode === 'pointerlock' && !this.locked && e.pointerType === 'mouse') {
      this.requestLock();
      this.ignoreNextClick = true;
      return;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, startT: performance.now(), moved: 0 });
    if (this.pointers.size === 2) this.pinchDist = this.currentPinch();
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (this.locked) {
      if (this.skipMoves > 0) {
        this.skipMoves--;
        return;
      }
      if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
      const k = 0.0022 * this.sensitivity;
      this.lookX -= e.movementX * k;
      this.lookY -= e.movementY * k;
      return;
    }
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved += Math.abs(dx) + Math.abs(dy);

    if (this.pointers.size >= 2) {
      const d = this.currentPinch();
      if (this.pinchDist > 0) this.cb.zoom((d - this.pinchDist) * 0.01);
      this.pinchDist = d;
      return;
    }
    // arrastrar "agarra" la escena: el mundo sigue al dedo
    const k = (this.mode === 'gyro' ? 0.004 : 0.0045) * this.sensitivity;
    this.lookX += dx * k;
    if (this.mode !== 'gyro') this.lookY += dy * k;
    if (e.cancelable) e.preventDefault();
  };

  private onUp = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (!this.enabled) return;
    if (this.locked && e.pointerType === 'mouse' && e.type === 'pointerup') {
      if (this.ignoreNextClick) {
        this.ignoreNextClick = false;
        return;
      }
      this.cb.tap(innerWidth / 2, innerHeight / 2, true);
      return;
    }
    if (!p || e.type === 'pointercancel') return;
    const dt = performance.now() - p.startT;
    if (p.moved < 14 && dt < 450) this.cb.tap(p.startX, p.startY, false);
  };

  private currentPinch(): number {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.cb.zoom(-Math.sign(e.deltaY) * 0.25);
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' || k === 'p') {
      this.cb.pause();
      return;
    }
    if (!this.enabled) return;
    switch (k) {
      case 'c':
        this.cb.toggleCamera();
        break;
      case 'n':
        this.cb.toggleNightVision();
        break;
      case 'b':
        this.cb.useBattery();
        break;
      case 's':
      case 'backspace':
        this.cb.stopTape();
        break;
      case 'z':
      case '+':
        this.cb.zoom(0.35);
        break;
      case 'x':
      case '-':
        this.cb.zoom(-0.35);
        break;
      case 'e':
      case ' ':
        e.preventDefault();
        this.cb.tap(innerWidth / 2, innerHeight / 2, true);
        break;
    }
  };

  private onLockChange = (): void => {
    // Chrome a veces manda un salto enorme justo al capturar el mouse: se descartan los primeros eventos
    if (this.locked) {
      this.skipMoves = 2;
      return;
    }
    if (this.intentionalUnlock) {
      this.intentionalUnlock = false;
      return;
    }
    if (this.enabled && this.mode === 'pointerlock') this.cb.lockLost();
  };
}
