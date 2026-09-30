const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Pantallas de "señal perdida" (game over) y del final. */
export class Screens {
  private root = document.createElement('div');

  constructor(parent: HTMLElement) {
    this.root.className = 'screen gone';
    parent.append(this.root);
  }

  private reset(): HTMLDivElement {
    this.root.innerHTML = '<div class="noise-bg"></div>';
    this.root.classList.remove('gone', 'hidden');
    const lines = document.createElement('div');
    lines.className = 'end-lines';
    this.root.append(lines);
    return lines;
  }

  private async lines(container: HTMLElement, items: { text: string; cls?: string; delay: number }[]): Promise<void> {
    for (const it of items) {
      const p = document.createElement('p');
      p.textContent = it.text;
      if (it.cls) p.className = it.cls;
      container.append(p);
      await wait(40);
      p.classList.add('on');
      await wait(it.delay);
    }
  }

  private button(text: string, fn: () => void): void {
    const b = document.createElement('button');
    b.className = 'btn-screen';
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      fn();
    });
    this.root.append(b);
    setTimeout(() => b.classList.add('on'), 60);
  }

  async gameOver(onRetry: () => void): Promise<void> {
    const c = this.reset();
    await this.lines(c, [
      { text: 'SEÑAL PERDIDA', cls: 'big red', delay: 1400 },
      { text: 'La cinta termina acá.', delay: 1200 },
      { text: '"No se mueve mientras lo estás mirando."', delay: 600 },
    ]);
    this.button('[ REBOBINAR ]', () => {
      this.hide();
      onRetry();
    });
  }

  async ending(recordedSeconds: number): Promise<void> {
    const c = this.reset();
    const m = Math.floor(recordedSeconds / 60);
    const s = Math.floor(recordedSeconds % 60);
    await wait(2200);
    await this.lines(c, [
      { text: 'FIN', cls: 'big', delay: 3200 },
      { text: 'Lucía Ferrán sigue desaparecida.', delay: 2600 },
      { text: 'La cámara volvió a aparecer en la entrada de la casa.', delay: 2800 },
      { text: 'Tenía una cinta nueva adentro.', delay: 2400 },
      { text: `CINTA 06 — duración ${m}:${String(s).padStart(2, '0')}`, delay: 2800 },
      { text: 'REC ●', cls: 'red', delay: 1200 },
    ]);
    this.button('[ VOLVER A EMPEZAR ]', () => location.reload());
  }

  hide(): void {
    this.root.classList.add('gone');
  }
}
