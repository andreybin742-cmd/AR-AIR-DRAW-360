import * as camMod from './camera.js';

const $ = id => document.getElementById(id);
const video = $('video'), stage = $('stage'), cursor = $('cursor');
let scene, tracker, handMod, facing = 'environment', tracking = true, viewing = false, live = false;
let pinched = false, pinchFrames = 0, baseHandSize = 0, depthZ = 0, cursorPosition = null, lastVideoTime = -1, raf = 0, motionEnabled = false;\nlet screenAngle = 0;\nfunction onDeviceOrientation(event) {\n  if (event.alpha == null || event.beta == null || event.gamma == null) return;\n  scene?.setDeviceOrientation(event.alpha, event.beta, event.gamma, screenAngle);\n  motionEnabled = true; badge('motionBadge', true, 'Поворот отслеживается');\n}\nasync function enableMotion() {\n  try {\n    if (!('DeviceOrientationEvent' in window)) throw new Error('Датчик ориентации недоступен в этом браузере.');\n    if (typeof DeviceOrientationEvent.requestPermission === 'function') {\n      const permission = await DeviceOrientationEvent.requestPermission();\n      if (permission !== 'granted') throw new Error('Доступ к датчикам движения не разрешён.');\n    }\n    screenAngle = screen.orientation?.angle ?? (window.orientation || 0);\n    window.addEventListener('deviceorientation', onDeviceOrientation, true);\n    note('Включаю отслеживание поворота телефона…');\n  } catch (error) { badge('motionBadge', false, 'Поворот недоступен'); note(error.message); }\n}
const note = message => { $('msg').textContent = message; $('msg').hidden = !message; };
const fail = error => { console.error('[AR AIR DRAW 360]', error); note(error?.message || String(error)); };
const badge = (id, active, text) => { $(id).classList.toggle('on', active); $(id).textContent = text; };
function releaseStroke() {
  pinched = false; pinchFrames = 0; baseHandSize = 0; depthZ = 0; cursorPosition = null;
  scene?.end(); cursor.hidden = true; cursor.classList.remove('on');
  badge('pinchBadge', false, 'Пальцы разомкнуты');
}
function lostHand() { releaseStroke(); badge('handBadge', false, 'Рука не найдена'); }
async function openCamera() {
  await camMod.startCamera(video, facing);
  video.classList.toggle('mirror', facing === 'user'); lastVideoTime = -1; live = true; $('start').hidden = true;
}
$('startBtn').addEventListener('click', async () => {
  const button = $('startBtn'); button.disabled = true; note('');
  try {
    await openCamera();
    note('Камера работает. Загружаю распознавание руки…');
    handMod ??= await import('./hand.js');
    tracker ??= await handMod.createHandTracker();
    note('Готово. Покажите руку камере.');
    setTimeout(() => { if ($('msg').textContent.startsWith('Готово.')) note(''); }, 2200);
  } catch (error) { fail(error); $('start').hidden = false; }
  finally { button.disabled = false; }
});
function detectHand() {
  if (!tracker || !live || viewing || !tracking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  if (video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  const landmarks = tracker.detectForVideo(video, performance.now())?.landmarks?.[0];
  if (!landmarks) return lostHand();
  badge('handBadge', true, 'Рука найдена');
  const w = stage.clientWidth, h = stage.clientHeight;
  const hand = handMod.readHand(landmarks, video.videoWidth, video.videoHeight);
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
  let x = hand.x * scale + (w - video.videoWidth * scale) / 2;
  const y = hand.y * scale + (h - video.videoHeight * scale) / 2;
  if (facing === 'user') x = w - x;
  const next = { x, y };
  cursorPosition = cursorPosition
    ? { x: cursorPosition.x + (x - cursorPosition.x) * .55, y: cursorPosition.y + (y - cursorPosition.y) * .55 }
    : next;
  cursor.hidden = false; cursor.style.left = cursorPosition.x + 'px'; cursor.style.top = cursorPosition.y + 'px';
  const wantsPinch = hand.pinch < (pinched ? .48 : .28);
  pinchFrames = wantsPinch === pinched ? 0 : pinchFrames + 1;
  if (pinchFrames >= 2) {
    pinched = wantsPinch; pinchFrames = 0;
    if (pinched) { baseHandSize = hand.size; depthZ = 0; cursorPosition = next; }
    else { baseHandSize = 0; depthZ = 0; scene.end(); }
  }
  cursor.classList.toggle('on', pinched);
  badge('pinchBadge', pinched, pinched ? 'Рисую' : 'Пальцы разомкнуты');
  const depth = Number($('depth').value);
  const target = baseHandSize && depth > 0 ? Math.max(-2, Math.min(2, (hand.size / baseHandSize - 1) * depth * .45)) : 0;
  depthZ += (target - depthZ) * .18;
  if (pinched) scene.addPoint(cursorPosition.x, cursorPosition.y, depthZ, $('color').value, Number($('width').value) * .012);
}
function setMode(view) {
  if (!scene) return;
  releaseStroke(); viewing = view; scene.view(view);
  video.style.visibility = view ? 'hidden' : 'visible';
  $('start').hidden = view || live;
  $('modeView').classList.toggle('on', view); $('modeDraw').classList.toggle('on', !view);
}
function download(blob, filename) {
  if (!blob || !blob.size) throw new Error('Не удалось сформировать файл. Попробуйте ещё раз.');
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function saveAs(type) {
  return async () => {
    try {
      if (!scene?.count()) return note('Сначала нарисуйте что-нибудь.');
      releaseStroke(); download(await scene[type](), 'air-draw.' + type); note('Файл air-draw.' + type + ' подготовлен.');
    } catch (error) { fail(error); }
  };
}
$('modeDraw').addEventListener('click', () => setMode(false));
$('modeView').addEventListener('click', () => setMode(true));
$('turn').addEventListener('click', () => { releaseStroke(); scene?.turn(); });
$('undo').addEventListener('click', () => { releaseStroke(); scene?.undo(); });
$('clear').addEventListener('click', () => { releaseStroke(); scene?.clear(); });
$('png').addEventListener('click', saveAs('png'));
$('glb').addEventListener('click', saveAs('glb'));
$('flip').addEventListener('click', async () => {
  if (!live) return note('Сначала включите камеру.');
  const button = $('flip'), oldFacing = facing; button.disabled = true;
  facing = facing === 'user' ? 'environment' : 'user'; lostHand();
  try { await openCamera(); note('Камера переключена.'); setTimeout(() => note(''), 1600); }
  catch (error) { facing = oldFacing; live = false; $('start').hidden = false; fail(error); }
  finally { button.disabled = false; }
});
$('track').addEventListener('click', () => {
  tracking = !tracking; $('track').textContent = 'Рука: ' + (tracking ? 'вкл' : 'выкл');
  if (!tracking) lostHand();
});
$('msg').addEventListener('click', () => note(''));
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseStroke(); });
window.addEventListener('pagehide', () => { cancelAnimationFrame(raf); window.removeEventListener('deviceorientation', onDeviceOrientation, true); camMod?.stopCamera(video); });\nwindow.addEventListener('orientationchange', () => { screenAngle = screen.orientation?.angle ?? (window.orientation || 0); });
try {
  scene = (await import('./scene.js')).createScene($('canvasHost'));
  let errors = 0;
  const loop = () => {
    try { detectHand(); errors = 0; }
    catch (error) {
      console.error('Ошибка обработки кадра:', error);
      if (++errors >= 5) { fail(new Error('Ошибка распознавания руки. Попробуйте выключить и снова включить камеру.')); tracking = false; $('track').textContent = 'Рука: выкл'; lostHand(); }
    }
    scene.render(); raf = requestAnimationFrame(loop);
  };
  loop();
} catch (error) { fail(new Error('Не удалось запустить 3D-сцену: ' + error.message)); }
