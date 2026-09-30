import * as THREE from 'three';
import type { Game } from '../Game';
import { childDrawing, familyPhoto } from '../assets/images';
import { createTVStaticMaterial } from '../components/TVStaticMaterial';
import { chance, pick, rand } from '../core/math';
import { GameStateId, NodeId, TapeId } from '../core/types';
import { Door } from '../entities/Door';
import { APPROACH, NODES } from '../scenes/layout';
import { CAPTIONS, DOCS, OBJECTIVES, OPENING } from './documents';

interface Checkpoint {
  state: string;
  battery: number;
}

const WALK_LABELS: Partial<Record<`${NodeId}>${NodeId}`, string>> = {
  'E1>H1': '▲ PASILLO',
  'H1>E1': '▼ ENTRADA',
  'H1>H2': '▲ AVANZAR',
  'H2>H1': '▼ VOLVER',
  'H2>H3': '▲ AVANZAR',
  'H3>H2': '▼ VOLVER',
  'S1>S2': '▲ AVANZAR',
  'S2>S1': '▼ ESCALERA',
};

/**
 * Guion de la experiencia: qué hace cada objeto, cuándo ocurre cada evento
 * y cómo escala la tensión. Todo lo narrativo vive acá.
 */
export class StorySystem {
  objective = OBJECTIVES.start;
  private firsts = new Set<string>();
  private checkpoint: Checkpoint | null = null;
  private chairSeenFor = 0;
  private chairHiddenFor = 0;
  private heartbeatTimer = 0;
  private liveTV: THREE.ShaderMaterial | null = null;
  private readonly touch: boolean;

  constructor(private game: Game) {
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.registerInteractables();
    this.registerEvents();
    this.registerAmbient();
    game.bus.on('monster:touch', () => this.onMonsterTouch());
    game.bus.on('monster:attack', () => void this.onAttack());
    game.bus.on('battery:threshold', ({ threshold }) => this.onBatteryThreshold(threshold));
    game.bus.on('battery:depleted', () => void this.onBatteryDepleted());
    game.bus.on('node:enter', ({ id }) => this.onEnterNode(id));
    game.bus.on('monster:observed', ({ first }) => {
      if (first) {
        game.audio.play('swell', { duration: 6, volume: 0.6 });
        game.events.setTension(0.3);
      }
    });
  }

  // ================================================================== helpers
  private get g(): Game {
    return this.game;
  }

  private camDir(): THREE.Vector3 {
    return this.g.cam.camera.getWorldDirection(new THREE.Vector3());
  }

  /** ¿El jugador está mirando hacia ese punto (sin importar si la cámara está encendida)? */
  private looking(p: THREE.Vector3, maxDeg = 35): boolean {
    const cam = this.g.cam.camera;
    const d = p.clone().sub(cam.position).normalize();
    return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(d.dot(this.camDir()), -1, 1))) < maxDeg;
  }

  /** Punto detrás del jugador (para "¿está detrás mío?"). */
  private behind(dist: number, side = 0): THREE.Vector3 {
    const d = this.camDir().setY(0).normalize();
    const right = new THREE.Vector3(-d.z, 0, d.x);
    return this.g.cam.camera.position.clone().addScaledVector(d, -dist).addScaledVector(right, side);
  }

  onFirst(id: string): void {
    if (this.firsts.has(id)) return;
    this.firsts.add(id);
    const g = this.g;
    switch (id) {
      case 'nvUsed':
        g.hud.message('VISIÓN NOCTURNA: ve en la oscuridad, pero gasta el doble de batería.', 4.5);
        break;
    }
  }

  private setObjective(text: string): void {
    this.objective = text;
  }

  private door(id: string): Door {
    return this.g.house.doors[id];
  }

  private hide(id: string): void {
    const o = this.g.house.hotspots[id];
    if (o) o.visible = false;
    this.g.interaction.unregister(id);
  }

  // ================================================================== interacción
  private registerInteractables(): void {
    const g = this.g;
    const hs = g.house.hotspots;
    const reg = g.interaction.register.bind(g.interaction);

    // --- caminar por el pasillo y el sótano
    const walks: [string, NodeId, NodeId[]][] = [
      ['walk:E1', 'E1', ['H1']],
      ['walk:H1', 'H1', ['E1', 'H2']],
      ['walk:H2', 'H2', ['H1', 'H3']],
      ['walk:H3', 'H3', ['H2']],
      ['walk:S1', 'S1', ['S2']],
      ['walk:S2', 'S2', ['S1']],
    ];
    for (const [id, target, from] of walks) {
      reg({
        id,
        object: hs[id],
        nodes: from,
        low: true,
        label: () => WALK_LABELS[`${g.state.node}>${target}`] ?? '▲ AVANZAR',
        onInteract: () => g.nav.moveTo(target),
      });
    }
    reg({
      id: 'walk:stairs',
      object: hs['walk:stairs'],
      nodes: ['S1'],
      low: true,
      label: () => '▲ SUBIR',
      onInteract: () => {
        if (g.state.has('hunt')) {
          g.audio.play('doorLocked', { pos: new THREE.Vector3(0, 1, -16) });
          g.hud.message('La puerta de arriba se cerró.', 3);
          return;
        }
        g.nav.moveTo('H3', undefined, 1.1);
      },
    });

    // --- puertas
    const doorLinks: [string, NodeId, NodeId, string, string][] = [
      ['living', 'H1', 'L1', 'SALA', 'PASILLO'],
      ['kitchen', 'H2', 'K1', 'COCINA', 'PASILLO'],
      ['bedroom', 'H3', 'B1', 'DORMITORIO', 'PASILLO'],
      ['basement', 'H3', 'S1', 'SÓTANO', 'PASILLO'],
      ['final', 'S2', 'F1', '???', 'SÓTANO'],
    ];
    for (const [id, a, b, nameB, nameA] of doorLinks) {
      const d = this.door(id);
      reg({
        id: `door:${id}`,
        object: d.hit,
        nodes: [a, b],
        range: 4.6,
        label: () => {
          const toB = g.state.node === a;
          if (id === 'final' && g.state.node === 'F1') return null;
          if (d.locked) return id === 'basement' && g.state.inventory.keys.includes('sótano') ? 'ABRIR CON LA LLAVE' : 'PUERTA';
          if (!d.open) return `ABRIR — ${toB ? nameB : nameA}`;
          return `→ ${toB ? nameB : nameA}`;
        },
        onInteract: () => this.useDoor(id, a, b),
      });
    }
    reg({
      id: 'door:front',
      object: this.door('front').hit,
      nodes: ['E1'],
      range: 3,
      label: () => 'PUERTA DE ENTRADA',
      onInteract: () => {
        if (!g.state.has('frontClosed')) {
          g.hud.message('Todavía no. Lucía está acá adentro.', 3);
        } else {
          g.audio.play('doorLocked', { pos: this.door('front').center });
          g.hud.message('La puerta no abre. Nadie la cerró con llave.', 3.2);
        }
      },
    });

    // --- la cámara
    reg({
      id: 'camera',
      object: hs.camera,
      nodes: ['E1'],
      label: () => 'TOMAR LA CÁMARA',
      onInteract: () => this.pickCamera(),
    });

    // --- cintas
    const tapeNodes: [TapeId, NodeId[]][] = [
      ['tape01', ['L1']],
      ['tape02', ['K1']],
      ['tape03', ['B1']],
      ['tape04', ['S2']],
      ['tape05', ['F1']],
    ];
    for (const [id, nodes] of tapeNodes) {
      reg({
        id,
        object: hs[id],
        nodes,
        range: 4,
        label: () => (id === 'tape05' ? 'LA ÚLTIMA CINTA' : 'TOMAR CINTA VHS'),
        onInteract: () => this.pickTape(id),
      });
    }

    // --- baterías y llave
    for (const [id, nodes] of [
      ['battery1', ['K1']],
      ['battery2', ['S2', 'S1']],
    ] as [string, NodeId[]][]) {
      reg({
        id,
        object: hs[id],
        nodes,
        range: 4.2,
        label: () => 'BATTERY PACK',
        onInteract: () => {
          this.hide(id);
          g.state.inventory.batteries++;
          g.bus.emit('inventory:change', undefined);
          g.audio.play('pickup');
          g.hud.toast('BATTERY PACK +20%');
          g.hud.message(this.touch ? 'Tocá BAT + para cambiar la batería cuando la necesites.' : '[B] para cambiar la batería cuando la necesites.', 4);
        },
      });
    }
    reg({
      id: 'key',
      object: hs.key,
      nodes: ['B1'],
      range: 3.2,
      label: () => 'LLAVE',
      onInteract: () => this.pickKey(),
    });

    // --- documentos y objetos
    const docReg = (id: string, nodes: NodeId[], label: string, fn: () => void, range = 3.6) =>
      reg({ id, object: hs[id], nodes, range, label: () => label, onInteract: fn });

    docReg('newspaper', ['K1'], 'RECORTE DE DIARIO', () => this.read({ text: DOCS.newspaper, print: true }), 4.4);
    docReg('noteList', ['K1'], 'NOTA', () => this.read({ text: DOCS.noteList }), 4.4);
    docReg('photoHall', ['H1'], 'FOTOGRAFÍA', () => {
      const figure = g.state.cameraOn && g.state.has('firstSighting');
      if (figure) g.state.setFlag('sawPhotoFigure');
      this.read({ image: familyPhoto(figure ? 'figure' : 'normal').canvas, caption: figure ? CAPTIONS.photoHallFigure : CAPTIONS.photoHall });
    });
    docReg('photoLiving', ['L1'], 'RETRATO', () => this.read({ image: familyPhoto('normal').canvas, caption: CAPTIONS.photoLiving }), 4.6);
    docReg('drawing', ['B1'], 'DIBUJO', () => this.read({ image: childDrawing().canvas, caption: CAPTIONS.drawing }), 4);
    docReg('shelfTapes', ['S1', 'S2'], 'ESTANTES', () => this.read({ text: DOCS.shelfTapes }), 5);
    docReg('photoWall', ['F1'], 'FOTOS', () => this.read({ text: DOCS.photoWall }), 4);
    docReg('backpack', ['S1', 'S2'], 'MOCHILA', () => {
      g.audio.play('pickup');
      g.hud.message(CAPTIONS.backpack, 5.5);
    }, 4.5);
    docReg('switchHall', ['E1', 'H1'], 'INTERRUPTOR', () => {
      g.audio.play('switchClick', { pos: hs.switchHall.getWorldPosition(new THREE.Vector3()) });
      const lamp = g.house.fixture('hallLamp');
      if (lamp && g.state.has('firstSighting')) {
        g.hud.message('Click. Click. Nada.', 2.2);
        return;
      }
      if (lamp) lamp.on = !lamp.on;
    }, 5.5);
  }

  private read(doc: Parameters<Game['docs']['show']>[0]): void {
    const g = this.g;
    g.audio.play('paper');
    g.input.exitLock();
    g.docs.show(doc, () => g.input.requestLock());
  }

  private useDoor(id: string, a: NodeId, b: NodeId): void {
    const g = this.g;
    const d = this.door(id);
    const pos = d.center;
    if (d.locked) {
      if (id === 'basement' && g.state.inventory.keys.includes('sótano')) {
        d.locked = false;
        g.audio.play('switchClick', { pos });
        g.audio.play('doorOpen', { pos, delay: 0.3 });
        d.setOpen(true, false, 1.2);
        return;
      }
      g.audio.play('doorLocked', { pos });
      if (id === 'basement') g.hud.message('Cerrada con llave.', 2.5);
      else if (id === 'bedroom') g.hud.message('Está trabada. Como si alguien la sostuviera del otro lado.', 3.5);
      else if (id === 'final') g.hud.message('No abre. Está clavada desde adentro.', 3);
      return;
    }
    if (!d.open) {
      d.setOpen(true, false, 1.6);
      g.audio.play('doorOpen', { pos });
      return;
    }
    const target = g.state.node === a ? b : a;
    g.nav.moveTo(target, undefined, id === 'basement' ? 1.1 : 1.35);
  }

  private pickCamera(): void {
    const g = this.g;
    this.hide('camera');
    g.state.inventory.camera = true;
    g.state.setFlag('hasCamera');
    g.bus.emit('inventory:change', undefined);
    g.audio.play('pickup');
    g.hud.toast('CÁMARA');
    g.hud.message(DOCS.cameraNote, 4.5);
    this.setObjective(OBJECTIVES.camera);
    g.scheduler.after(4.8, () => {
      if (!g.state.cameraOn) {
        g.hud.message(this.touch ? 'Tocá REC para encenderla.' : '[C] para encenderla.', 5);
        g.hud.hintButton('rec', true);
      }
    });
  }

  private pickTape(id: TapeId): void {
    const g = this.g;
    if (!g.state.inventory.tapes.includes(id)) {
      this.hide(id);
      g.state.addTape(id);
      g.audio.play('pickup');
    }
    const label = id === 'tape05' ? 'LA ÚLTIMA CINTA' : `TAPE 0${id.slice(-1)}`;
    g.hud.toast(label);
    if (id === 'tape05') {
      g.hud.prompt('La etiqueta dice LA ÚLTIMA. Tiene tu letra.', [{ label: '▶ REPRODUCIR', fn: () => this.playTape(id) }]);
      return;
    }
    g.hud.prompt(`${label}`, [
      { label: '▶ VER AHORA', fn: () => this.playTape(id) },
      { label: 'GUARDAR', fn: () => g.hud.message('Las cintas quedan en el menú (II / ESC).', 3) },
    ]);
  }

  playTape(id: TapeId): void {
    const g = this.g;
    if (!g.state.inventory.camera) return;
    if (!g.canPlayTapes && id !== 'tape05') return;
    g.hud.hintButton('rec', false);
    if (!g.state.cameraOn) g.camcorder.powerOn('script');
    if (g.state.nightVision) g.nightVision.set(false);
    g.vhs.play(id, (completed) => this.onTapeEnd(id, completed));
  }

  useBattery(): void {
    const g = this.g;
    const inv = g.state.inventory;
    if (inv.batteries <= 0 || g.battery.level >= 99) return;
    inv.batteries--;
    g.battery.add(20);
    g.bus.emit('inventory:change', undefined);
    g.audio.play('batteryInsert', { bus: 'ui' });
    g.hud.toast(`BATTERY ${g.battery.display}%`);
    if (g.state.cameraOn) g.glitch.burst(0.4, 0.3, false);
  }

  private pickKey(): void {
    const g = this.g;
    this.hide('key');
    g.state.addKey('sótano');
    g.audio.play('pickup');
    g.hud.toast('LLAVE — SÓTANO');
    g.state.setFlag('hasKey');
    this.setObjective(OBJECTIVES.basement);
    g.events.setTension(0.6);
    g.monster.enableStalk(['E1', 'H1', 'H2', 'H3', 'L1', 'K1', 'B1'], [25, 40], [3.5, 7]);
    // EVENTO 5: toc... toc... toc... desde atrás.
    g.scheduler.after(2.4, () => this.knocks(this.behind(2.2), 3));
  }

  private knocks(pos: THREE.Vector3, count: number, gap = 1.05): void {
    for (let i = 0; i < count; i++) this.g.audio.play('knock', { pos, delay: i * gap * rand(0.9, 1.15), volume: 1.3 });
  }

  // ================================================================== eventos narrativos
  private registerEvents(): void {
    const g = this.g;
    const ev = g.events;
    const front = this.door('front');

    // La puerta de entrada se cierra sola cuando no la estás mirando.
    ev.add({
      id: 'frontCloses',
      when: () => g.state.time > 9 && g.state.isFree && !this.looking(front.center, 60),
      run: () => {
        front.setOpen(false, false, 0.9);
        g.audio.play('doorOpen', { pos: front.center, duration: 1.6, volume: 0.7 });
        g.audio.play('doorClose', { pos: front.center, delay: 1.5, volume: 1.2 });
        g.audio.setWind(0.12);
        g.state.setFlag('frontClosed');
      },
    });

    ev.add({
      id: 'openingLine',
      when: () => g.state.time > 1.2 && g.state.isFree,
      run: () => {
        g.hud.message(OPENING, 5);
        g.scheduler.after(6, () => g.hud.message(this.touch ? 'Tocá los objetos para interactuar.' : 'Click en los objetos para interactuar.', 4));
      },
    });

    // EVENTO 4 + 7: primera aparición. Sin susto: simplemente está ahí.
    ev.add({
      id: 'firstSighting',
      when: () =>
        g.state.has('hasCamera') &&
        g.state.cameraOn &&
        g.state.cameraOnFor > 5 &&
        g.state.isFree &&
        !g.state.walking &&
        ['E1', 'H1', 'H2', 'H3'].includes(g.state.node),
      run: () => {
        const node = g.state.node;
        const path = APPROACH[node]![0];
        g.glitch.burst(0.25, 0.15, false);
        g.monster.startScripted(path, 0, () => this.afterFirstSighting());
      },
    });

    // Si nunca prende la cámara, la casa insiste.
    ev.add({
      id: 'cameraNag',
      when: () => g.state.has('hasCamera') && !g.state.cameraOn && g.state.cameraOffFor > 25 && !g.events.hasFired('firstSighting'),
      run: () => {
        g.audio.play('whisper', { pos: this.behind(1.2, 0.5), duration: 1.6, volume: 0.7 });
        g.hud.hintButton('rec', true);
      },
    });

    // EVENTO 1: una puerta que estaba abierta ahora está cerrada.
    ev.add({
      id: 'kitchenDoorCloses',
      when: () => g.state.has('watched:tape01') && g.state.node === 'L1' && g.state.isFree,
      delay: 2,
      run: () => {
        const d = this.door('kitchen');
        d.setOpen(false, false, 0.7);
        g.audio.play('doorOpen', { pos: d.center, duration: 1.8, volume: 0.45 });
        g.audio.play('doorClose', { pos: d.center, delay: 1.8, volume: 0.6 });
      },
    });

    // EVENTO 2: la silla de la cocina cambia de posición cuando no la mirás.
    ev.add({
      id: 'chairMoves',
      when: () => {
        if (g.state.node !== 'K1' || !g.state.isFree) return false;
        const chair = g.house.refs.kitchenChair;
        const p = chair.getWorldPosition(new THREE.Vector3()).setY(0.6);
        if (this.looking(p, 28)) {
          this.chairSeenFor += 0.2;
          this.chairHiddenFor = 0;
        } else if (this.chairSeenFor > 1) this.chairHiddenFor += 0.2;
        return this.chairSeenFor > 1 && this.chairHiddenFor > 2.2;
      },
      run: () => {
        const chair = g.house.refs.kitchenChair;
        const player = g.cam.base;
        chair.position.set(3.55, 0, -8.3);
        chair.rotation.y = Math.atan2(player.x - 3.55, player.z + 8.3);
        g.state.setFlag('chairMoved');
      },
    });

    // EVENTO 3: la fotografía cambia (sólo a través de la cámara): se resuelve al mirarla.
    ev.add({
      id: 'photoHint',
      when: () => g.state.has('watched:tape02') && g.state.node === 'H1' && g.state.cameraOn && this.looking(g.house.hotspots.photoHall.getWorldPosition(new THREE.Vector3()), 18),
      delay: 1.2,
      run: () => {
        g.glitch.burst(0.35, 0.3);
        g.hud.message('La foto del pasillo... ¿eso estaba ahí antes?', 3.5);
      },
    });

    // La puerta del dormitorio se abre sola después de ver la segunda cinta.
    ev.add({
      id: 'bedroomOpens',
      when: () => g.state.has('watched:tape02') && g.state.isFree,
      delay: 4,
      run: () => {
        const d = this.door('bedroom');
        d.locked = false;
        d.setAjar(0.55, 0.5);
        g.audio.play('doorOpen', { pos: d.center, duration: 2.4, volume: 0.9 });
      },
    });

    // La tele de la sala se prende sola.
    ev.add({
      id: 'tvTurnsOn',
      when: () => g.state.has('watched:tape02') && g.state.node === 'L1' && g.state.isFree,
      delay: 3,
      run: () => {
        const screen = g.house.refs.livingTVScreen as THREE.Mesh;
        this.liveTV = createTVStaticMaterial(1.4);
        screen.material = this.liveTV;
        const pos = screen.getWorldPosition(new THREE.Vector3());
        g.audio.play('tvOn', { pos });
        g.audio.loop('tvStatic', { pos, volume: 0.8 });
      },
    });

    // Entrar al sótano.
    ev.add({
      id: 'basementArrive',
      when: () => g.state.node === 'S1',
      run: () => {
        g.events.setTension(0.75);
        g.monster.enableStalk(['S1', 'S2'], [20, 32], [3.5, 6]);
        g.monster.setCooldown(14);
        if (!g.state.nightVision) g.hud.message(this.touch ? 'Está muy oscuro. NV: visión nocturna.' : 'Está muy oscuro. [N]: visión nocturna.', 4);
      },
    });
  }

  private afterFirstSighting(): void {
    const g = this.g;
    g.state.setFlag('firstSighting');
    this.setObjective(OBJECTIVES.tapes);
    g.events.setTension(0.3);
    // EVENTO 6: una luz se apaga.
    const lamp = g.house.fixture('hallLamp');
    if (lamp) {
      g.audio.play('bulbPop', { pos: lamp.position });
      lamp.flicker = 'dying';
      lamp.intensity *= 0.6;
    }
    g.house.stopClock();
    g.clockLoop?.stop(1.5);
    // EVENTO 5: golpes lejanos detrás de la puerta del sótano.
    g.scheduler.after(7, () => this.knocks(new THREE.Vector3(0, 1.3, -16.3), 3, 1.2));
  }

  // ================================================================== eventos ambientales
  private registerAmbient(): void {
    const g = this.g;
    const ev = g.events;
    const t = () => g.events.tension;
    const far = () => {
      const p = g.cam.base.clone();
      const a = rand(0, Math.PI * 2);
      return p.add(new THREE.Vector3(Math.cos(a) * rand(5, 9), -0.8, Math.sin(a) * rand(5, 9)));
    };
    ev.addAmbient({ id: 'creak', weight: 3, cooldown: 20, run: () => g.audio.play('creak', { pos: far(), volume: 1.1, duration: rand(0.8, 1.6) }) });
    ev.addAmbient({ id: 'thud', weight: 1.2, cooldown: 90, when: () => t() > 0.25, run: () => g.audio.play('thud', { pos: far(), volume: 0.9 }) });
    ev.addAmbient({
      id: 'stepsBehind',
      weight: 1.6,
      cooldown: 80,
      when: () => t() > 0.3 && !g.monster.present,
      run: () => {
        const floor = NODES[g.state.node].footstep === 'concrete' ? 'footConcrete' : 'footWood';
        for (let i = 0; i < 4; i++) g.audio.play(floor, { pos: this.behind(4.5 - i * 0.7).setY(g.cam.base.y - 1.4), delay: i * 0.62, volume: 0.9 });
      },
    });
    ev.addAmbient({ id: 'knockBehind', weight: 1.2, cooldown: 120, when: () => t() > 0.2, run: () => this.knocks(this.behind(3), 3) });
    ev.addAmbient({
      id: 'whisper',
      weight: 1,
      cooldown: 100,
      when: () => t() > 0.4 && g.state.cameraOn,
      run: () => g.audio.play('whisper', { pos: this.behind(0.8, chance(0.5) ? 0.6 : -0.6).setY(g.cam.base.y), duration: 2, volume: 0.8 }),
    });
    ev.addAmbient({
      id: 'lampFlicker',
      weight: 2,
      cooldown: 40,
      run: () => {
        const near = g.house.lights.all.filter((f) => f.on && f.position.distanceTo(g.cam.base) < 7);
        if (!near.length) return;
        const f = pick(near);
        f.outUntil = g.state.time + rand(0.3, 1.4);
        g.audio.play('switchClick', { pos: f.position, volume: 0.4 });
      },
    });
    // EVENTO 9: interferencia en la cámara.
    ev.addAmbient({ id: 'interference', weight: 1.4, cooldown: 45, when: () => g.state.cameraOn, run: () => g.glitch.burst(rand(0.4, 0.7), rand(0.4, 1.1)) });
    // EVENTO 10: la batería baja inesperadamente.
    ev.addAmbient({
      id: 'batteryDip',
      weight: 0.6,
      cooldown: 150,
      when: () => g.state.cameraOn && t() > 0.5 && g.battery.level > 12,
      run: () => {
        g.battery.drop(rand(2, 4));
        g.hud.flashBattery();
        g.glitch.burst(0.5, 0.5);
      },
    });
  }

  // ================================================================== reacciones
  private onEnterNode(id: NodeId): void {
    const g = this.g;
    if (id === 'F1' && g.state.has('hunt')) void this.enterFinalRoom();
  }

  private onTapeEnd(id: TapeId, _completed: boolean): void {
    const g = this.g;
    switch (id) {
      case 'tape01':
        g.events.setTension(0.35);
        g.monster.enableStalk(['E1', 'H1', 'H2', 'H3'], [40, 65], [5, 9]);
        g.monster.setCooldown(20);
        break;
      case 'tape02':
        g.events.setTension(0.5);
        g.monster.enableStalk(['E1', 'H1', 'H2', 'H3', 'L1', 'K1'], [30, 50], [4, 8]);
        break;
      case 'tape03':
        g.events.setTension(0.55);
        if (!g.state.has('hasKey')) this.setObjective(OBJECTIVES.key);
        break;
      case 'tape04':
        this.startHunt();
        break;
      case 'tape05':
        void this.ending();
        break;
    }
  }

  private onMonsterTouch(): void {
    const g = this.g;
    // EVENTO 10: la entidad se alimenta de la batería
    g.battery.drop(rand(4, 7));
    g.hud.flashBattery();
    g.glitch.burst(0.95, 1.3);
    g.cam.shake(1.2);
    g.audio.play('monsterBreath', { pos: g.cam.camera.position.clone().add(new THREE.Vector3(0, 0.15, 0)).addScaledVector(this.camDir(), 0.4), volume: 1.2 });
    g.audio.play('static', { duration: 0.9, bus: 'ui', volume: 0.6 });
    if (!g.state.cameraOn) {
      g.camcorder.forcedBlack = 0.7;
      g.scheduler.after(0.9, () => (g.camcorder.forcedBlack = 0));
    }
  }

  private onBatteryThreshold(th: number): void {
    const g = this.g;
    g.audio.play('batteryLow', { bus: 'ui' });
    g.hud.flashBattery();
    if (th === 20) g.glitch.burst(0.3, 0.4, false);
    if (th === 10) g.hud.toast('BATTERY LOW');
  }

  /** 0%: la cámara se apaga. Pantalla negra. Sólo el ambiente. */
  private async onBatteryDepleted(): Promise<void> {
    const g = this.g;
    if (g.state.is(GameStateId.VHS, GameStateId.ENDING, GameStateId.GAME_OVER)) return;
    const wasFree = g.state.isFree;
    g.camcorder.powerOff('battery');
    g.camcorder.forcedBlack = 1;
    if (wasFree) g.state.set(GameStateId.EVENT);
    await g.scheduler.wait(3.5);
    g.camcorder.forcedBlack = 0;
    if (wasFree && g.state.is(GameStateId.EVENT)) {
      g.state.set(GameStateId.EXPLORATION);
      g.state.syncViewState();
    }
    g.hud.message(g.state.inventory.batteries > 0 ? (this.touch ? 'Sin batería. BAT + para cambiarla.' : 'Sin batería. [B] para cambiarla.') : 'Sin batería.', 4);
  }

  // ================================================================== persecución
  private startHunt(): void {
    const g = this.g;
    this.checkpoint = { state: g.state.snapshot(), battery: g.battery.level };
    g.state.setFlag('hunt');
    this.setObjective(OBJECTIVES.hunt);
    g.events.setTension(0.95);
    // detrás tuyo, donde lo mostraba la cinta
    g.monster.startHunt(new THREE.Vector3(-1.3, -3, -23.1), 'stand');
    g.state.set(GameStateId.CHASE);
    const bd = this.door('basement');
    bd.setOpen(false, true);
    bd.locked = true;
    g.audio.play('doorClose', { pos: new THREE.Vector3(0, 1, -16), volume: 1.4 });
    // la puerta del fondo se abre sola: una invitación
    const fd = this.door('final');
    fd.locked = false;
    fd.setAjar(0.8, 0.35);
    g.scheduler.after(1.2, () => g.audio.play('doorOpen', { pos: fd.center, duration: 3, volume: 1 }));
    this.heartbeatTimer = 0;
  }

  update(dt: number): void {
    const g = this.g;
    if (this.liveTV) this.liveTV.uniforms.uTime.value = g.state.time;
    // EVENTO 3: la fotografía del pasillo cambia, pero sólo a través de la cámara
    const photo = g.house.refs.photoHall as THREE.Mesh | undefined;
    if (photo) {
      const figure = g.state.has('firstSighting') && (g.state.cameraOn || g.state.is(GameStateId.VHS));
      const mat = (figure ? photo.userData.figure : photo.userData.normal) as THREE.Material;
      if (photo.material !== mat) photo.material = mat;
    }
    // LED de standby de la cámara abandonada: parpadea hasta que la agarrás
    const led = g.house.refs.cameraLed?.userData.material as THREE.MeshBasicMaterial | undefined;
    if (led && !g.state.inventory.camera) led.color.setRGB(Math.sin(g.state.time * 3.4) > 0.2 ? 3 : 0.05, 0.1, 0.05);
    if (g.state.is(GameStateId.CHASE) && g.monster.hunting) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = g.monster.distance < 3 ? 0.62 : 0.9;
        g.audio.play('heartbeat', { volume: 0.7 });
      }
    }
  }

  private async onAttack(): Promise<void> {
    const g = this.g;
    g.state.set(GameStateId.GAME_OVER);
    g.hud.clearTexts();
    g.input.exitLock();
    // la cámara se enciende sola: está frente a vos
    if (!g.state.cameraOn) g.camcorder.powerOn('script');
    g.monster.suspendForTape();
    const eye = g.cam.camera.position.clone();
    const dir = this.camDir().setY(0).normalize();
    const at = eye.clone().addScaledVector(dir, 0.85);
    at.y = NODES[g.state.node].floorY;
    g.monster.actor(at, eye.clone().setY(at.y), 'reach');
    g.monster.entity.setSkinGlow(3);
    g.glitch.burst(0.8, 1.6, false);
    g.cam.shake(2.5);
    g.audio.play('static', { duration: 1.3, bus: 'ui', volume: 0.9 });
    g.audio.play('interference', { duration: 1.3, bus: 'ui' });
    await g.scheduler.wait(1.3);
    g.camcorder.forcedBlack = 1;
    g.audio.silence('none');
    g.hud.hide();
    await g.scheduler.wait(1.2);
    void g.screens.gameOver(() => this.retry());
  }

  private retry(): void {
    const g = this.g;
    const cp = this.checkpoint;
    if (!cp) return location.reload();
    g.state.restore(cp.state);
    g.battery.level = Math.max(cp.battery, 30);
    g.monster.disable();
    g.monster.entity.root.visible = false;
    g.monster.entity.setSkinGlow(1);
    g.nav.teleport('S2', 2.4);
    g.camcorder.forcedBlack = 0;
    g.camcorder.fade = 1;
    g.camcorder.fadeTarget = 0;
    g.audio.restoreAmbience();
    g.hud.show();
    g.state.set(GameStateId.EXPLORATION);
    if (!g.state.cameraOn) g.camcorder.powerOn('script');
    g.state.syncViewState();
    g.scheduler.after(0.6, () => this.startHunt());
    g.input.requestLock();
  }

  private async enterFinalRoom(): Promise<void> {
    const g = this.g;
    g.monster.disable();
    g.state.set(GameStateId.EXPLORATION);
    g.state.syncViewState();
    g.events.setTension(1);
    this.setObjective(OBJECTIVES.final);
    const fd = this.door('final');
    await g.scheduler.wait(1.2);
    fd.setOpen(false, false, 3);
    fd.locked = true;
    g.audio.play('doorClose', { pos: fd.center, volume: 1.2 });
    g.audio.silence('roomTone');
  }

  // ================================================================== final
  private async ending(): Promise<void> {
    const g = this.g;
    g.state.set(GameStateId.ENDING);
    g.hud.clearTexts();
    g.battery.level = 0;
    g.battery.frozen = true;
    // BATTERY: 0% — la cámara se apaga
    g.camcorder.powerOff('battery');
    await g.scheduler.wait(1.0);
    g.camcorder.forcedBlack = 1;
    g.audio.silence('roomTone');
    // pantalla negra. Sólo respiración.
    await g.scheduler.wait(3.5);
    const breathAt = () => g.cam.camera.position.clone().addScaledVector(this.camDir(), 1.0);
    g.audio.play('monsterBreath', { pos: breathAt(), volume: 1 });
    await g.scheduler.wait(4.6);
    g.audio.play('monsterBreath', { pos: breathAt(), volume: 1.3 });
    await g.scheduler.wait(4.2);
    // REC: la cámara vuelve a encenderse sola. Ahora está frente a vos.
    g.camcorder.forcedBlack = 0;
    g.camcorder.powerOn('script');
    g.audio.play('recBeep', { bus: 'ui' });
    const eye = g.cam.camera.position.clone();
    const dir = this.camDir().setY(0).normalize();
    const at = eye.clone().addScaledVector(dir, 1.15);
    at.y = NODES[g.state.node].floorY;
    g.monster.suspendForTape();
    g.monster.actor(at, eye.clone().setY(at.y), 'close');
    g.monster.entity.setSkinGlow(3);
    g.glitch.burst(0.45, 2);
    g.audio.play('static', { duration: 1.6, bus: 'ui', volume: 0.5 });
    g.audio.play('swell', { duration: 2, volume: 0.8 });
    await g.scheduler.wait(1.8);
    // corte a negro
    g.camcorder.forcedBlack = 1;
    g.audio.setVolume(0);
    g.hud.hide();
    g.input.exitLock();
    await g.scheduler.wait(0.4);
    // la cinta nueva dura exactamente lo que duró tu visita
    void g.screens.ending(g.state.time);
  }
}
