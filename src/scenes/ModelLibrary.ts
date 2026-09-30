import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface ModelEntry {
  /** Archivo .glb dentro de public/models. */
  file: string;
  /** Escala manual. Si se omite, el modelo se ajusta al tamaño del mueble procedural. */
  scale?: number;
  rotationY?: number;
  offset?: [number, number, number];
}

type Manifest = Record<string, ModelEntry>;

/**
 * Reemplazo opcional de muebles procedurales por modelos GLB propios
 * (por ejemplo, modelos con licencia descargados de Sketchfab).
 * Si public/models/manifest.json no existe o está vacío, el juego usa la geometría procedural.
 */
export class ModelLibrary {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<THREE.Group | null>>();
  loaded = 0;

  async applyTo(items: { name: string; object: THREE.Object3D }[]): Promise<void> {
    let manifest: Manifest;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}models/manifest.json`, { cache: 'no-cache' });
      if (!res.ok) return;
      manifest = (await res.json()) as Manifest;
    } catch {
      return;
    }
    for (const item of items) {
      const entry = manifest[item.name];
      if (!entry?.file) continue;
      const model = await this.load(entry.file);
      if (!model) continue;
      this.replace(item.object, model.clone(true), entry);
      this.loaded++;
    }
  }

  private load(file: string): Promise<THREE.Group | null> {
    let p = this.cache.get(file);
    if (!p) {
      p = this.loader
        .loadAsync(`${import.meta.env.BASE_URL}models/${file}`)
        .then((gltf) => gltf.scene)
        .catch((err) => {
          console.warn(`[models] no se pudo cargar ${file}`, err);
          return null;
        });
      this.cache.set(file, p);
    }
    return p;
  }

  private replace(target: THREE.Object3D, model: THREE.Object3D, entry: ModelEntry): void {
    // medir el mueble procedural en su espacio local (sin la rotación de la casa)
    const rotY = target.rotation.y;
    target.rotation.y = 0;
    target.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(target).getSize(new THREE.Vector3());
    target.rotation.y = rotY;
    // quitar geometría procedural
    for (const child of [...target.children]) target.remove(child);
    target.updateMatrixWorld(true);
    model.rotation.y = entry.rotationY ?? 0;
    const holder = new THREE.Group();
    holder.add(model);
    const box = new THREE.Box3().setFromObject(holder);
    const msize = box.getSize(new THREE.Vector3());
    const scale = entry.scale ?? Math.min(size.x / (msize.x || 1), size.y / (msize.y || 1), size.z / (msize.z || 1)) * 1.0;
    model.scale.multiplyScalar(scale);
    const box2 = new THREE.Box3().setFromObject(holder);
    const center = box2.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box2.min.y;
    if (entry.offset) model.position.add(new THREE.Vector3(...entry.offset));
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    // el objetivo está rotado en Y dentro de la casa: el modelo se alinea en su espacio local
    target.add(holder);
  }
}
