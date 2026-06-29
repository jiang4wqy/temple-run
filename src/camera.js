import * as THREE from 'three';
import { headingToVec } from './util.js';

export function createCameraRig(camera) {
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const curLook = new THREE.Vector3(0, 1.5, -10);
  let shakeAmt = 0;

  function setMode() {} // 模式由 update 的入参驱动,这里保留以备扩展

  function update(dt, pos, dir, mode) {
    const f = headingToVec(dir);
    if (mode === 'first') {
      // 眼睛位置,略前于头部,朝前看
      desiredPos.set(pos.x - f.x * 0.1, 2.45, pos.z - f.z * 0.1);
      desiredLook.set(pos.x + f.x * 10, 2.2, pos.z + f.z * 10);
    } else {
      // 身后斜上方
      desiredPos.set(pos.x - f.x * 8.5, 5.2, pos.z - f.z * 8.5);
      desiredLook.set(pos.x + f.x * 6, 1.6, pos.z + f.z * 6);
    }
    const k = Math.min(1, dt * 6); // 缓动系数(帧率无关近似)
    camera.position.lerp(desiredPos, k);
    curLook.lerp(desiredLook, k);

    if (shakeAmt > 0.0001) {
      const s = shakeAmt;
      camera.position.x += (Math.sin(curLook.z * 13.1 + s * 40) ) * s * 0.25;
      camera.position.y += (Math.sin(curLook.x * 9.7 + s * 55)) * s * 0.25;
      shakeAmt = Math.max(0, shakeAmt - dt * 2.2);
    }
    camera.lookAt(curLook);
  }

  function shake(amt) { shakeAmt = Math.max(shakeAmt, amt); }

  return { update, setMode, shake };
}
