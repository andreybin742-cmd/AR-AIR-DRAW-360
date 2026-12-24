import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js';
import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm';

const $=id=>document.getElementById(id);
const stage=$('stage'),video=$('video');
let scene,camera,renderer,orbit,handLandmarker,stream,viewMode=false,drawing=false,lastPoint=null,currentPoints=[],lines=[],lastVideoTime=-1;
const materialColor=()=>new THREE.Color($('color').value);
function init3D(){
 scene=new THREE.Scene();scene.background=new THREE.Color('#0d0d1c');
 camera=new THREE.PerspectiveCamera(45,stage.clientWidth/stage.clientHeight,.01,100);camera.position.set(0,0,8);
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(stage.clientWidth,stage.clientHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;stage.prepend(renderer.domElement);
 scene.add(new THREE.AmbientLight(0xffffff,1.8));const light=new THREE.PointLight(0xa78bfa,30);light.position.set(3,4,5);scene.add(light);
 const grid=new THREE.GridHelper(12,24,0x39345d,0x211f38);grid.position.y=-2.2;scene.add(grid);
 orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.enabled=false;
 const resize=()=>{const w=stage.clientWidth,h=stage.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)};
 new ResizeObserver(resize).observe(stage);
 function animate(){requestAnimationFrame(animate);orbit.update();renderer.render(scene,camera)}animate();
}
function addStroke(points,color,width){
 if(points.length<2)return;
 const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
 const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,Math.max(24,points.length*5),width,8,false),new THREE.MeshStandardMaterial({color,roughness:.3,metalness:.15,emissive:color,emissiveIntensity:.12}));
 scene.add(mesh);lines.push({mesh,points:points.map(p=>[...p]),color,width});
}
function finishStroke(){if(currentPoints.length>1)addStroke(currentPoints,$('color').value,Number($('thickness').value));currentPoints=[];drawing=false;lastPoint=null;updateButtons()}
function updateButtons(){const has=lines.length>0;$('undoBtn').disabled=!has;$('clearBtn').disabled=!has;$('saveBtn').disabled=!has}
function landmarkPoint(p){return [-(p.x-.5)*5,(.5-p.y)*3.2,THREE.MathUtils.clamp(-p.z*2,-.8,.8)]}
function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function processHands(){
 if(!handLandmarker||video.readyState<2)return;
 if(video.currentTime===lastVideoTime)return;lastVideoTime=video.currentTime;
 const result=handLandmarker.detectForVideo(video,performance.now());
 const hand=result.landmarks?.[0];
 if(!hand){if(drawing)finishStroke();$('camBadge').textContent='HAND NOT FOUND';return}
 $('camBadge').textContent='HAND TRACKING ACTIVE';
 const pinching=distance(hand[4],hand[8])<.105;
 if(!viewMode&&pinching){
  const point=landmarkPoint(hand[8]);
  if(!drawing){drawing=true;currentPoints=[point]}else if(!lastPoint||new THREE.Vector3(...lastPoint).distanceTo(new THREE.Vector3(...point))>.025)currentPoints.push(point);
  lastPoint=point;
 }else if(drawing)finishStroke();
}
async function start(){
 $('startBtn').disabled=true;$('status').textContent='ПРОВЕРКА КАМЕРЫ…';
 try{
  if(!window.isSecureContext)throw new Error('Соединение не защищено. Открой сайт по HTTPS.');
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('Браузер не предоставляет доступ к камере. Открой сайт в Safari или Chrome.');
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:640},height:{ideal:480}},audio:false});
  video.srcObject=stream;video.muted=true;video.playsInline=true;video.style.display='block';
  await video.play();
  $('status').textContent='КАМЕРА РАБОТАЕТ · ЗАГРУЗКА РАСПОЗНАВАНИЯ…';$('camBadge').textContent='VIDEO ACTIVE';
  const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm');
  const model='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  try{handLandmarker=await HandLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:model,delegate:'GPU'},runningMode:'VIDEO',numHands:1});}
  catch(gpuError){console.warn('GPU delegate failed; trying CPU',gpuError);handLandmarker=await HandLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:model,delegate:'CPU'},runningMode:'VIDEO',numHands:1});}
  $('status').textContent='КАМЕРА И РАСПОЗНАВАНИЕ АКТИВНЫ';$('camBadge').textContent='HAND TRACKING ACTIVE';$('startBtn').textContent='Камера включена';$('viewBtn').disabled=false;
  $('stageHint').style.display='none';$('modeLabel').textContent='AIR DRAW MODE';
  const loop=()=>{if(video.srcObject){try{processHands()}catch(err){console.error(err);$('camBadge').textContent='TRACKING ERROR'}requestAnimationFrame(loop)}};loop();
 }catch(e){console.error(e);$('status').textContent='ОШИБКА: '+(e.name||'START')+' — '+e.message;$('camBadge').textContent='CAMERA ERROR';$('startBtn').disabled=false;$('startBtn').textContent='Повторить запуск';alert('AR AIR DRAW 360: '+(e.name||'Ошибка')+'\n'+e.message+'\n\nПроверь разрешение камеры для этого сайта.');}
}
$('startBtn').addEventListener('click',start);
$('viewBtn').addEventListener('click',()=>{viewMode=!viewMode;if(drawing)finishStroke();orbit.enabled=viewMode;$('viewBtn').textContent=viewMode?'Вернуться к рисованию':'Режим осмотра 3D';$('modeLabel').textContent=viewMode?'3D VIEW MODE':'AIR DRAW MODE';$('camBadge').textContent=viewMode?'DRAG TO ROTATE':'PINCH TO DRAW'});
$('undoBtn').addEventListener('click',()=>{const item=lines.pop();if(item)scene.remove(item.mesh);updateButtons()});
$('clearBtn').addEventListener('click',()=>{for(const item of lines)scene.remove(item.mesh);lines=[];finishStroke();updateButtons()});
$('color').addEventListener('input',()=>{});
$('thickness').addEventListener('input',e=>$('thicknessValue').textContent=Number(e.target.value).toFixed(3));
$('saveBtn').addEventListener('click',()=>{const data={app:'AR AIR DRAW 360',createdAt:new Date().toISOString(),note:'Depth is estimated from a single RGB camera; this is not metric AR tracking.',strokes:lines.map(({points,color,width})=>({points,color,width}))};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='ar-air-draw-360-scene.json';a.click();URL.revokeObjectURL(url)});
init3D();