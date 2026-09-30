const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface IntroCallbacks {
  /** Primer gesto del usuario: desbloquear audio. */
  onStart: () => Promise<void> | void;
  /** Botón ACTIVAR CÁMARA: pedir permiso del giroscopio (debe correr dentro del gesto). */
  onActivate: () => Promise<void>;
}

/**
 * Pantalla negra, texto, logo REC y los dos botones que desbloquean audio y giroscopio.
 */
export class IntroScreen {
  private root = document.createElement('div');
  private skip = false;

  constructor(
    parent: HTMLElement,
    private cb: IntroCallbacks,
  ) {
    this.root.className = 'screen intro';
    this.root.innerHTML = '<div class="noise-bg"></div>';
    parent.append(this.root);
    this.root.addEventListener('pointerdown', () => (this.skip = true));
  }

  private line(text: string, cls = ''): HTMLDivElement {
    const d = document.createElement('div');
    d.className = `intro-line ${cls}`;
    d.textContent = text;
    this.root.append(d);
    return d;
  }

  private async beat(text: string, hold: number): Promise<void> {
    if (this.skip) return;
    const l = this.line(text);
    await wait(60);
    l.classList.add('on');
    await this.sleep(hold);
    l.classList.remove('on');
    await this.sleep(1300);
    l.remove();
  }

  private async sleep(ms: number): Promise<void> {
    const end = performance.now() + ms;
    while (performance.now() < end && !this.skip) await wait(50);
  }

  /** El handler corre dentro del propio evento click: iOS exige el gesto para audio y sensores. */
  private button(text: string, handler: () => Promise<void> | void = () => undefined): Promise<void> {
    const b = document.createElement('button');
    b.className = 'btn-screen';
    b.type = 'button';
    b.textContent = text;
    this.root.append(b);
    setTimeout(() => b.classList.add('on'), 80);
    return new Promise<void>((resolve) => {
      b.addEventListener(
        'click',
        (e) => {
          e.stopPropagation();
          b.disabled = true;
          Promise.resolve(handler()).finally(() => {
            b.remove();
            resolve();
          });
        },
        { once: true },
      );
    });
  }

  private clear(): void {
    this.root.querySelectorAll('.intro-line, .logo, .btn-screen').forEach((e) => e.remove());
  }

  async run(): Promise<void> {
    await wait(700);
    await this.beat('NO SE ENCONTRÓ A NADIE.', 2300);
    await this.beat('SOLO UNA CÁMARA.', 2000);
    await this.beat('Y LAS CINTAS.', 2200);
    this.clear();

    const logo = document.createElement('div');
    logo.className = 'logo';
    logo.innerHTML = '<div class="rec">REC <span class="dot">●</span></div><div class="sub">LA ÚLTIMA CINTA</div>';
    this.root.append(logo);
    await wait(60);
    logo.classList.add('on');
    await wait(900);
    await this.button('[ INICIAR ]', this.cb.onStart);
    logo.classList.remove('on');
    await wait(1200);
    logo.remove();

    this.skip = false;
    const phones = this.line('Use headphones.');
    await wait(60);
    phones.classList.add('on');
    await this.sleep(2600);
    phones.classList.remove('on');
    await wait(1300);
    phones.remove();

    const move = this.line('Move your device to look around.');
    const alt = this.line('En computadora: mouse para mirar, click para interactuar.', 'small');
    await wait(60);
    move.classList.add('on');
    alt.classList.add('on');
    await wait(900);
    await this.button('ACTIVAR CÁMARA', this.cb.onActivate);
    move.classList.remove('on');
    alt.classList.remove('on');
    this.root.classList.add('hidden');
    await wait(1300);
    this.root.classList.add('gone');
  }
}
