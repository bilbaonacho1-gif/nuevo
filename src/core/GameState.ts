import { EventBus } from './EventBus';
import { GameEvents, GameStateId, NodeId, TapeId } from './types';

export interface Inventory {
  camera: boolean;
  batteries: number;
  tapes: TapeId[];
  watched: TapeId[];
  keys: string[];
}

/** Estados "libres": el jugador controla la cámara y el estado refleja si está encendida. */
const FREE_STATES = new Set([GameStateId.EXPLORATION, GameStateId.CAMERA, GameStateId.NIGHT_VISION]);

/**
 * Estado global de la partida: máquina de estados principal, flags narrativos e inventario.
 * La cámara (encendida / visión nocturna) se guarda aparte porque sigue existiendo en CHASE o EVENT.
 */
export class GameState {
  state: GameStateId = GameStateId.INTRO;
  paused = false;
  cameraOn = false;
  nightVision = false;
  /** Tiempo de juego (no avanza en pausa). */
  time = 0;
  /** Segundos que la cámara lleva encendida de forma continua. */
  cameraOnFor = 0;
  /** Segundos que la cámara lleva apagada de forma continua. */
  cameraOffFor = 0;
  /** Duración total "grabada" (se usa en el epílogo). */
  recordedTime = 0;
  node: NodeId = 'E1';
  walking = false;
  readonly flags = new Set<string>();
  inventory: Inventory = { camera: false, batteries: 0, tapes: [], watched: [], keys: [] };

  constructor(private bus: EventBus<GameEvents>) {}

  set(next: GameStateId): void {
    if (next === this.state) return;
    const from = this.state;
    this.state = next;
    this.bus.emit('state:change', { from, to: next });
  }

  is(...states: GameStateId[]): boolean {
    return states.includes(this.state);
  }

  get isFree(): boolean {
    return FREE_STATES.has(this.state);
  }

  /** Recalcula EXPLORATION / CAMERA / NIGHT_VISION cuando el jugador tiene el control. */
  syncViewState(): void {
    if (!this.isFree) return;
    this.set(this.cameraOn ? (this.nightVision ? GameStateId.NIGHT_VISION : GameStateId.CAMERA) : GameStateId.EXPLORATION);
  }

  setFlag(name: string): void {
    if (this.flags.has(name)) return;
    this.flags.add(name);
    this.bus.emit('flag:set', { name });
  }

  has(name: string): boolean {
    return this.flags.has(name);
  }

  addTape(id: TapeId): void {
    if (!this.inventory.tapes.includes(id)) this.inventory.tapes.push(id);
    this.bus.emit('inventory:change', undefined);
  }

  markWatched(id: TapeId): void {
    if (!this.inventory.watched.includes(id)) this.inventory.watched.push(id);
    this.setFlag(`watched:${id}`);
    this.bus.emit('inventory:change', undefined);
  }

  addKey(id: string): void {
    if (!this.inventory.keys.includes(id)) this.inventory.keys.push(id);
    this.bus.emit('inventory:change', undefined);
  }

  snapshot(): string {
    return JSON.stringify({
      flags: [...this.flags],
      inventory: this.inventory,
      node: this.node,
    });
  }

  restore(json: string): void {
    const data = JSON.parse(json) as { flags: string[]; inventory: Inventory; node: NodeId };
    this.flags.clear();
    data.flags.forEach((f) => this.flags.add(f));
    this.inventory = data.inventory;
    this.node = data.node;
    this.bus.emit('inventory:change', undefined);
  }
}
