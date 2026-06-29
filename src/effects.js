import * as THREE from 'three';

export function createEffects(scene) {
  const bursts = [];
  const partMat = new THREE.PointsMaterial({ color: 0xffd24a, size: 0.25, transparent: true, depthWrite: false });
  let shadow = null, shadowTarget = null;

  function coinPickup(x, y, z) {
    const n = 10;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel.push({ x: (i / n - 0.5) * 4, y: 2 + (i % 3), z: ((i * 7) % 5 - 2) });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, partMat.clone());
    scene.add(pts);
    bursts.push({ pts, geo, vel, life: 0.5, max: 0.5 });
  }

  function attachShadow(group) {
    shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.7, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02;
    scene.add(shadow); shadowTarget = group;
  }

  function update(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.life -= dt;
      const arr = b.geo.attributes.position.array;
      for (let j = 0; j < b.vel.length; j++) {
        arr[j * 3] += b.vel[j].x * dt;
        arr[j * 3 + 1] += b.vel[j].y * dt; b.vel[j].y -= 9 * dt;
        arr[j * 3 + 2] += b.vel[j].z * dt;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, b.life / b.max);
      if (b.life <= 0) { scene.remove(b.pts); b.geo.dispose(); b.pts.material.dispose(); bursts.splice(i, 1); }
    }
    if (shadow && shadowTarget) { shadow.position.x = shadowTarget.position.x; shadow.position.z = shadowTarget.position.z; }
  }

  return { coinPickup, update, attachShadow };
}
