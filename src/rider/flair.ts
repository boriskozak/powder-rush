import * as THREE from 'three';
import { clamp, smooth } from '../core/math';

/** A pair of oversized sunglasses, built around the head bone. `eye` is where the pupils sit, seen from that bone. */
export function sunglasses(eye: THREE.Vector3) {
  const g = new THREE.Group(), black = new THREE.MeshPhysicalMaterial({ color: '#0b0a0d', roughness: .18, clearcoat: 1, clearcoatRoughness: .05 }), gold = new THREE.MeshPhysicalMaterial({ color: '#d8a94a', roughness: .25, metalness: 1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#241a2c', roughness: .04, metalness: .75, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.6 });
  const lens = (k: number) => { const s = new THREE.Shape(), w = .0295 * k, h = .0225 * k; s.moveTo(-w * .92, h * .55); s.bezierCurveTo(-w * .5, h * 1.05, w * .6, h * 1.05, w * 1.12, h * 1.12); s.bezierCurveTo(w * 1.1, -h * .3, w * .75, -h, 0, -h); s.bezierCurveTo(-w * .8, -h, -w * 1.05, -h * .2, -w * .92, h * .55); return s; };
  for (const sx of [1, -1]) {
    const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(lens(1.13), { depth: .003, bevelSize: .0012, bevelThickness: .0012, bevelSegments: 2, curveSegments: 20 }), black), pane = new THREE.Mesh(new THREE.ExtrudeGeometry(lens(.96), { depth: .0016, bevelSize: .0008, bevelThickness: .0008, bevelSegments: 2, curveSegments: 20 }), glass), side = new THREE.Group();
    pane.position.z = .0044; side.add(rim, pane); side.scale.x = sx; side.position.set(sx * .0355, -.002, .030); side.rotation.y = sx * .16; g.add(side);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.0035, .007, .105), black), pin = new THREE.Mesh(new THREE.BoxGeometry(.0042, .0045, .011), gold); arm.position.set(sx * .0755, .012, -.030); arm.rotation.y = sx * -.05; pin.position.set(sx * .0735, .012, .012); g.add(arm, pin);
    rim.material.side = pane.material.side = THREE.DoubleSide;
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(.016, .0045, .005), black); bridge.position.set(0, .004, .0345); g.add(bridge); g.traverse((o) => { o.castShadow = true; o.frustumCulled = false; }); const on = new THREE.Group(); on.add(g); g.position.copy(eye); on.visible = false; return on;
}

/** The hearts that follow a blown kiss. Driven only by how far along the kiss is, so both iPads in a race draw the same thing. */
export class Hearts {
  readonly group = new THREE.Group(); private all: THREE.Sprite[] = [];
  constructor() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.translate(64, 60); g.beginPath(); g.moveTo(0, 46); g.bezierCurveTo(-74, -4, -44, -58, 0, -22); g.bezierCurveTo(44, -58, 74, -4, 0, 46); g.fillStyle = '#ff2f63'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#ffd3de'; g.stroke(); g.beginPath(); g.ellipse(-22, -18, 8, 13, .7, 0, 7); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })); s.visible = false; s.renderOrder = 6; this.all.push(s); this.group.add(s); }
  }
  /** `from` is the mouth and `to` the way the kiss goes, both seen from the group. */
  update(k: number, from: THREE.Vector3, to: THREE.Vector3) {
    this.all.forEach((s, i) => {
      const a = (k - .27 - i * .035) / .42; s.visible = k > 0 && a > 0 && a < 1; if (!s.visible) return; const r = Math.sin(i * 12.9) , far = 1.7 * (1 - (1 - a) ** 1.8);
      s.position.copy(from).addScaledVector(to, .12 + far); s.position.y += a * (.12 + .20 * Math.cos(i * 5.1)) + Math.sin(a * 7 + i) * .03; s.position.x += r * a * .55; s.scale.setScalar((.095 + .055 * Math.abs(Math.cos(i * 3.3))) * smooth(0, .18, a) * (1 + a * .7)); s.material.opacity = clamp((1 - a) * 3); s.material.rotation = Math.sin(a * 6 + i * 2) * .3;
    });
  }
}
