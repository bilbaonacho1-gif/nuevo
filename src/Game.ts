import * as THREE from 'three';
import { AudioSystem, LoopHandle } from './audio/AudioSystem';
import { PostFX } from './components/PostFX';
import { EventBus } from './core/EventBus';
import { GameState } from './core/GameState';
import { Scheduler } from './core/Scheduler';
import { GameEvents, GameStateId, NodeId, TapeId } from './core/types';
import { GyroscopeController } from './input/GyroscopeController';
import { InputManager } from './input/InputManager';
import { House } from './scenes/HouseScene';
import { NODES } from './scenes/layout';
import { StorySystem } from './story/StorySystem';
import { BatterySystem } from './systems/BatterySystem';
import { CamcorderSystem } from './systems/CamcorderSystem';
import { CameraController } from './systems/CameraController';
import { EventSystem } from './systems/EventSystem';
import { GlitchSystem } from './systems/GlitchSystem';
import { InteractionSystem } from './systems/InteractionSystem';
import { MonsterSystem } from './systems/MonsterSystem';
import { NavigationSystem } from './systems/NavigationSystem';
import { NightVisionSystem } from './systems/NightVisionSystem';
import { VHSSystem } from './systems/VHSSystem';
import { DocumentViewer } from './ui/DocumentViewer';
import { HUD } from './ui/HUD';
import { IntroScreen } from './ui/IntroScreen';
import { PauseMenu } from './ui/PauseMenu';
import { Screens } from './ui/Screens';

interface Settings {
  volume: number;
  sensitivity: number;
}

const params = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer: coarse)').matches;

/**
 * Orquestador: crea todos los sistemas, corre el loop y define el orden de actualización.
 */
export class Game {
  readonly bus = new EventBus<GameEvents>();
  readonly state = new GameState(this.bus);
  readonly scheduler = new Scheduler();
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly post: PostFX;
  readonly audio = new AudioSystem();
  readonly gyro = new GyroscopeController();
  readonly input: InputManager;
  readonly cam: CameraController;
  readonly hud: HUD;
  readonly docs: DocumentViewer;
  readonly menu: PauseMenu;
  readonly screens: Screens;
  house!: House;
  nav!: NavigationSystem;
  battery!: BatterySystem;
  camcorder!: CamcorderSystem;
  nightVision!: NightVisionSystem;
  glitch!: GlitchSystem;
  monster!: MonsterSystem;
  interaction!: InteractionSystem;
  events!: EventSystem;
  vhs!: VHSSystem;
  story!: StorySystem;
  clockLoop: LoopHandle | null = null;
  settings: Settings = { volume: 0.9, sensitivity: 1 };
  gyroActive = false;
  private lastFrame = performance.now();
  private started = false;
  private debugEl: HTMLDivElement | null = null;
  private perf = { frames: 0, time: 0, fps: 60 };
  private maxScale = isMobile ? 0.8 : 1;
  private lastPauseToggle = 0;

  constructor(private container: HTMLElement) {
    this.loadSettings();
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.className = 'game';
    container.append(this.renderer.domElement);
    this.post = new PostFX(this.renderer);
    this.post.renderScale = isMobile ? 0.62 : 0.85;
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.045);

    this.input = new InputManager(this.renderer.domElement, {
      tap: (x, y, center) => this.interaction?.tap(x, y, center),
      toggleCamera: () => this.camcorder?.toggle(),
      toggleNightVision: () => this.nightVision?.toggle(),
      pause: () => this.togglePause(),
      zoom: (d) => this.camcorder?.zoom(d),
      useBattery: () => this.story?.useBattery(),
      stopTape: () => this.vhs?.stop(),
      lockLost: () => {
        if (!this.state.paused && this.canInteract) this.togglePause(true);
      },
    });
    this.input.sensitivity = this.settings.sensitivity;
    this.cam = new CameraController(this.gyro, this.input);
    this.scene.add(this.cam.camera);
    this.hud = new HUD(this, container);
    this.docs = new DocumentViewer(container);
    this.menu = new PauseMenu(this, container);
    this.screens = new Screens(container);

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.started && !this.state.paused) this.togglePause(true);
    });
    if (params.has('debug')) {
      this.debugEl = document.createElement('div');
      this.debugEl.className = 'debug';
      container.append(this.debugEl);
    }
  }

  // ------------------------------------------------------------------ permisos de estado
  get canControlCamera(): boolean {
    return this.started && !this.state.paused && !this.docs.open && (this.state.isFree || this.state.is(GameStateId.CHASE));
  }

  get canInteract(): boolean {
    return this.canControlCamera && !this.state.walking && !this.hud.prompting;
  }

  get canPlayTapes(): boolean {
    return this.started && this.state.isFree && !this.state.walking;
  }

  // ------------------------------------------------------------------ arranque
  async boot(): Promise<void> {
    this.resize();
    // construir la casa mientras corre la intro
    await new Promise((r) => setTimeout(r, 30));
    this.buildWorld();
    this.renderer.setAnimationLoop(() => this.frame());

    if (params.has('skip')) {
      // modo de prueba: sin intro ni giroscopio
      const unlock = () => void this.audio.unlock().then(() => this.audio.startAmbience());
      window.addEventListener('pointerdown', unlock, { once: true });
      this.startGame(false);
      return;
    }
    const intro = new IntroScreen(this.container, {
      onStart: async () => {
        await this.audio.unlock();
        this.audio.startAmbience();
        this.audio.setVolume(this.settings.volume);
      },
      onActivate: async () => {
        const granted = await this.gyro.requestPermission();
        let active = false;
        if (granted) {
          this.gyro.start();
          active = await this.gyro.waitForData(1000);
        }
        if (!active) this.gyro.stop();
        this.startGame(active);
      },
    });
    await intro.run();
  }

  private buildWorld(): void {
    this.house = new House(this.scene);
    this.nav = new NavigationSystem(this);
    this.battery = new BatterySystem(this);
    this.camcorder = new CamcorderSystem(this);
    this.nightVision = new NightVisionSystem(this);
    this.glitch = new GlitchSystem(this);
    this.monster = new MonsterSystem(this);
    this.interaction = new InteractionSystem(this);
    this.events = new EventSystem(this);
    this.vhs = new VHSSystem(this);
    this.story = new StorySystem(this);
    this.nav.teleport('E1', 0);
    this.precompile();
  }

  /** Compila shaders por adelantado para evitar tirones en la primera aparición. */
  private precompile(): void {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    try {
      this.renderer.compile(this.scene, this.cam.camera);
    } catch {
      /* noop */
    }
    hidden.forEach((o) => (o.visible = false));
  }

  private startGame(gyroActive: boolean): void {
    this.gyroActive = gyroActive;
    this.input.mode = gyroActive ? 'gyro' : this.input.prefersPointerLock ? 'pointerlock' : 'drag';
    this.input.enabled = true;
    this.started = true;
    this.hud.show();
    this.hud.setGyroStatus(gyroActive);
    this.state.set(GameStateId.EXPLORATION);
    this.nav.teleport('E1', 0);
    this.cam.alignYaw(0, true);
    this.camcorder.fade = 1;
    this.camcorder.fadeTarget = 0;
    this.camcorder.fadeSpeed = 0.35;
    this.lastFrame = performance.now();

    // lazos de sonido fijos: reloj de pared y zumbidos eléctricos
    const clockPos = this.house.refs.clock?.getWorldPosition(new THREE.Vector3());
    if (clockPos) this.clockLoop = this.audio.loop('clockTick', { pos: clockPos, volume: 0.8 });
    for (const id of ['hallSconce', 'stairBulb', 'basementBulb']) {
      const f = this.house.fixture(id);
      if (f) this.audio.loop('buzz', { pos: f.position, volume: 0.6 });
    }
    this.applyDebugParams();
  }

  /** Parámetros de URL para probar partes del juego: ?skip&node=S2&camera&flags=a,b&tape=tape04 */
  private applyDebugParams(): void {
    const node = params.get('node') as NodeId | null;
    if (params.has('camera') || node) {
      this.state.inventory.camera = true;
      this.state.setFlag('hasCamera');
      const camItem = this.house.hotspots.camera;
      if (camItem) camItem.visible = false;
      this.interaction.unregister('camera');
    }
    for (const f of (params.get('flags') ?? '').split(',').filter(Boolean)) this.state.setFlag(f);
    if (params.has('key')) this.state.addKey('sótano');
    if (node && NODES[node]) {
      if (node.startsWith('S') || node === 'F1') {
        this.house.doors.basement.locked = false;
        this.house.doors.basement.setOpen(true, true);
      }
      this.nav.teleport(node, NODES[node].yaw);
    }
    if (params.has('camon')) this.camcorder.powerOn('script');
    const tape = params.get('tape') as TapeId | null;
    if (tape) {
      this.state.addTape(tape);
      setTimeout(() => this.story.playTape(tape), 800);
    }
    if (params.has('battery')) this.battery.level = Number(params.get('battery'));
  }

  // ------------------------------------------------------------------ pausa / ajustes
  togglePause(force?: boolean): void {
    if (!this.started || this.state.is(GameStateId.ENDING, GameStateId.GAME_OVER)) return;
    if (this.docs.open) {
      this.docs.close();
      return;
    }
    // Esc libera el mouse y además llega como tecla: evitar abrir y cerrar la pausa en el mismo instante
    if (force === undefined && performance.now() - this.lastPauseToggle < 400) return;
    const next = force ?? !this.state.paused;
    if (next === this.state.paused) return;
    this.lastPauseToggle = performance.now();
    this.state.paused = next;
    this.bus.emit('pause', { paused: next });
    if (next) {
      this.input.exitLock();
      this.menu.show();
      void this.audio.suspend();
    } else {
      this.menu.hide();
      void this.audio.resume();
      this.lastFrame = performance.now();
      this.input.requestLock();
    }
  }

  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings[key] = value;
    if (key === 'volume') this.audio.setVolume(value);
    if (key === 'sensitivity') this.input.sensitivity = value;
    try {
      localStorage.setItem('rec-settings', JSON.stringify(this.settings));
    } catch {
      /* almacenamiento no disponible */
    }
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem('rec-settings');
      if (raw) Object.assign(this.settings, JSON.parse(raw));
    } catch {
      /* noop */
    }
  }

  recenter(): void {
    this.cam.alignYaw(NODES[this.state.node].yaw);
    this.togglePause(false);
  }

  // ------------------------------------------------------------------ loop
  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, this.renderer.getPixelRatio());
    this.cam.setAspect(w / h);
    this.vhs?.setAspect(w / h);
  }

  private frame(): void {
    const now = performance.now();
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(rawDt, 0.1);
    const s = this.state;

    if (this.started && !s.paused) {
      s.time += dt;
      this.scheduler.update(s.time);
      this.nav.update(dt);
      this.cam.handheld = s.cameraOn || s.is(GameStateId.VHS) ? 1 : 0.35;
      this.cam.update(dt, s.time);
      this.monster.update(dt);
      this.events.update(dt);
      this.story.update(dt);
      this.battery.drainBoost = this.monster.present && this.monster.distance < 3 ? 2 : 1;
      this.battery.update(dt);
      this.nightVision.update(dt);
      this.glitch.update(dt);
      this.vhs.update(dt);
      this.camcorder.update(dt);
      this.interaction.update();
      this.hud.update(dt);
      this.audio.updateListener(this.cam.camera);
    } else if (!this.started) {
      this.cam.update(dt, performance.now() / 1000);
    }

    const time = this.started ? s.time : performance.now() / 1000;
    if (this.house) this.house.update(dt, time, this.vhs?.lightFocus ?? this.cam.base);
    if (!this.started) this.post.params.blackout = 1;
    this.renderer.info.reset();
    this.post.render(this.renderer, this.scene, this.vhs?.activeCamera ?? this.cam.camera, time);
    this.measure(rawDt);
  }

  /** Calidad adaptativa: baja la resolución interna si los FPS caen. */
  private measure(dt: number): void {
    const p = this.perf;
    p.frames++;
    p.time += dt;
    if (p.time < 2) return;
    p.fps = p.frames / p.time;
    p.frames = 0;
    p.time = 0;
    if (this.started && !this.state.paused) {
      const scale = this.post.renderScale;
      if (p.fps < 45 && scale > 0.5) {
        this.post.renderScale = Math.max(0.5, scale - 0.08);
        this.resize();
      } else if (p.fps > 58 && scale < this.maxScale) {
        this.post.renderScale = Math.min(this.maxScale, scale + 0.04);
        this.resize();
      }
    }
    if (this.debugEl) {
      const m = this.monster;
      this.debugEl.textContent = [
        `FPS ${p.fps.toFixed(0)}  scale ${this.post.renderScale.toFixed(2)}  hdr ${this.post.hdr}`,
        `STATE ${this.state.state}  node ${this.state.node}  t ${this.state.time.toFixed(0)}`,
        `CAM ${this.state.cameraOn ? 'ON' : 'OFF'}  NV ${this.state.nightVision}  BAT ${this.battery.level.toFixed(1)}`,
        `MONSTER ${m.mode}/${m.state}  present ${m.present}  observed ${m.observed}`,
        `angle ${m.angle.toFixed(0)}°  dist ${m.distance.toFixed(1)}  unobs ${m.unobserved.toFixed(1)}`,
        `GYRO ${this.gyroActive ? 'ACTIVE' : 'FALLBACK'}  input ${this.input.mode}`,
        `tension ${this.events.tension.toFixed(2)}  calls ${this.renderer.info.render.calls}  tris ${this.renderer.info.render.triangles}`,
      ].join('\n');
    }
  }
}
