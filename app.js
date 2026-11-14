import { FilesetResolver, PoseLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/+esm';

const canvas = document.querySelector('#preview');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const photoInput = document.querySelector('#photo');
const alignButton = document.querySelector('#align');
const downloadButton = document.querySelector('#download');
const statusText = document.querySelector('#status');
const emptyState = document.querySelector('#empty');
const busy = document.querySelector('#busy');
const scaleControl = document.querySelector('#scale');
const xControl = document.querySelector('#offsetX');
const yControl = document.querySelector('#offsetY');
const scaleValue = document.querySelector('#scaleValue');
const xValue = document.querySelector('#xValue');
const yValue = document.querySelector('#yValue');

const photo = new Image();
const garment = new Image();
let garmentCanvas = document.createElement('canvas');
let landmarker = null;
let poseAnchor = null;

garment.src = './assets/麵粉袋做的衣服.jpg';
garment.onload = () => { garmentCanvas = removeLightBackdrop(garment); };

function removeLightBackdrop(source) {
  const work = document.createElement('canvas');
  work.width = source.naturalWidth;
  work.height = source.naturalHeight;
  const workCtx = work.getContext('2d', { willReadFrequently: true });
  workCtx.drawImage(source, 0, 0);
  const pixels = workCtx.getImageData(0, 0, work.width, work.height);
  const { data, width, height } = pixels;
  const corners = [0, width - 1, (height - 1) * width, height * width - 1];
  const bg = [0, 1, 2].map(channel => corners.reduce((sum, i) => sum + data[i * 4 + channel], 0) / corners.length);
  for (let i = 0; i < data.length; i += 4) {
    const d = Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
    if (d < 28) data[i + 3] = 0;
    else if (d < 68) data[i + 3] = Math.round(255 * (d - 28) / 40);
  }
  workCtx.putImageData(pixels, 0, 0);
  return work;
}

async function getLandmarker() {
  if (landmarker) return landmarker;
  statusText.textContent = '首次使用正在載入人體定位模型，請稍候…';
  const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm');
  landmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
      delegate: 'GPU'
    },
    runningMode: 'IMAGE',
    numPoses: 1,
    minPoseDetectionConfidence: 0.35,
    minPosePresenceConfidence: 0.35
  });
  return landmarker;
}

function fitPhoto(source) {
  const maxSide = 2000;
  const ratio = Math.min(1, maxSide / Math.max(source.naturalWidth, source.naturalHeight));
  canvas.width = Math.round(source.naturalWidth * ratio);
  canvas.height = Math.round(source.naturalHeight * ratio);
  poseAnchor = null;
  drawPreview();
  emptyState.hidden = true;
  alignButton.disabled = false;
  downloadButton.disabled = false;
  [scaleControl, xControl, yControl].forEach(control => control.disabled = false);
}

function drawPreview() {
  if (!photo.complete || !photo.naturalWidth) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  if (!garmentCanvas.width || !garmentCanvas.height) return;

  const shoulder = poseAnchor || { x: canvas.width * 0.5, y: canvas.height * 0.32, span: canvas.width * 0.28, angle: 0 };
  const scale = Number(scaleControl.value);
  const garmentWidth = shoulder.span * scale;
  const garmentHeight = garmentWidth * garmentCanvas.height / garmentCanvas.width;
  const xShift = Number(xControl.value) / 100 * canvas.width;
  const yShift = Number(yControl.value) / 100 * canvas.height;
  const centerX = shoulder.x + xShift;
  const topY = shoulder.y - garmentHeight * 0.13 + yShift;
  ctx.save();
  ctx.translate(centerX, topY + garmentHeight / 2);
  ctx.rotate(shoulder.angle);
  ctx.drawImage(garmentCanvas, -garmentWidth / 2, -garmentHeight / 2, garmentWidth, garmentHeight);
  ctx.restore();
}

photoInput.addEventListener('change', () => {
  const file = photoInput.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  photo.onload = () => {
    fitPhoto(photo);
    URL.revokeObjectURL(url);
    statusText.textContent = '照片已載入。按「自動對齊衣服」辨識肩膀位置。';
  };
  photo.onerror = () => {
    URL.revokeObjectURL(url);
    statusText.textContent = '無法讀取這張照片，請重新選擇。';
  };
  photo.src = url;
});

alignButton.addEventListener('click', async () => {
  if (!photo.naturalWidth) return;
  alignButton.disabled = true;
  busy.hidden = false;
  try {
    const detector = await getLandmarker();
    const result = detector.detect(photo);
    const points = result.landmarks?.[0];
    const left = points?.[11];
    const right = points?.[12];
    if (!left || !right || left.visibility < 0.25 || right.visibility < 0.25) {
      statusText.textContent = '沒有清楚辨識到雙肩。請換一張正面、肩膀完整入鏡的照片，或用下方滑桿調整。';
      return;
    }
    const lx = left.x * canvas.width;
    const ly = left.y * canvas.height;
    const rx = right.x * canvas.width;
    const ry = right.y * canvas.height;
    poseAnchor = {
      x: (lx + rx) / 2,
      y: (ly + ry) / 2,
      span: Math.hypot(rx - lx, ry - ly),
      angle: Math.atan2(ry - ly, rx - lx)
    };
    drawPreview();
    statusText.textContent = '已依肩膀位置對齊。你可以再微調衣服大小與位置。';
  } catch (error) {
    console.error(error);
    statusText.textContent = '模型載入失敗。請確認網路連線後重試；也可以先用滑桿調整。';
  } finally {
    alignButton.disabled = false;
    busy.hidden = true;
  }
});

for (const control of [scaleControl, xControl, yControl]) control.addEventListener('input', () => {
  scaleValue.value = Number(scaleControl.value).toFixed(2);
  xValue.value = xControl.value;
  yValue.value = yControl.value;
  drawPreview();
});

downloadButton.addEventListener('click', () => {
  canvas.toBlob(blob => {
    if (!blob) {
      statusText.textContent = '照片匯出失敗，請重新操作。';
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `穿上記憶-${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, 'image/png');
});
