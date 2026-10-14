import * as THREE from 'three';
import type { MonsterPose } from '../entities/Monster';

export interface TapeLine {
  /** Subtítulo en pantalla. Entre corchetes = sonido, no se lee en voz alta. */
  text: string;
  /** Lo que lee la voz (si difiere del subtítulo). */
  say?: string;
}

/** Lo que una cinta puede controlar mientras se reproduce. */
export interface TapeShotContext {
  /** Coloca la cámara de la grabación. */
  shoot(from: THREE.Vector3, to: THREE.Vector3, fov?: number, shake?: number): void;
  /** Muestra u oculta a la entidad dentro de la grabación. */
  entity(pos: THREE.Vector3 | null, lookAt?: THREE.Vector3, pose?: MonsterPose): void;
  /** Muestra al jugador grabado (dónde está parado ahora mismo). */
  avatar(show: boolean): void;
  /** Posición actual del jugador (al empezar la cinta). */
  player: THREE.Vector3;
  glitch(v: number): void;
}

export interface TapeData {
  id: number;
  title: string;
  label: string;
  roomName: string;
  /** Fecha y hora de la grabación (reloj trabado de la cámara). */
  date: string;
  clock: number;
  nightVision: boolean;
  lines: TapeLine[];
  /** Plano de la grabación: t = segundos, k = 0..1 del total. */
  shot(c: TapeShotContext, t: number, k: number): void;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hms = (h: number, m: number, s: number) => h * 3600 + m * 60 + s;

/**
 * Las cintas del inspector Salgado. Cada una se reproduce en la propia cámara,
 * renderizando la casa real desde donde fue grabada.
 */
export const TAPES_DATA: TapeData[] = [
  {
    id: 1,
    title: 'CINTA 01 — EL PRIMER CONTACTO',
    label: 'TAPE 01',
    roomName: 'Sala de estar (mesa ratona)',
    date: 'OCT. 14 1998',
    clock: hms(1, 22, 4),
    nightVision: false,
    lines: [
      { text: '[Estática]' },
      { text: 'Inspector Salgado. 14 de octubre de 1998, 01:22 AM.', say: 'Inspector Salgado. Catorce de octubre de mil novecientos noventa y ocho. Una y veintidós de la mañana.' },
      { text: 'La policía cerró el caso Carvajal como un suicidio colectivo.' },
      { text: 'Pero las marcas del techo no son humanas.' },
      { text: 'Anoche descubrí algo con esta cámara.' },
      { text: 'A simple vista, el pasillo está vacío. Pero a través del visor... está ahí.' },
      { text: 'Mientras la mantengas en el visor, no se mueve.' },
    ],
    shot(c, t, k) {
      c.shoot(v(0, 1.55, 2.4).lerp(v(0, 1.55, 0.6), k), v(0.05, 1.3, -17), 56 - k * 16, 1);
      c.entity(k > 0.62 ? v(0, 0, -16.8) : null, c.player.clone().setY(0), 'hang');
      c.glitch(k > 0.6 && k < 0.63 ? 0.8 : 0);
      void t;
    },
  },
  {
    id: 2,
    title: 'CINTA 02 — EL ACECHO EN LA PENUMBRA',
    label: 'TAPE 02',
    roomName: 'Estudio de Salgado (escritorio)',
    date: 'OCT. 14 1998',
    clock: hms(2, 47, 31),
    nightVision: true,
    lines: [
      { text: '[Respiración agitada. Pasos rápidos.]' },
      { text: '02:47 AM. Se mueve cuando no la mirás.', say: 'Dos y cuarenta y siete. Se mueve cuando no la mirás.' },
      { text: 'Repito: se mueve cuando apartás la vista o apagás la cámara.' },
      { text: 'Apagué la cámara un segundo para ahorrar batería...' },
      { text: '...y escuché la madera crujir.' },
      { text: 'Cuando la volví a encender, estaba cuatro metros más cerca.' },
      { text: 'Juntá todas las baterías que encuentres.' },
    ],
    shot(c, _t, k) {
      // desde el escritorio hacia la puerta del estudio
      const door = v(-1.6, 1.3, -9.5);
      if (k < 0.45) c.shoot(v(-6.8, 1.5, -11.6), door, 54, 1);
      else if (k < 0.58) c.shoot(v(-6.8, 1.5, -11.6), v(-8.5, 1.2, -7), 54, 2.2);
      else c.shoot(v(-6.8, 1.5, -11.6), door.clone().lerp(v(-4.4, 1.6, -10.6), 0.8), 54, 1.4);
      const pos = k < 0.5 ? v(-2.3, 0, -9.5) : v(-4.4, 0, -10.6);
      c.entity(k > 0.18 ? pos : null, v(-6.8, 0, -11.6), k < 0.5 ? 'stand' : 'reach');
      c.glitch(k > 0.92 ? (k - 0.92) * 10 : 0);
    },
  },
  {
    id: 3,
    title: 'CINTA 03 — LA ÚLTIMA CINTA',
    label: 'TAPE 03',
    roomName: 'Santuario del fondo (altar)',
    date: 'OCT. 14 1998',
    clock: hms(4, 15, 2),
    nightVision: true,
    lines: [
      { text: '[Interferencia. Metal que chirría.]' },
      { text: '04:15 AM. Está detrás de mí. Siento su aliento.', say: 'Cuatro y quince. Está detrás de mí. Siento su aliento.' },
      { text: 'La puerta de salida está sellada por su presencia.' },
      { text: 'Sólo con las tres cintas el sello se debilita.' },
      { text: 'Si encontraste esta cámara... no corras.' },
      { text: 'Nunca le des la espalda con la cámara apagada.' },
      { text: 'Y no dejes que la batería llegue a cero.' },
      { text: '[La grabación sigue. Alguien entra al santuario.]' },
    ],
    shot(c, _t, k) {
      // cámara sobre el trípode del santuario
      c.shoot(v(3.3, 1.5, -19.1), v(-0.4, 1.0, -23.4), 58 - k * 8, 0.15);
      c.entity(k < 0.78 ? v(-1.4, 0, -24.2) : v(c.player.x - 0.9, 0, c.player.z + 1.1), c.player.clone().setY(0), k < 0.78 ? 'stand' : 'reach');
      // el final de la cinta te muestra a vos, parado junto al altar
      c.avatar(k > 0.82);
      c.glitch(k > 0.78 && k < 0.82 ? 0.9 : 0);
    },
  },
];
