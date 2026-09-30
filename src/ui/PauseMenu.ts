import type { Game } from '../Game';
import { TAPES } from '../story/tapes';

/** Pausa + inventario minimalista (CAMERA / BATTERIES / VHS TAPES / KEYS) + ajustes. */
export class PauseMenu {
  private root = document.createElement('div');
  open = false;

  constructor(
    private game: Game,
    parent: HTMLElement,
  ) {
    this.root.className = 'screen menu gone';
    parent.append(this.root);
  }

  show(): void {
    this.render();
    this.root.classList.remove('gone', 'hidden');
    this.open = true;
  }

  hide(): void {
    this.root.classList.add('gone');
    this.open = false;
  }

  private render(): void {
    const g = this.game;
    const inv = g.state.inventory;
    const r = this.root;
    r.innerHTML = '';
    const title = document.createElement('h2');
    title.textContent = 'PAUSA';
    const status = document.createElement('div');
    status.className = 'status';
    status.textContent = g.gyroActive ? 'GYRO: ACTIVE' : 'GYRO: FALLBACK';
    r.append(title, status);

    const section = (name: string) => {
      const s = document.createElement('section');
      const h = document.createElement('h3');
      h.textContent = name;
      s.append(h);
      r.append(s);
      return s;
    };
    const row = (parent: HTMLElement, label: string, btn?: { text: string; fn: () => void; disabled?: boolean }) => {
      const d = document.createElement('div');
      d.className = 'row';
      const l = document.createElement('span');
      l.textContent = label;
      d.append(l);
      if (btn) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = btn.text;
        b.disabled = !!btn.disabled;
        b.addEventListener('click', btn.fn);
        d.append(b);
      }
      parent.append(d);
    };

    const obj = section('OBJETIVO');
    const o = document.createElement('div');
    o.className = 'objective';
    o.textContent = g.story.objective;
    obj.append(o);

    const items = section('INVENTARIO');
    row(items, `CAMERA ${inv.camera ? '✓' : '—'}`);
    row(items, `BATTERIES ×${inv.batteries}`, {
      text: 'USAR',
      disabled: inv.batteries === 0 || g.battery.level >= 99,
      fn: () => {
        g.story.useBattery();
        this.render();
      },
    });
    row(items, `KEYS: ${inv.keys.length ? inv.keys.map((k) => k.toUpperCase()).join(', ') : '—'}`);

    const tapes = section('VHS TAPES');
    if (!inv.tapes.length) row(tapes, '—');
    for (const id of inv.tapes) {
      const t = TAPES[id];
      const watched = inv.watched.includes(id);
      row(tapes, `${t.label}${watched ? ' · VISTA' : ''}`, {
        text: '▶ PLAY',
        disabled: !inv.camera || !g.canPlayTapes || !!t.final,
        fn: () => {
          g.togglePause(false);
          g.story.playTape(id);
        },
      });
    }

    const settings = section('AJUSTES');
    const slider = (label: string, value: number, min: number, max: number, step: number, fn: (v: number) => void) => {
      const d = document.createElement('div');
      d.className = 'row';
      const l = document.createElement('span');
      l.textContent = label;
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      input.addEventListener('input', () => fn(Number(input.value)));
      d.append(l, input);
      settings.append(d);
    };
    slider('VOLUMEN', g.settings.volume, 0, 1, 0.05, (v) => g.setSetting('volume', v));
    slider('SENSIBILIDAD', g.settings.sensitivity, 0.3, 2.5, 0.1, (v) => g.setSetting('sensitivity', v));
    if (g.gyroActive) row(settings, 'CENTRAR VISTA', { text: 'OK', fn: () => g.recenter() });

    const actions = document.createElement('div');
    actions.className = 'actions';
    const btn = (text: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', fn);
      actions.append(b);
    };
    btn('CONTINUAR', () => g.togglePause(false));
    btn('REINICIAR', () => location.reload());
    r.append(actions);
  }
}
