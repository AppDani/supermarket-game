// Lazy-loaded CC0 low-poly models (Kenney "Mini Market", "Mini Characters", "Furniture Kit"; see docs/credits.md).
// Each file is fetched once and shared. Static props are baked into merged meshes (one draw call per material);
// people are skinned clones that share geometry and material, with the pack's idle and walk animations.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = `${import.meta.env.BASE_URL}models/`;
const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF | null>>();

export function loadModel(name: string): Promise<GLTF | null> {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(`${BASE}${name}.glb`).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat.map) { mat.map.minFilter = THREE.LinearMipmapLinearFilter; mat.map.anisotropy = 4; }
          mat.roughness = Math.max(mat.roughness, 0.55); mat.metalness = Math.min(mat.metalness, 0.2);
        }
      });
      return g;
    }).catch(() => null);
    cache.set(name, p);
  }
  return p;
}

export const CHARACTERS = ['character-female-a', 'character-female-b', 'character-female-c', 'character-male-a', 'character-male-b', 'character-male-d'];
export const EMPLOYEE = 'character-employee';

export interface Person { g: THREE.Group; mixer: THREE.AnimationMixer; idle: THREE.AnimationAction; walk: THREE.AnimationAction; moving: boolean }

/** A skinned person, `height` metres tall, with idle and walk actions ready. */
export function makeKenneyPerson(gltf: GLTF, height: number, tint?: THREE.Color): Person {
  const root = cloneSkinned(gltf.scene) as THREE.Group;
  const k = height / 0.74;
  const g = new THREE.Group();
  root.scale.setScalar(k);
  g.add(root);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true; m.frustumCulled = false;
      const sm = (m.material as THREE.MeshStandardMaterial).clone(); m.material = sm;
      if (sm.map) { sm.emissive = new THREE.Color(0xffffff); sm.emissiveMap = sm.map; sm.emissiveIntensity = 0.3; }
      if (tint) sm.color.copy(tint);
    }
  });
  const mixer = new THREE.AnimationMixer(root);
  const find = (n: string) => gltf.animations.find((a) => a.name === n) ?? gltf.animations[0];
  const idle = mixer.clipAction(find('idle')); const walk = mixer.clipAction(find('walk'));
  idle.play(); walk.play(); walk.weight = 0;
  mixer.update(Math.random() * 2);
  return { g, mixer, idle, walk, moving: false };
}

export function setMoving(p: Person, moving: boolean) {
  if (p.moving === moving) return;
  p.moving = moving;
  p.idle.weight = moving ? 0 : 1; p.walk.weight = moving ? 1 : 0;
}

/** Collects props from loaded models and merges them per material into a few meshes. */
export class PropBatch {
  private groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private flat = new Map<string, THREE.MeshStandardMaterial>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /** Add one model at a position, rotated about Y, scaled (uniform number or [x,y,z]). */
  add(gltf: GLTF | null, x: number, y: number, z: number, ry = 0, scale: number | [number, number, number] = 1) {
    if (!gltf) return;
    const s = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale;
    this.e.set(0, ry, 0); this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(...s));
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      let key: string; let mat: THREE.Material;
      if (src.map) { key = src.map.uuid; mat = this.sharedTextured(src, key); }
      else {
        key = `c${src.color.getHexString()}${src.emissive.getHex()}`;
        let f = this.flat.get(key);
        if (!f) { f = new THREE.MeshStandardMaterial({ color: src.color.clone(), roughness: 0.6, metalness: Math.min(0.3, src.metalness), emissive: src.emissive.clone(), emissiveIntensity: src.emissiveIntensity }); this.flat.set(key, f); }
        mat = f;
      }
      const g = mesh.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
      if (!g.attributes.uv && src.map) return;
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.m, mesh.matrixWorld));
      if (g.index) { /* keep indexed */ }
      let grp = this.groups.get(key);
      if (!grp) { grp = { mat, geos: [] }; this.groups.set(key, grp); }
      grp.geos.push(g);
    });
  }
  private sharedTextured(src: THREE.MeshStandardMaterial, key: string): THREE.Material {
    let f = this.flat.get(key);
    if (!f) { f = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.65, metalness: 0.05 }); this.flat.set(key, f); }
    return f;
  }

  /** Merge everything into the parent. Returns the meshes (so callers can toggle them). */
  build(parent: THREE.Object3D): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const { mat, geos } of this.groups.values()) {
      const norm = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const merged = mergeGeometries(norm, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh); out.push(mesh);
    }
    this.groups.clear();
    return out;
  }
}
