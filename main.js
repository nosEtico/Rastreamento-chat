
import * as THREE from 'three';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const $ = id => document.getElementById(id);
const video = $('camera');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');

let stream = null;
let landmarker = null;
let running = false;
let cubeVisible = true;
let lastVideoTime = -1;
let lastDetect = 0;
let frames = 0;
let fpsTime = performance.now();
let latestHands = [];
let sensitivity = .65;
let maxHands = 2;
let currentStage = 'INICIALIZANDO';

const connections = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17]
];

const fingerTips = [4,8,12,16,20];
const fingerBases = [2,5,9,13,17];

function toast(message) {
  const el = $('toast');
  if (!el) return;

  el.textContent = message;
  el.classList.add('show');

  setTimeout(() => {
    el.classList.remove('show');
  }, 5000);
}

function describeError(err) {
  let details = '';

  try {
    details = JSON.stringify(
      err,
      Object.getOwnPropertyNames(err)
    );
  } catch {
    details = String(err);
  }

  return [
    'ETAPA: ' + currentStage,
    'TIPO: ' + typeof err,
    'NOME: ' + String(err?.name ?? 'SEM NOME'),
    'MENSAGEM: ' + String(err?.message ?? err),
    'DETALHES: ' + details
  ].join(' | ');
}

function resizeCanvas() {
  const r = canvas.getBoundingClientRect();
  const d = Math.min(devicePixelRatio || 1, 2);

  canvas.width = Math.round(r.width * d);
  canvas.height = Math.round(r.height * d);

  ctx.setTransform(d, 0, 0, d, 0, 0);
}

new ResizeObserver(resizeCanvas).observe(canvas);

async function loadModel() {
  if (landmarker) return;

  currentStage = 'CARREGANDO ARQUIVOS WASM';

  $('statusText').textContent = 'CARREGANDO MODELO';

  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm'
  );

  const options = {
    runningMode: 'VIDEO',
    numHands: maxHands,
    minHandDetectionConfidence: sensitivity,
    minHandPresenceConfidence: sensitivity,
    minTrackingConfidence: .55
  };

  const modelAssetPath =
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  try {
    currentStage = 'INICIALIZANDO MEDIAPIPE GPU';

    landmarker = await HandLandmarker.createFromOptions(vision, {
      ...options,
      baseOptions: {
        modelAssetPath,
        delegate: 'GPU'
      }
    });

  } catch (gpuError) {
    console.warn('Falha na GPU:', gpuError);

    currentStage = 'INICIALIZANDO MEDIAPIPE CPU';

    landmarker = await HandLandmarker.createFromOptions(vision, {
      ...options,
      baseOptions: {
        modelAssetPath,
        delegate: 'CPU'
      }
    });
  }
}

async function start() {
  try {
    currentStage = 'VERIFICANDO CAMERA';

    $('startBtn').disabled = true;
    $('statusText').textContent = 'SOLICITANDO CÂMERA';

    if (!navigator.mediaDevices) {
      throw new Error('navigator.mediaDevices não está disponível');
    }

    if (!navigator.mediaDevices.getUserMedia) {
      throw new Error('getUserMedia não está disponível no WebView');
    }

    currentStage = 'SOLICITANDO PERMISSAO E ABRINDO CAMERA';

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 60 }
      }
    });

    currentStage = 'CONECTANDO VIDEO';

    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    currentStage = 'INICIANDO VIDEO';

    await video.play();

    $('resolution').textContent =
      `${video.videoWidth} × ${video.videoHeight}`;

    currentStage = 'CARREGANDO MEDIAPIPE';

    $('statusText').textContent = 'CARREGANDO MODELO';

    await loadModel();

    currentStage = 'INICIANDO RASTREAMENTO';

    running = true;
    lastVideoTime = -1;
    lastDetect = 0;
    frames = 0;
    fpsTime = performance.now();

    $('placeholder').style.display = 'none';
    $('stopBtn').disabled = false;
    $('cubeBtn').disabled = false;

    $('statusDot').classList.add('active');
    $('statusText').textContent = 'RASTREAMENTO ATIVO';
    $('cameraLabel').textContent = 'CÂMERA CONECTADA';

    toast('Rastreamento iniciado');

    requestAnimationFrame(loop);

  } catch (err) {
    console.error('ERRO COMPLETO HANDVERSE:', err);
    console.error('TIPO:', typeof err);
    console.error('NOME:', err?.name);
    console.error('MENSAGEM:', err?.message);
    console.error('STACK:', err?.stack);

    running = false;

    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
    }

    video.srcObject = null;

    $('startBtn').disabled = false;
    $('stopBtn').disabled = true;
    $('cubeBtn').disabled = true;

    $('statusDot').classList.remove('active');
    $('cameraLabel').textContent = 'CÂMERA DESCONECTADA';

    const details = describeError(err);

    $('statusText').textContent = details;
    toast(details);
  }
}

function stop() {
  running = false;

  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }

  video.srcObject = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  latestHands = [];

  $('placeholder').style.display = 'flex';
  $('startBtn').disabled = false;
  $('stopBtn').disabled = true;
  $('cubeBtn').disabled = true;

  $('statusDot').classList.remove('active');
  $('statusText').textContent = 'SISTEMA EM ESPERA';
  $('cameraLabel').textContent = 'CÂMERA DESCONECTADA';

  $('handCount').textContent = '0 MÃOS DETECTADAS';
  $('hands').innerHTML = '0<span class="unit">/ 2</span>';
  $('landmarks').textContent = '0';
  $('fps').textContent = '—';
  $('latency').innerHTML = '—<span class="unit">ms</span>';
  $('gestureLabel').textContent = 'GESTO: —';
  $('handsBar').style.width = '0%';
  $('latencyBar').style.width = '0%';
  $('fpsBar').style.width = '0%';
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function classify(lm) {
  const extended = [8,12,16,20].map((tip, i) =>
    distance(lm[tip], lm[0]) >
    distance(lm[fingerBases[i]], lm[0]) * 1.18
  );

  const thumb =
    distance(lm[4], lm[5]) >
    distance(lm[3], lm[5]) * 1.12;

  const count =
    extended.filter(Boolean).length + (thumb ? 1 : 0);

  if (count >= 4) return 'MÃO ABERTA';
  if (count === 0) return 'PUNHO FECHADO';

  if (
    extended[0] &&
    !extended[1] &&
    !extended[2] &&
    !extended[3]
  ) return 'INDICADOR';

  if (
    extended[0] &&
    extended[1] &&
    !extended[2] &&
    !extended[3]
  ) return 'DOIS DEDOS';

  return 'GESTO DETECTADO';
}

function draw(results) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;

  ctx.clearRect(0, 0, w, h);

  const hands = results.landmarks || [];
  latestHands = hands;

  hands.forEach((lm, index) => {
    const pts = lm.map(p => ({
      x: (1 - p.x) * w,
      y: p.y * h
    }));

    if ($('mirrorToggle').checked === false) {
      pts.forEach(p => p.x = w - p.x);
    }

    ctx.lineWidth = 2;
    ctx.strokeStyle = index ? '#70e3ff' : '#55b9ff';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 9;

    connections.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
      ctx.stroke();
    });

    ctx.shadowBlur = 0;

    if ($('pointsToggle').checked) {
      pts.forEach((p, i) => {
        ctx.beginPath();

        ctx.arc(
          p.x,
          p.y,
          fingerTips.includes(i) ? 4 : 2.4,
          0,
          Math.PI * 2
        );

        ctx.fillStyle = fingerTips.includes(i)
          ? '#e8fbff'
          : '#62caff';

        ctx.fill();
      });
    }
  });

  $('handCount').textContent =
    `${hands.length} ${hands.length === 1 ? 'MÃO' : 'MÃOS'} DETECTADA${hands.length === 1 ? '' : 'S'}`;

  $('hands').innerHTML =
    `${hands.length}<span class="unit">/ 2</span>`;

  $('landmarks').textContent = hands.length * 21;
  $('handsBar').style.width = `${hands.length * 50}%`;

  if (hands.length) {
    const gesture = classify(hands[0]);

    $('gestureLabel').textContent = `GESTO: ${gesture}`;

    if (cubeVisible) {
      cube.visible = gesture !== 'PUNHO FECHADO';

      if (gesture === 'INDICADOR') {
        cube.position.x = (.5 - hands[0][8].x) * 2.2;
        cube.position.y = (.5 - hands[0][8].y) * 1.5;
      }
    }
  } else {
    $('gestureLabel').textContent = 'GESTO: —';
  }
}

function loop(now) {
  if (!running) return;

  if (
    video.readyState >= 2 &&
    video.currentTime !== lastVideoTime &&
    now - lastDetect > 20
  ) {
    try {
      currentStage = 'DETECTANDO MAOS';

      const t = performance.now();
      const results = landmarker.detectForVideo(video, now);
      const elapsed = performance.now() - t;

      draw(results);

      lastVideoTime = video.currentTime;
      lastDetect = now;
      frames++;

      $('latency').innerHTML =
        `${Math.round(elapsed)}<span class="unit">ms</span>`;

      $('latencyBar').style.width =
        `${Math.min(100, elapsed * 2)}%`;

    } catch (err) {
      console.error('ERRO NO RASTREAMENTO:', err);

      const details = describeError(err);

      $('statusText').textContent = details;
      toast(details);

      stop();
      return;
    }
  }

  if (now - fpsTime >= 1000) {
    $('fps').textContent = frames;

    frames = 0;
    fpsTime = now;

    $('fpsBar').style.width =
      `${Math.min(100, Number($('fps').textContent) / 60 * 100)}%`;
  }

  requestAnimationFrame(loop);
}

$('startBtn').addEventListener('click', start);
$('stopBtn').addEventListener('click', stop);

$('cubeBtn').addEventListener('click', () => {
  cubeVisible = !cubeVisible;
  cube.visible = cubeVisible;

  $('cubeBtn').textContent =
    `CUBO: ${cubeVisible ? 'ATIVO' : 'DESATIVADO'}`;

  toast(
    cubeVisible
      ? 'Objeto 3D ativado'
      : 'Objeto 3D desativado'
  );
});

$('centerBtn').addEventListener('click', () => {
  cube.position.set(0, 0, 0);
  cube.rotation.set(.3, .5, 0);
  toast('Objeto centralizado');
});

$('sensitivity').addEventListener('input', e => {
  $('sensitivityValue').textContent = e.target.value + '%';
  sensitivity = Number(e.target.value) / 100;

  if (landmarker) {
    landmarker.close();
    landmarker = null;
    toast('Reinicie para aplicar a sensibilidade');
  }
});

$('twoHandsToggle').addEventListener('change', e => {
  maxHands = e.target.checked ? 2 : 1;

  if (landmarker) {
    landmarker.close();
    landmarker = null;
    toast('Reinicie para aplicar a alteração');
  }
});

$('themeBtn').addEventListener('click', () => {
  document.body.classList.toggle('light');
});

// CENA THREE.JS

const host = $('threeView');
const scene = new THREE.Scene();

scene.fog = new THREE.Fog(0x081321, 5, 12);

const camera3d = new THREE.PerspectiveCamera(40, 1, .1, 100);
camera3d.position.set(0, 0, 5.2);

const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true
});

renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(host.clientWidth, host.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

host.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0x8acfff, 1.8));

const light = new THREE.PointLight(0x55b9ff, 35);
light.position.set(2, 2, 3);
scene.add(light);

const geometry = new THREE.BoxGeometry(1.05, 1.05, 1.05);

const material = new THREE.MeshStandardMaterial({
  color: 0x2d9fe8,
  metalness: .7,
  roughness: .18,
  wireframe: false,
  transparent: true,
  opacity: .78
});

const cube = new THREE.Mesh(geometry, material);
scene.add(cube);

const edges = new THREE.LineSegments(
  new THREE.EdgesGeometry(geometry),
  new THREE.LineBasicMaterial({ color: 0x9beaff })
);

cube.add(edges);

const ring = new THREE.Mesh(
  new THREE.TorusGeometry(1.02, .008, 8, 100),
  new THREE.MeshBasicMaterial({
    color: 0x4bbcff,
    transparent: true,
    opacity: .55
  })
);

ring.rotation.x = Math.PI / 2.5;
scene.add(ring);

const stars = new THREE.BufferGeometry();
const positions = [];

for (let i = 0; i < 240; i++) {
  positions.push(
    (Math.random() - .5) * 8,
    (Math.random() - .5) * 4,
    (Math.random() - .5) * 3 - 1
  );
}

stars.setAttribute(
  'position',
  new THREE.Float32BufferAttribute(positions, 3)
);

scene.add(
  new THREE.Points(
    stars,
    new THREE.PointsMaterial({
      color: 0x4d9acb,
      size: .018,
      transparent: true,
      opacity: .6
    })
  )
);

function render3d() {
  requestAnimationFrame(render3d);

  cube.rotation.x += .004;
  cube.rotation.y += .007;
  ring.rotation.z += .002;

  renderer.render(scene, camera3d);
}

render3d();

new ResizeObserver(() => {
  const w = host.clientWidth;
  const h = host.clientHeight;

  if (!w || !h) return;

  camera3d.aspect = w / h;
  camera3d.updateProjectionMatrix();
  renderer.setSize(w, h);
}).observe(host);

window.addEventListener('beforeunload', stop);
  
