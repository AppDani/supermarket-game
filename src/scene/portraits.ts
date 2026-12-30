// 3D bust portraits of the customers, drawn from the same stylised people models as the shop scene.
import * as THREE from 'three';
import { makePerson, type PersonOpts } from './shop';

interface Look { shirt: number; skin: number; hair: number; o: PersonOpts; bg: [string, string] }
const LOOKS: Record<string, Look> = {
  'A regular': { shirt: 0x3f7fd1, skin: 0xc98d63, hair: 0x2a2018, o: { glasses: true, jacket: 0x4f6b52 }, bg: ['#f3b66a', '#2b3552'] },
  'Someone in a hurry': { shirt: 0xe0a13a, skin: 0xf2cfae, hair: 0x1c1c24, o: { jacket: 0x3f4f7a }, bg: ['#ff9f6a', '#27304e'] },
  'A woman with a pram': { shirt: 0xd1553f, skin: 0xf2cfae, hair: 0x9a7a4a, o: { long: true }, bg: ['#f6c47a', '#2a3a50'] },
  'A student': { shirt: 0x7a5fc4, skin: 0x8d5a3b, hair: 0x1c1c24, o: { cap: 0x3aa59a }, bg: ['#ffb86b', '#2c2f58'] },
  'An older gentleman': { shirt: 0xe8e2d0, skin: 0xe8b894, hair: 0xcfcfcf, o: { glasses: true, jacket: 0x6b4f3f }, bg: ['#e8b070', '#33324a'] },
};

const cache = new Map<string, string>();
let gl: THREE.WebGLRenderer | null = null;

/** A data URL of a head-and-shoulders render, or '' when the look is unknown (the caller then shows its own picture). */
export function bustFor(who: string): string {
  const hit = cache.get(who);
  if (hit !== undefined) return hit;
  const look = LOOKS[who];
  if (!look) { cache.set(who, ''); return ''; }
  const S = 192;
  try {
    gl ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    gl.setSize(S, S, false); gl.setPixelRatio(1); gl.setClearColor(0x000000, 0);
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xcfd8ff, 0xffc890, 1.1));
    const key = new THREE.DirectionalLight(0xffd2a0, 2.4); key.position.set(-1.2, 2.2, 2.2); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc0ff, 1.2); rim.position.set(1.6, 1.6, -1); scene.add(rim);
    const p = makePerson(look.shirt, look.skin, look.hair, look.o);
    p.rotation.y = -0.25; scene.add(p);
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    cam.position.set(0.06, 1.52, 1.95); cam.lookAt(0, 1.43, 0);
    gl.render(scene, cam);
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const c = cv.getContext('2d')!;
    const g = c.createRadialGradient(S * 0.3, S * 0.3, 8, S * 0.5, S * 0.5, S * 0.8);
    g.addColorStop(0, look.bg[0]); g.addColorStop(1, look.bg[1]);
    c.fillStyle = g; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 7; i++) { c.fillStyle = `rgba(255,214,150,${0.12 + (i % 3) * 0.06})`; c.beginPath(); c.arc((i * 53) % S, (i * 37 + 20) % (S * 0.6), 10 + (i % 3) * 6, 0, 7); c.fill(); }
    c.drawImage(gl.domElement, 0, 0, S, S);
    const url = cv.toDataURL('image/jpeg', 0.88);
    cache.set(who, url);
    scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    return url;
  } catch {
    cache.set(who, '');
    return '';
  }
}
