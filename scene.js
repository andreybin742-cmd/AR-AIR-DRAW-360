import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export function createScene(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0); host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), art = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(50, 1, .1, 100);
  scene.add(art, new THREE.HemisphereLight(0xffffff, 0x443388, 2.2));
  const light = new THREE.DirectionalLight(0xffffff, 1.4); light.position.set(2, 3, 4); scene.add(light);
  const controls = new OrbitControls(camera, renderer.domElement);\n  let deviceOrientationActive = false;\n  const deviceEuler = new THREE.Euler();\n  const deviceQuaternion = new THREE.Quaternion();\n  const screenQuaternion = new THREE.Quaternion();\n  const initialSensorQuaternion = new THREE.Quaternion();\n  const initialCameraQuaternion = new THREE.Quaternion();\n  let orientationCalibrated = false;\n  const cameraCorrection = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);\n  const zAxis = new THREE.Vector3(0, 0, 1);
  controls.enableDamping = true; controls.dampingFactor = .08; controls.enabled = false;
  const home = () => { camera.position.set(0, 0, 6); controls.target.set(0, 0, 0); controls.update(); };
  home();
  new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }).observe(host);
  let active = null;
  const ball = (r, material, point) => { const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), material); mesh.position.copy(point); return mesh; };
  function dispose(group) {
    group.traverse(object => {
      object.geometry?.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
    });
  }
  function grow(stroke, required) {
    if (required <= stroke.capacity) return;
    let capacity = stroke.capacity; while (capacity < required) capacity *= 2;
    const next = new Float32Array(capacity * 3); next.set(stroke.positions.subarray(0, stroke.length * 3));
    stroke.positions = next; stroke.capacity = capacity;
    stroke.geometry.setAttribute('position', new THREE.BufferAttribute(next, 3).setUsage(THREE.DynamicDrawUsage));
  }
  function finish() {
    if (!active) return;
    const stroke = active; active = null;
    stroke.group.remove(stroke.preview); stroke.geometry.dispose(); stroke.previewMaterial.dispose();
    const points = stroke.points;
    if (points.length === 1) { stroke.group.add(ball(stroke.radius, stroke.material, points[0])); return; }
    const curve = new THREE.CatmullRomCurve3(points);
    stroke.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(12, Math.min(1200, points.length * 3)), stroke.radius, 8, false), stroke.material));
    stroke.group.add(ball(stroke.radius, stroke.material, points[0]));
    stroke.group.add(ball(stroke.radius, stroke.material, points[points.length - 1]));
  }
  return {
    setDeviceOrientation(alpha, beta, gamma, angle = 0) {\n      if (controls.enabled) return;\n      deviceEuler.set(THREE.MathUtils.degToRad(beta), THREE.MathUtils.degToRad(alpha), -THREE.MathUtils.degToRad(gamma), 'YXZ');\n      deviceQuaternion.setFromEuler(deviceEuler);\n      screenQuaternion.setFromAxisAngle(zAxis, -THREE.MathUtils.degToRad(angle));\n      deviceQuaternion.multiply(screenQuaternion).multiply(cameraCorrection);\n      if (!orientationCalibrated) {\n        initialSensorQuaternion.copy(deviceQuaternion);\n        initialCameraQuaternion.copy(camera.quaternion);\n        orientationCalibrated = true;\n      }\n      const delta = initialSensorQuaternion.clone().invert().multiply(deviceQuaternion);\n      camera.quaternion.copy(initialCameraQuaternion).multiply(delta);\n      deviceOrientationActive = true;\n    },\n    addPoint(x, y, z, color, radius) {
      const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
      const ndc = new THREE.Vector3(x / w * 2 - 1, 1 - y / h * 2, .5).unproject(camera);
      const direction = ndc.sub(camera.position).normalize(); if (Math.abs(direction.z) < 1e-5) return;
      const world = camera.position.clone().addScaledVector(direction, (z - camera.position.z) / direction.z);
      art.updateMatrixWorld(true); const point = art.worldToLocal(world);
      if (!active) {
        const material = new THREE.MeshStandardMaterial({ color, roughness: .38, metalness: .08 });
        const group = new THREE.Group(), positions = new Float32Array(256 * 3), geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)); geometry.setDrawRange(0, 0);
        const previewMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: .95 });
        const preview = new THREE.Line(geometry, previewMaterial); preview.frustumCulled = false; group.add(preview); art.add(group);
        active = { points: [], group, material, previewMaterial, preview, geometry, positions, capacity: 256, length: 0, radius };
      }
      const s = active;
      if (s.points.length && s.points[s.points.length - 1].distanceTo(point) < .025) return;
      s.points.push(point); grow(s, s.points.length);
      const i = s.length * 3; s.positions[i] = point.x; s.positions[i + 1] = point.y; s.positions[i + 2] = point.z; s.length++;
      s.geometry.attributes.position.needsUpdate = true; s.geometry.setDrawRange(0, s.length);
    },
    end() { finish(); },
    undo() {
      finish(); const last = art.children[art.children.length - 1]; if (!last) return;
      art.remove(last); dispose(last);
    },
    clear() {
      finish();
      while (art.children.length) { const item = art.children[art.children.length - 1]; art.remove(item); dispose(item); }
      art.rotation.set(0, 0, 0); if (!deviceOrientationActive) home();
    },
    turn() { finish(); art.rotation.y += Math.PI / 4; },
    view(enabled) { finish(); controls.enabled = enabled; if (!enabled && !deviceOrientationActive) home(); },
    render() { controls.update(); renderer.render(scene, camera); },
    count() { return art.children.length; },
    async png() {
      finish(); renderer.render(scene, camera);
      return new Promise((resolve, reject) => renderer.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error('Браузер не смог создать PNG.')), 'image/png'));
    },
    async glb() {
      finish();
      return new Promise((resolve, reject) => new GLTFExporter().parse(art, result => resolve(new Blob([result], { type: 'model/gltf-binary' })), reject, { binary: true }));
    }
  };
}
