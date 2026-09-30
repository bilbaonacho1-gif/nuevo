import type { Game } from '../Game';
import { formatClock } from '../core/math';
import { GameStateId } from '../core/types';
import type { TapeDef } from '../story/tapes';

/** Hora inicial del reloj de la cámara: quedó trabado en la noche del 14 de octubre de 1998. */
const CAMERA_CLOCK_START = 23 * 3600 + 47 * 60 + 10;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  return el;
}

function clock12(seconds: number): string {
  const s = ((Math.floor(seconds) % 86400) + 86400) % 86400;
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, ' ')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}

/**
 * Interfaz del visor: debe parecer una videocámara real.
 * Blanco/gris; rojo sólo para REC, advertencias y batería crítica.
 */
export class HUD {
  readonly el = h('div', 'hud');
  private vf = h('div', 'vf');
  private recDot = h('span', 'rec-dot', '●');
  private recLabel = h('span', 'rec-label', 'REC');
  private counter = h('span', 'counter', '0:00:00');
  private battery = h('div', 'battery top-right');
  private batFill = h('i');
  private batText = h('span', 'bat-text', 'BATTERY 87%');
  private midLeft = h('div', 'mid-left', 'SP<br>AF');
  private playMode = h('div', 'play-mode', '▶ PLAY');
  private date = h('div', 'date', 'OCT. 14 1998');
  private time = h('div', 'time', '11:47:10 PM');
  private nvLabel = h('div', 'nv-label', 'NIGHT VISION');
  private zoomVal = h('span', 'zval', '1.0x');
  private zoomMark = h('i');
  private reticle = h('div', 'reticle');
  private hint = h('div', 'hint');
  private subs = h('div', 'subs');
  private toastEl = h('div', 'toast');
  private msg = h('div', 'message');
  private gyro = h('div', 'gyro-status');
  private promptEl = h('div', 'prompt');
  private promptKeys: ((e: KeyboardEvent) => void) | null = null;
  private keys = h('div', 'keys-hint', '[C] CÁMARA · [N] VISIÓN NOCTURNA · [B] BATERÍA · RUEDA: ZOOM · [ESC] PAUSA');
  readonly buttons: Record<'rec' | 'nv' | 'bat' | 'zt' | 'zw' | 'menu' | 'stop', HTMLButtonElement>;
  private subsTimer = 0;
  private toastTimer = 0;
  private msgTimer = 0;
  private jitterTimer = 0;
  private hintText: string | null = null;
  private tape: TapeDef | null = null;
  /** Reloj de la cámara (segundos desde medianoche). */
  cameraClock = CAMERA_CLOCK_START;

  constructor(
    private game: Game,
    parent: HTMLElement,
  ) {
    const corners = ['tl', 'tr', 'bl', 'br'].map((c) => h('i', `corner ${c}`));
    const topLeft = h('div', 'top-left');
    topLeft.append(this.recDot, this.recLabel, this.counter);
    const icon = h('span', 'bat-icon');
    icon.append(this.batFill);
    this.battery.append(icon, this.batText);
    const bottomLeft = h('div', 'bottom-left');
    bottomLeft.append(this.date, this.time);
    const zoom = h('div', 'zoom');
    const zbar = h('span', 'zbar');
    zbar.append(this.zoomMark);
    zoom.append(h('span', '', 'W'), zbar, h('span', '', 'T'), this.zoomVal);
    const bottomRight = h('div', 'bottom-right');
    bottomRight.append(this.nvLabel, zoom);
    this.vf.append(...corners, topLeft, this.battery, this.midLeft, this.playMode, bottomLeft, bottomRight, h('div', 'center-cross'));

    const controls = h('div', 'controls');
    const mk = (cls: string, html: string, fn: () => void) => {
      const b = h('button', `btn ${cls}`, html);
      b.type = 'button';
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        fn();
      });
      controls.append(b);
      return b;
    };
    this.buttons = {
      rec: mk('btn-rec', '<span class="dot">●</span> REC', () => game.camcorder.toggle()),
      nv: mk('btn-nv', 'NV', () => game.nightVision.toggle()),
      bat: mk('btn-bat', 'BAT +', () => game.story.useBattery()),
      zt: mk('btn-zt', 'T', () => game.camcorder.zoom(0.5)),
      zw: mk('btn-zw', 'W', () => game.camcorder.zoom(-0.5)),
      menu: mk('btn-menu', 'II', () => game.togglePause()),
      stop: mk('btn-stop', '■ STOP', () => game.vhs.stop()),
    };
    this.el.append(this.vf, this.reticle, this.hint, this.subs, this.toastEl, this.msg, controls, this.promptEl, this.gyro, this.keys);
    parent.append(this.el);
    this.el.style.display = 'none';
  }

  show(): void {
    this.el.style.display = '';
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  setGyroStatus(active: boolean): void {
    this.gyro.textContent = active ? 'GYRO: ACTIVE' : 'GYRO: FALLBACK';
    this.gyro.classList.add('on');
    setTimeout(() => this.gyro.classList.remove('on'), 6000);
    if (!active) {
      this.keys.classList.add('on');
      setTimeout(() => this.keys.classList.remove('on'), 12000);
    }
  }

  setHint(text: string | null): void {
    if (text === this.hintText) return;
    this.hintText = text;
    if (text) this.hint.textContent = text;
    this.hint.classList.toggle('on', !!text);
    this.reticle.classList.toggle('active', !!text);
  }

  pulseReticle(hit: boolean): void {
    this.reticle.classList.remove('pulse');
    void this.reticle.offsetWidth;
    if (hit) this.reticle.classList.add('pulse');
  }

  subtitle(text: string, dur: number): void {
    this.subs.textContent = text;
    this.subs.classList.add('on');
    this.subsTimer = dur;
  }

  /** Aviso breve arriba (objetos obtenidos, estado de la cámara). */
  toast(text: string, dur = 2.6): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('on');
    this.toastTimer = dur;
  }

  /** Mensaje de narración/ayuda más largo. */
  message(text: string, dur = 4): void {
    this.msg.textContent = text;
    this.msg.classList.add('on');
    this.msgTimer = dur;
  }

  jitter(dur: number): void {
    this.jitterTimer = Math.max(this.jitterTimer, dur);
  }

  flashBattery(): void {
    this.battery.classList.remove('flash');
    void this.battery.offsetWidth;
    this.battery.classList.add('flash');
  }

  setTapeMode(tape: TapeDef | null): void {
    this.tape = tape;
    this.vf.classList.toggle('tape', !!tape);
    if (tape) this.playMode.textContent = `▶ PLAY  ${tape.label}`;
  }

  /** Pregunta con botones grandes (p. ej. al encontrar una cinta). */
  prompt(text: string, options: { label: string; fn: () => void }[]): void {
    this.closePrompt();
    this.setHint(null);
    this.msgTimer = 0;
    this.msg.classList.remove('on');
    const box = this.promptEl;
    box.innerHTML = '';
    const t = h('div', 'prompt-text');
    t.textContent = text;
    const row = h('div', 'prompt-row');
    options.forEach((o, i) => {
      const b = h('button', `btn-screen on${i === 0 ? ' primary' : ''}`);
      b.type = 'button';
      b.textContent = o.label;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closePrompt();
        o.fn();
      });
      row.append(b);
    });
    box.append(t, row);
    box.classList.add('on');
    this.game.input.exitLock();
    this.promptKeys = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key.toLowerCase() === 'e' || e.key === ' ') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.closePrompt();
        options[0].fn();
      } else if (e.key === 'Escape' && options.length > 1) {
        e.stopImmediatePropagation();
        this.closePrompt();
        options[options.length - 1].fn();
      }
    };
    window.addEventListener('keydown', this.promptKeys, true);
  }

  get prompting(): boolean {
    return this.promptEl.classList.contains('on');
  }

  closePrompt(): void {
    this.promptEl.classList.remove('on');
    if (this.promptKeys) window.removeEventListener('keydown', this.promptKeys, true);
    this.promptKeys = null;
  }

  hintButton(name: keyof HUD['buttons'], on: boolean): void {
    this.buttons[name].classList.toggle('pulse-hint', on);
  }

  update(dt: number): void {
    const g = this.game;
    const s = g.state;
    const playing = s.is(GameStateId.VHS) && !!this.tape;
    const camVisible = (s.cameraOn || playing) && g.post.params.blackout < 0.98;
    this.vf.classList.toggle('on', camVisible);
    this.el.classList.toggle('jitter', this.jitterTimer > 0);
    this.jitterTimer = Math.max(0, this.jitterTimer - dt);

    this.cameraClock += dt;
    if (playing) {
      const c = g.vhs.clock;
      this.date.textContent = c.date.replace('OCT', 'OCT.');
      this.time.textContent = clock12(c.seconds);
      this.counter.textContent = formatClock(Math.max(0, g.vhs.t));
      this.recDot.style.visibility = 'hidden';
      this.recLabel.textContent = '';
    } else {
      this.date.textContent = 'OCT. 14 1998';
      this.time.textContent = clock12(this.cameraClock);
      this.counter.textContent = formatClock(g.camcorder.recordSeconds);
      this.recDot.style.visibility = '';
      this.recLabel.textContent = 'REC';
    }

    // batería
    const lvl = g.battery.display;
    this.batText.textContent = `BATTERY ${lvl}%`;
    this.batFill.style.width = `calc(${Math.max(0, Math.min(100, lvl))}% - 2px)`;
    this.battery.classList.toggle('low', lvl <= 20 && lvl > 5);
    this.battery.classList.toggle('critical', lvl <= 5);

    this.nvLabel.classList.toggle('on', playing ? g.vhs.fx.nv > 0.5 : s.nightVision);
    const z = g.cam.zoom;
    this.zoomVal.textContent = `${z.toFixed(1)}x`;
    this.zoomMark.style.left = `${((z - 1) / 2) * 100}%`;

    // retícula: sólo cuando hay control
    this.reticle.classList.toggle('hidden', !g.canInteract);

    // botones
    const free = s.isFree || s.is(GameStateId.CHASE);
    const hasCam = s.inventory.camera;
    const b = this.buttons;
    b.rec.classList.toggle('show', hasCam && free);
    b.rec.classList.toggle('active', s.cameraOn);
    b.nv.classList.toggle('show', hasCam && free);
    b.nv.classList.toggle('active', s.nightVision);
    b.bat.classList.toggle('show', s.inventory.batteries > 0 && free);
    b.bat.textContent = `BAT +${s.inventory.batteries > 1 ? ` ×${s.inventory.batteries}` : ''}`;
    b.zt.classList.toggle('show', s.cameraOn && free);
    b.zw.classList.toggle('show', s.cameraOn && free);
    b.menu.classList.toggle('show', free || playing);
    b.stop.classList.toggle('show', playing && !this.tape?.final && g.vhs.t > 0.5);

    if (this.subsTimer > 0) {
      this.subsTimer -= dt;
      if (this.subsTimer <= 0) this.subs.classList.remove('on');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('on');
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.msg.classList.remove('on');
    }
  }

  clearTexts(): void {
    this.subsTimer = this.toastTimer = this.msgTimer = 0;
    this.subs.classList.remove('on');
    this.toastEl.classList.remove('on');
    this.msg.classList.remove('on');
    this.setHint(null);
  }
}
