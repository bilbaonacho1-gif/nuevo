import * as THREE from 'three';
import { TapeId } from '../core/types';
import { smoothstep } from '../core/math';
import { ACTOR_POSES } from '../entities/Actors';
import type { TapeRuntime } from '../systems/VHSSystem';

export interface TapeShot {
  dur: number;
  nv?: boolean;
  exposure?: number;
  enter?: (c: TapeRuntime) => void;
  update?: (c: TapeRuntime, k: number, t: number) => void;
}

export interface TapeLine {
  at: number;
  dur: number;
  text: string;
  whisper?: boolean;
}

export interface TapeCue {
  at: number;
  run: (c: TapeRuntime) => void;
}

export interface TapeDef {
  id: TapeId;
  label: string;
  title: string;
  date: string;
  /** Hora del reloj de la cinta al empezar (segundos desde medianoche). */
  clock: number;
  shots: TapeShot[];
  lines: TapeLine[];
  cues?: TapeCue[];
  /** A partir de este plano el reloj muestra la hora actual de TU cámara. */
  liveClock?: number;
  /** La última cinta: el final toma el control al terminar. */
  final?: boolean;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hms = (h: number, m: number, s: number) => h * 3600 + m * 60 + s;
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);

/** Abre una puerta sólo mientras dura la cinta. */
function doorOverride(c: TapeRuntime, id: string, open: boolean): void {
  c.override(() => {
    const d = c.game.house.doors[id];
    const was = d.open;
    d.setOpen(open, true);
    return () => d.setOpen(was, true);
  });
}

function lampOverride(c: TapeRuntime, id: string, on: boolean): void {
  c.override(() => {
    const f = c.game.house.fixture(id);
    if (!f) return () => undefined;
    const was = f.on;
    const out = f.outUntil;
    f.on = on;
    f.outUntil = 0;
    return () => {
      f.on = was;
      f.outUntil = out;
    };
  });
}

export const TAPES: Record<TapeId, TapeDef> = {
  // ------------------------------------------------------------------ TAPE 01
  tape01: {
    id: 'tape01',
    label: 'TAPE 01',
    title: 'DÍA UNO',
    date: 'OCT 14 1998',
    clock: hms(22, 3, 10),
    shots: [
      {
        dur: 6.5,
        enter: (c) => {
          doorOverride(c, 'front', true);
          lampOverride(c, 'hallLamp', true);
          c.monster(null);
        },
        update: (c, k, t) => c.shoot(lerpV(v(0.1, 1.55, 4.4), v(0, 1.55, 2.0), k), v(0, 1.3, -2), 58, 1.4, t),
      },
      {
        dur: 8.5,
        update: (c, k, t) => {
          const look = k < 0.45 ? lerpV(v(-2, 1.2, -0.5), v(2, 1.1, -1.4), smoothstep(0, 0.45, k)) : lerpV(v(2, 1.1, -1.4), v(0, 1.35, -10), smoothstep(0.45, 0.85, k));
          c.shoot(lerpV(v(0, 1.55, 1.1), v(0, 1.55, -1.4), k), look, 58, 1.2, t);
        },
      },
      {
        dur: 10,
        update: (c, k, t) => {
          c.shoot(lerpV(v(0, 1.55, -2.4), v(0, 1.55, -5.0), smoothstep(0, 0.7, k)), v(0.05, 1.3, -16), 56, 1, t);
          // la figura al fondo, apenas un instante. Ella no la ve.
          if (t > 6.2 && t < 8.6) c.monster(v(0, 0, -15.4), v(0, 0, -4), 'hang');
          else c.monster(null);
        },
      },
    ],
    lines: [
      { at: 0.8, dur: 2.2, text: 'Bueno... ya estoy adentro.' },
      { at: 3.6, dur: 2.4, text: 'Casa Ledesma. Día uno.' },
      { at: 7.0, dur: 2.6, text: 'Nadie entró acá desde el noventa y ocho.' },
      { at: 10.0, dur: 2.2, text: 'Bueno... nadie que haya salido.' },
      { at: 12.6, dur: 2.6, text: 'La cámara estaba en la entrada. Como esperándome.' },
      { at: 15.7, dur: 2.8, text: 'La fecha dice 1998. No la puedo cambiar.' },
      { at: 19.0, dur: 2.4, text: 'Mamá, si ves esto: estoy bien.' },
      { at: 23.3, dur: 1.4, text: '...¿Hola?' },
    ],
  },

  // ------------------------------------------------------------------ TAPE 02
  tape02: {
    id: 'tape02',
    label: 'TAPE 02',
    title: 'LO VI',
    date: 'OCT 14 1998',
    clock: hms(23, 41, 52),
    shots: [
      {
        dur: 7,
        nv: true,
        enter: (c) => {
          lampOverride(c, 'hallLamp', false);
          lampOverride(c, 'hallSconce', false);
          c.monster(v(0, 0, -15.4), v(0, 0, -7), 'stand');
        },
        update: (c, k, t) => c.shoot(v(0, 1.5, -6.8), v(0, 1.2, -16), 52 - k * 14, 0.8, t),
      },
      {
        dur: 3,
        nv: true,
        enter: (c) => c.monster(v(0, 0, -11.6), v(0, 0, -7), 'lean'),
        update: (c, k, t) => c.shoot(v(0, 1.5, -6.8), lerpV(v(0, 1.2, -16), v(1.5, 1.3, -8.0), smoothstep(0, 0.35, k)), 45, 1.6, t),
      },
      {
        dur: 4.5,
        nv: true,
        update: (c, k, t) => c.shoot(v(0, 1.5, -6.8), lerpV(v(1.5, 1.3, -8.0), v(0, 1.25, -16), smoothstep(0, 0.3, k)), 45, 1.4, t),
      },
      {
        dur: 2.4,
        nv: true,
        exposure: 0.55,
        enter: (c) => c.monster(v(0.05, 0, -8.5), v(0, 0, -6.8), 'reach'),
        update: (c, k, t) => c.shoot(v(0, 1.5, -6.8), lerpV(v(0, 1.25, -16), v(-1.8, 1.3, -5.6), smoothstep(0, 0.4, k)), 48, 2, t),
      },
      {
        dur: 3.2,
        nv: true,
        exposure: 0.4,
        update: (c, k, t) => {
          c.shoot(v(0, 1.5, -6.8), lerpV(v(-1.8, 1.3, -5.6), v(0.05, 1.7, -8.5), smoothstep(0, 0.25, k)), 50, 2.4, t);
          c.fx.glitch = k * 0.9;
          c.fx.tracking = 0.1 + k * 0.8;
        },
      },
    ],
    lines: [
      { at: 0.4, dur: 2.6, text: 'Escuché algo. Acá, en el pasillo.', whisper: true },
      { at: 3.6, dur: 2.0, text: '...Hay alguien.', whisper: true },
      { at: 7.4, dur: 1.8, text: 'No. No, no, no...', whisper: true },
      { at: 11.2, dur: 1.8, text: 'Se acercó.', whisper: true },
      { at: 14.9, dur: 1.2, text: '¿Quién...?', whisper: true },
    ],
    cues: [
      { at: 11.5, run: (c) => c.game.audio.play('monsterBreath', { bus: 'tape', volume: 0.5 }) },
      { at: 17.6, run: (c) => c.game.audio.play('interference', { bus: 'tape', duration: 2.2, volume: 0.8 }) },
    ],
  },

  // ------------------------------------------------------------------ TAPE 03
  tape03: {
    id: 'tape03',
    label: 'TAPE 03',
    title: 'LAS REGLAS',
    date: 'OCT 14 1998',
    clock: hms(0, 17, 40),
    shots: [
      {
        dur: 28,
        exposure: 1.2,
        enter: (c) => {
          lampOverride(c, 'bedLamp', true);
          c.placeActor(c.lucia, v(-4.15, 0, -14.75), v(-1.6, 0, -12.2), 'sit');
          c.monster(null);
        },
        update: (c, _k, t) => {
          c.shoot(v(-1.55, 1.05, -12.1), v(-4.5, 0.95, -14.9), 50, 0.08, t);
          // detrás de ella, en el rincón junto a la ventana
          if (t > 9.4 && t < 17.2) c.monster(v(-6.0, 0, -15.1), v(-1.6, 0, -12.2), t > 13.5 ? 'lean' : 'stand');
          else c.monster(null);
          if (t > 20 && t < 22.2) c.lucia.blendTo(ACTOR('sitLookBack'));
          else if (t > 22.2) c.lucia.blendTo(ACTOR('sitHead'));
          else c.lucia.blendTo(ACTOR('sit'));
          c.fx.glitch = t > 16.9 && t < 17.4 ? 0.8 : 0;
        },
      },
    ],
    lines: [
      { at: 0.8, dur: 2.4, text: 'Creo que ya entendí las reglas.' },
      { at: 3.6, dur: 2.6, text: 'Sólo se lo ve a través de la cámara.' },
      { at: 6.6, dur: 3.0, text: 'Y no se mueve... mientras lo estás mirando.' },
      { at: 10.2, dur: 3.4, text: 'Los Ledesma lo sabían. Clara le decía "el señor de la tele".' },
      { at: 14.2, dur: 3.6, text: 'Ernesto escribió que ya estaba acá antes que la casa. El inquilino.' },
      { at: 18.4, dur: 2.2, text: 'Tiene cintas. Abajo. Cientos.' },
      { at: 22.4, dur: 2.8, text: 'Somos nosotros. Todos los que entramos.' },
      { at: 25.8, dur: 1.6, text: 'Voy a bajar.' },
    ],
    cues: [{ at: 17.0, run: (c) => c.game.audio.play('glitchBlip', { bus: 'tape' }) }],
  },

  // ------------------------------------------------------------------ TAPE 04
  tape04: {
    id: 'tape04',
    label: 'TAPE 04',
    title: 'NO LA APAGUES',
    date: 'OCT 14 1998',
    clock: hms(3, 33, 3),
    liveClock: 1,
    shots: [
      {
        dur: 9.5,
        nv: true,
        exposure: 0.22,
        enter: (c) => {
          // la cámara quedó apoyada en la silla, apuntando a la tele. Ella habla desde atrás.
          c.placeActor(c.lucia, null);
          c.monster(null);
        },
        update: (c, _k, t) => {
          c.shoot(v(1.55, -2.3, -25.0), v(2.45, -2.25, -26.3), 50, 0.05, t);
          // su silueta cruza delante del lente
          if (t > 7.2 && t < 8.6) {
            const x = 2.6 - (t - 7.2) * 1.4;
            c.placeActor(c.lucia, v(x, -3, -25.7), v(x - 1, -3, -25.7), 'standing');
          } else c.placeActor(c.lucia, null);
        },
      },
      {
        dur: 8,
        nv: true,
        enter: (c) => {
          c.placeActor(c.lucia, null);
          // la grabación te muestra a vos, ahora, parado donde estás
          const p = c.playerPos.clone();
          p.y = -3;
          const look = p.clone().add(new THREE.Vector3(c.playerDir.x, 0, c.playerDir.z).normalize());
          c.placeActor(c.avatar, p, look, 'holdCamera');
          c.monster(v(-1.3, -3, -23.1), p, 'stand');
        },
        update: (c, k, t) => {
          const p = c.playerPos;
          const target = v(p.x, -1.8, p.z).lerp(v(-1.3, -1.6, -23.1), 0.3);
          c.shoot(v(-3.1, -1.05, -20.95), target, 58 - k * 10, 0.15, t);
          if (t > 5.4) c.monster(v(-1.3, -3, -23.1), v(-3.1, -3, -20.95), 'still');
          c.fx.tracking = 0.1 + k * 0.4;
        },
      },
    ],
    lines: [
      { at: 1.0, dur: 2.4, text: 'Si estás viendo esto...', whisper: true },
      { at: 4.6, dur: 2.6, text: '...no apagues la cámara.', whisper: true },
      { at: 7.6, dur: 1.4, text: 'Nunca.', whisper: true },
    ],
  },

  // ------------------------------------------------------------------ LA ÚLTIMA
  tape05: {
    id: 'tape05',
    label: 'LA ÚLTIMA',
    title: 'LA ÚLTIMA CINTA',
    date: 'OCT 14 1998',
    clock: hms(3, 59, 58),
    liveClock: 1,
    final: true,
    shots: [
      {
        dur: 8,
        enter: (c) => {
          c.monster(null);
          c.fx.black = 0.94;
        },
        update: (c, _k, t) => {
          c.shoot(c.playerPos, c.playerPos.clone().add(c.playerDir), 55, 0, t);
          c.fx.black = 0.94;
          c.fx.static = 0.05;
        },
      },
      {
        dur: 8,
        enter: (c) => {
          const dir = new THREE.Vector3(c.playerDir.x, 0, c.playerDir.z).normalize();
          const at = c.playerPos.clone().addScaledVector(dir, 1.9);
          at.y = -3;
          c.monster(at, c.playerPos.clone().setY(-3), 'still');
        },
        update: (c, k, t) => {
          const dir = new THREE.Vector3(c.playerDir.x, 0, c.playerDir.z).normalize();
          const face = c.playerPos.clone().addScaledVector(dir, 1.9);
          face.y = -1.15;
          c.shoot(c.playerPos, face, 55 - k * 20, 0.2, t);
          c.fx.tracking = 0.1 + k * 0.7;
          c.fx.glitch = k > 0.7 ? (k - 0.7) * 2.5 : 0;
          const b = c.game.battery;
          if (k > 0.35) b.level = Math.max(0, 6 * (1 - (k - 0.35) / 0.6));
        },
      },
    ],
    lines: [
      { at: 1.2, dur: 2.8, text: 'Si encontraste esta cámara...' },
      { at: 5.0, dur: 3.0, text: '...entonces él ya te encontró.' },
    ],
  },
};

function ACTOR(name: keyof typeof ACTOR_POSES) {
  return ACTOR_POSES[name];
}
