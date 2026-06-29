import * as THREE from 'three';

const FACE_KEY = 'templeRun.face';

export function createFaceEditor(applyTexture) {
  function fromDataURL(dataURL) {
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      applyTexture(tex);
    };
    img.onerror = () => console.warn('[faceEditor] 脸图解码失败');
    img.src = dataURL;
  }

  function loadFromStorage() {
    let d = null;
    try { d = localStorage.getItem(FACE_KEY); } catch {}
    if (d) fromDataURL(d);
  }

  function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) { alert('请选择图片文件'); return; }
    if (file.size > 5 * 1024 * 1024) { alert('图片太大,请选 5MB 以内的'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const d = reader.result;
      fromDataURL(d);
      try { localStorage.setItem(FACE_KEY, d); } catch {}
    };
    reader.onerror = () => alert('读取图片失败,请换一张');
    reader.readAsDataURL(file);
  }

  return { loadFromStorage, handleFile };
}
