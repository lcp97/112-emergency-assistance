import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Protagonista, separato dalla telecamera.
 *
 * COME INSERIRE ALESSANDRO
 *  1. In Blender: `Blender -b -P blender/importa_personaggio.py -- originale.glb 1.80`
 *     (altezza in metri; lo script porta i piedi all'origine, lo sguardo e la scala giusti).
 *  2. Il risultato va in public/mondo/alessandro.glb.
 *  3. Scrivi 'mondo/alessandro.glb' in MODELLO_PROTAGONISTA qui sotto.
 *
 * Il modello è figlio di `puntoModello` (origine tra i piedi, sguardo verso -Z). In prima persona sta sul layer 1,
 * che la telecamera non vede; la vista in terza persona (tasto F3, sperimentale) accende quel layer.
 */
export const MODELLO_PROTAGONISTA: string | null = null;
export const LAYER_PROTAGONISTA = 1;

export class Protagonista {
  gruppo = new THREE.Group();
  puntoModello = new THREE.Group();
  occhi = new THREE.Vector3();
  caricato = false;

  constructor(sedia: number[], occhi: number[]) {
    this.gruppo.name = 'Protagonista';
    this.puntoModello.name = 'PuntoModello';
    this.gruppo.position.fromArray(sedia);
    this.gruppo.add(this.puntoModello);
    this.occhi.fromArray(occhi);
  }

  /** Si carica solo quando serve: in prima persona non pesa nulla. */
  async carica() {
    if (this.caricato) return;
    this.caricato = true;
    if (MODELLO_PROTAGONISTA) {
      const g = await new GLTFLoader().loadAsync(MODELLO_PROTAGONISTA);
      this.puntoModello.add(g.scene);
    } else this.puntoModello.add(this.segnaposto());
    this.puntoModello.traverse((o) => o.layers.set(LAYER_PROTAGONISTA));
  }

  private segnaposto() {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0x5b7ea8, roughness: 0.8, emissive: 0x12202f });
    const pezzo = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.rotation.x = rx;
      g.add(o);
    };
    pezzo(new THREE.CapsuleGeometry(0.17, 0.36, 8, 20), 0, 0.82, 0.1, 0.08);
    pezzo(new THREE.SphereGeometry(0.115, 24, 18), 0, 1.27, 0.06);
    for (const s of [-1, 1]) {
      pezzo(new THREE.CapsuleGeometry(0.075, 0.36, 6, 14), s * 0.11, 0.56, -0.12, Math.PI / 2);
      pezzo(new THREE.CapsuleGeometry(0.055, 0.36, 6, 14), s * 0.12, 0.28, -0.34);
      pezzo(new THREE.CapsuleGeometry(0.045, 0.24, 6, 14), s * 0.24, 0.9, 0.03, 0.35);
      pezzo(new THREE.CapsuleGeometry(0.038, 0.24, 6, 14), s * 0.22, 0.78, -0.18, Math.PI / 2);
    }
    return g;
  }
}
