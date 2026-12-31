// Fire sparks where a source is short-circuited (3D view; the flat view draws them in canvas2d.js)
import * as THREE from 'three';
import { scene } from './core.js';
import { sim } from './state.js';

const N = 18;                      // streaks per spot
const pool = [];
const HOT = [1, .6, .02], EMBER = [.8, .06, 0];

function make() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: N }, () => [...HOT, ...EMBER]).flat()), 3));
  const look = { transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false };
  const group = new THREE.Group();
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ ...look, blending: THREE.NormalBlending, vertexColors: true, toneMapped: false, fog: false }));
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ ...look, color: 0xff6a00, opacity: .55, blending: THREE.NormalBlending, toneMapped: false }));
  lines.frustumCulled = false; lines.renderOrder = flash.renderOrder = 999;
  group.add(lines, flash); scene.add(group);
  return { group, lines, flash };
}

export function updateSparks() {
  const spots = sim.sparks || [];
  while (pool.length < spots.length) pool.push(make());
  pool.forEach((p, i) => {
    const s = spots[i];
    p.group.visible = !!s;
    if (!s) return;
    p.group.position.copy(s.pos);
    p.flash.scale.setScalar(s.size * (.18 + Math.random() * .14));
    const at = p.lines.geometry.attributes.position;
    for (let k = 0; k < N; k++) {
      const a = Math.random() * Math.PI * 2, up = Math.random(), far = s.size * (.35 + Math.random() * .9);
      const x = Math.cos(a) * (1 - up * .5), z = Math.sin(a) * (1 - up * .5);
      at.setXYZ(k * 2, x * far * .35, up * far * .35, z * far * .35);
      at.setXYZ(k * 2 + 1, x * far, up * far, z * far);
    }
    at.needsUpdate = true;
  });
}
