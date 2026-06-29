import * as THREE from 'three';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b9e8);
  scene.fog = new THREE.Fog(0x87b9e8, 45, 95);

  const camera = new THREE.PerspectiveCamera(
    60, window.innerWidth / window.innerHeight, 0.1, 300,
  );
  camera.position.set(0, 5, 9);
  camera.lookAt(0, 1.5, -10);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x665544, 0.9);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xfff2d8, 1.1);
  dir.position.set(6, 14, 8);
  scene.add(dir);

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  return { renderer, scene, camera, resize };
}
