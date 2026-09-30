/** Nodos de navegación de la casa (posiciones donde el jugador puede estar parado). */
export type NodeId = 'E1' | 'H1' | 'H2' | 'H3' | 'L1' | 'K1' | 'B1' | 'S1' | 'S2' | 'F1';

export type RoomId = 'entrance' | 'hallway' | 'living' | 'kitchen' | 'bedroom' | 'basement' | 'final';

export type TapeId = 'tape01' | 'tape02' | 'tape03' | 'tape04' | 'tape05';

export enum GameStateId {
  INTRO = 'INTRO',
  EXPLORATION = 'EXPLORATION',
  CAMERA = 'CAMERA',
  NIGHT_VISION = 'NIGHT_VISION',
  VHS = 'VHS',
  EVENT = 'EVENT',
  CHASE = 'CHASE',
  ENDING = 'ENDING',
  GAME_OVER = 'GAME_OVER',
}

export enum MonsterStateId {
  IDLE = 'IDLE',
  OBSERVED = 'OBSERVED',
  HIDDEN = 'HIDDEN',
  MOVING = 'MOVING',
  NEAR = 'NEAR',
  ATTACK = 'ATTACK',
  DISAPPEAR = 'DISAPPEAR',
}

export type CameraPowerReason = 'player' | 'battery' | 'script';

export interface GameEvents {
  'state:change': { from: GameStateId; to: GameStateId };
  'camera:power': { on: boolean; reason: CameraPowerReason };
  'nv:toggle': { on: boolean };
  'battery:threshold': { threshold: number };
  'battery:depleted': undefined;
  'inventory:change': undefined;
  'tape:start': { id: TapeId };
  'tape:end': { id: TapeId; completed: boolean };
  'node:leave': { id: NodeId; to: NodeId };
  'node:enter': { id: NodeId; from: NodeId | null };
  'flag:set': { name: string };
  interact: { id: string };
  'monster:observed': { first: boolean };
  'monster:state': { state: MonsterStateId };
  'monster:touch': undefined;
  'monster:attack': undefined;
  pause: { paused: boolean };
}
