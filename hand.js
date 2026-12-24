const BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
function withTimeout(promise, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label + ': превышено время ожидания')), 45000))
  ]).catch(error => { throw new Error('Не загрузилось: ' + label + '. Проверьте интернет и обновите страницу. (' + error.message + ')'); });
}
export async function createHandTracker() {
  const vision = await withTimeout(import(BASE + '/vision_bundle.mjs'), 'библиотека MediaPipe');
  const files = await withTimeout(vision.FilesetResolver.forVisionTasks(BASE + '/wasm'), 'WASM');
  const create = delegate => vision.HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numHands: 1
  });
  return withTimeout(create('GPU').catch(() => create('CPU')), 'модель руки');
}
export function readHand(points, width, height) {
  const p = points.map(point => ({ x: point.x * width, y: point.y * height }));
  const distance = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y);
  const size = Math.max(distance(0, 9), distance(5, 17) * 1.35) || 1;
  return { x: (p[4].x + p[8].x) / 2, y: (p[4].y + p[8].y) / 2, pinch: distance(4, 8) / size, size };
}
