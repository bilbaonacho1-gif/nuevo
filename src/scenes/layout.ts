import * as THREE from 'three';
import { NodeId, RoomId } from '../core/types';
import type { MonsterPose } from '../entities/Monster';

/**
 * Plano de la casa (metros). Y = altura, -Z = "norte" (hacia el fondo del pasillo).
 * Planta baja: piso y = 0, techo 2.6. Sótano: piso y = -3.0, techo -0.4.
 */
export const EYE = 1.6;
export const FLOOR_UP = 0;
export const FLOOR_BASEMENT = -3.0;
export const CEIL_UP = 2.6;
export const CEIL_BASEMENT = -0.4;

export interface NavNode {
  id: NodeId;
  room: RoomId;
  position: THREE.Vector3;
  /** Hacia dónde mira por defecto al llegar (yaw, radianes). */
  yaw: number;
  floorY: number;
  footstep: 'wood' | 'concrete';
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const NODES: Record<NodeId, NavNode> = {
  E1: { id: 'E1', room: 'entrance', position: v(0, EYE, 0.25), yaw: 0, floorY: 0, footstep: 'wood' },
  H1: { id: 'H1', room: 'hallway', position: v(0, EYE, -4.6), yaw: 0, floorY: 0, footstep: 'wood' },
  H2: { id: 'H2', room: 'hallway', position: v(0, EYE, -8.6), yaw: 0, floorY: 0, footstep: 'wood' },
  H3: { id: 'H3', room: 'hallway', position: v(0, EYE, -13.2), yaw: 0, floorY: 0, footstep: 'wood' },
  L1: { id: 'L1', room: 'living', position: v(-2.9, EYE, -6.0), yaw: Math.PI / 2, floorY: 0, footstep: 'wood' },
  K1: { id: 'K1', room: 'kitchen', position: v(2.8, EYE, -8.0), yaw: -Math.PI / 2, floorY: 0, footstep: 'wood' },
  B1: { id: 'B1', room: 'bedroom', position: v(-2.8, EYE, -12.9), yaw: Math.PI / 2, floorY: 0, footstep: 'wood' },
  S1: { id: 'S1', room: 'basement', position: v(0, FLOOR_BASEMENT + EYE, -21.4), yaw: 0, floorY: FLOOR_BASEMENT, footstep: 'concrete' },
  S2: { id: 'S2', room: 'basement', position: v(1.2, FLOOR_BASEMENT + EYE, -24.6), yaw: 0.3, floorY: FLOOR_BASEMENT, footstep: 'concrete' },
  F1: { id: 'F1', room: 'final', position: v(-2.0, FLOOR_BASEMENT + EYE, -28.2), yaw: 0, floorY: FLOOR_BASEMENT, footstep: 'concrete' },
};

/** Trayectos entre nodos (waypoints intermedios para pasar por las puertas). */
export const PATHS: Partial<Record<`${NodeId}-${NodeId}`, THREE.Vector3[]>> = {
  'H1-L1': [v(0, EYE, -5.5), v(-1.3, EYE, -5.6)],
  'H2-K1': [v(0, EYE, -8.0), v(1.3, EYE, -8.0)],
  'H3-B1': [v(0, EYE, -12.5), v(-1.3, EYE, -12.6)],
  'H3-S1': [v(0, EYE, -15.5), v(0, EYE, -16.4), v(0, 0.6, -17.6), v(0, -0.6, -19.0), v(0, FLOOR_BASEMENT + EYE, -20.5)],
  'S2-F1': [v(-1.4, FLOOR_BASEMENT + EYE, -25.9), v(-2.0, FLOOR_BASEMENT + EYE, -26.6), v(-2.0, FLOOR_BASEMENT + EYE, -27.4)],
};

export function pathBetween(from: NodeId, to: NodeId): THREE.Vector3[] {
  const direct = PATHS[`${from}-${to}`];
  if (direct) return [...direct, NODES[to].position];
  const reverse = PATHS[`${to}-${from}`];
  if (reverse) return [...[...reverse].reverse(), NODES[to].position];
  return [NODES[to].position];
}

export interface AnchorDef {
  x: number;
  z: number;
  pose: MonsterPose;
}

/**
 * Rutas de acercamiento de la entidad por nodo: de lejos a cerca.
 * Sólo cambia de ancla cuando nadie la está mirando a través de la cámara.
 */
export const APPROACH: Partial<Record<NodeId, AnchorDef[][]>> = {
  E1: [
    [
      { x: 0, z: -15.3, pose: 'hang' },
      { x: 0, z: -11.4, pose: 'stand' },
      { x: 0.05, z: -7.4, pose: 'stand' },
      { x: 0.05, z: -4.0, pose: 'lean' },
      { x: 0, z: -1.7, pose: 'reach' },
    ],
  ],
  H1: [
    [
      { x: 0, z: -15.3, pose: 'hang' },
      { x: 0, z: -12.0, pose: 'stand' },
      { x: 0.05, z: -9.2, pose: 'lean' },
      { x: 0.05, z: -6.6, pose: 'reach' },
    ],
    [
      { x: 0, z: 0.9, pose: 'stand' },
      { x: 0, z: -1.6, pose: 'lean' },
      { x: 0, z: -2.9, pose: 'reach' },
    ],
  ],
  H2: [
    [
      { x: 0, z: -15.3, pose: 'hang' },
      { x: 0, z: -12.8, pose: 'stand' },
      { x: 0.05, z: -10.7, pose: 'reach' },
    ],
    [
      { x: 0, z: -0.2, pose: 'stand' },
      { x: 0, z: -3.6, pose: 'stand' },
      { x: 0.05, z: -6.5, pose: 'lean' },
    ],
  ],
  H3: [
    [
      { x: 0, z: -3.4, pose: 'stand' },
      { x: 0, z: -6.8, pose: 'stand' },
      { x: 0.05, z: -9.6, pose: 'lean' },
      { x: 0, z: -11.3, pose: 'reach' },
    ],
    [{ x: 0, z: -15.45, pose: 'hang' }],
  ],
  L1: [
    [
      { x: -6.35, z: -8.45, pose: 'stand' },
      { x: -5.3, z: -7.5, pose: 'lean' },
      { x: -4.1, z: -6.8, pose: 'reach' },
    ],
    [
      { x: -6.4, z: -3.5, pose: 'stand' },
      { x: -5.0, z: -4.2, pose: 'lean' },
      { x: -4.0, z: -5.1, pose: 'reach' },
    ],
  ],
  K1: [
    [
      { x: 6.0, z: -5.5, pose: 'stand' },
      { x: 5.3, z: -6.4, pose: 'lean' },
      { x: 4.0, z: -7.0, pose: 'reach' },
    ],
    [
      { x: 5.25, z: -10.45, pose: 'peek' },
      { x: 5.2, z: -9.7, pose: 'stand' },
      { x: 3.9, z: -9.2, pose: 'reach' },
    ],
  ],
  B1: [
    [
      { x: -6.05, z: -14.3, pose: 'crouch' },
      { x: -5.0, z: -13.3, pose: 'lean' },
      { x: -3.9, z: -13.2, pose: 'reach' },
    ],
    [
      { x: -4.6, z: -10.6, pose: 'peek' },
      { x: -4.3, z: -11.5, pose: 'stand' },
      { x: -3.6, z: -12.2, pose: 'reach' },
    ],
  ],
  S1: [
    [
      { x: -2.9, z: -26.4, pose: 'stand' },
      { x: -2.0, z: -24.6, pose: 'lean' },
      { x: -0.9, z: -22.9, pose: 'reach' },
    ],
    [
      { x: 2.9, z: -26.4, pose: 'hang' },
      { x: 2.2, z: -24.2, pose: 'stand' },
      { x: 0.9, z: -22.8, pose: 'reach' },
    ],
  ],
  S2: [
    [
      { x: -2.9, z: -21.0, pose: 'stand' },
      { x: -1.8, z: -22.4, pose: 'lean' },
      { x: -0.2, z: -23.6, pose: 'reach' },
    ],
    [
      { x: 3.0, z: -26.6, pose: 'crouch' },
      { x: 2.4, z: -25.8, pose: 'reach' },
    ],
  ],
};

/** Límites caminables del sótano para la persecución (la entidad avanza libre dentro). */
export const BASEMENT_BOUNDS = { x0: -3.2, x1: 3.2, z0: -26.7, z1: -20.8 };
