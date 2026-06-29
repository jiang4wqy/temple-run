import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

function buildComposer(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.7, 0.4, 0.85, // strength, radius, threshold(只让高亮的金币/火把发光)
  );
  composer.addPass(bloom);
  composer.setSize(window.innerWidth, window.innerHeight);
  return composer;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x6b4a2f);
  scene.fog = new THREE.Fog(0x6b4a2f, 40, 110);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 5, 9);
  camera.lookAt(0, 1.5, -10);

  const hemi = new THREE.HemisphereLight(0xfff0d0, 0x402810, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe6b0, 1.05);
  sun.position.set(6, 16, 4);
  scene.add(sun);

  let composer = null;
  try { composer = buildComposer(renderer, scene, camera); }
  catch (e) { console.warn('[scene] bloom 不可用,回退直渲染', e); composer = null; }

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  function render() {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  return { renderer, scene, camera, render, resize };
}
