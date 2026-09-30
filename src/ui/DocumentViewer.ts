export interface DocContent {
  /** Texto manuscrito o impreso. */
  text?: string;
  print?: boolean;
  /** Imagen (canvas generado) para fotos y dibujos. */
  image?: HTMLCanvasElement;
  caption?: string;
}

/** Visor a pantalla completa de notas, recortes, fotos y dibujos. */
export class DocumentViewer {
  private root = document.createElement('div');
  private onClose: (() => void) | null = null;
  open = false;

  constructor(parent: HTMLElement) {
    this.root.className = 'screen doc gone';
    parent.append(this.root);
    this.root.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.paper')) return;
      this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (this.open && (e.key === 'Escape' || e.key === 'e' || e.key === ' ')) {
        e.stopPropagation();
        this.close();
      }
    }, true);
  }

  show(doc: DocContent, onClose?: () => void): void {
    this.root.innerHTML = '';
    if (doc.image) {
      const img = document.createElement('img');
      img.src = doc.image.toDataURL('image/jpeg', 0.9);
      img.alt = doc.caption ?? '';
      this.root.append(img);
    }
    if (doc.text) {
      const paper = document.createElement('div');
      paper.className = `paper${doc.print ? ' print' : ''}`;
      paper.textContent = doc.text;
      this.root.append(paper);
    }
    if (doc.caption) {
      const c = document.createElement('div');
      c.className = 'caption';
      c.textContent = doc.caption;
      this.root.append(c);
    }
    const close = document.createElement('button');
    close.className = 'btn-screen on close';
    close.type = 'button';
    close.textContent = 'CERRAR';
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });
    this.root.append(close);
    this.root.classList.remove('gone', 'hidden');
    this.open = true;
    this.onClose = onClose ?? null;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.add('gone');
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }
}
