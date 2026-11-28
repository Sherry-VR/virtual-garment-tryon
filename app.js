const canvas = document.querySelector('#preview');
const ctx = canvas.getContext('2d');
const photoInput = document.querySelector('#photo');
const downloadButton = document.querySelector('#download');
const resetButton = document.querySelector('#reset');
const statusText = document.querySelector('#status');
const emptyState = document.querySelector('#empty');
const scaleControl = document.querySelector('#scale');
const xControl = document.querySelector('#offsetX');
const yControl = document.querySelector('#offsetY');
const scaleValue = document.querySelector('#scaleValue');
const xValue = document.querySelector('#xValue');
const yValue = document.querySelector('#yValue');

const photo = new Image();
const garment = new Image();
let hasPhoto = false;
let dragging = false;
let previousPointer = null;

// 請將去背 PNG 放在 assets 資料夾，並使用此檔名。
garment.src = './assets/flour-sack-shirt.png';
garment.onload = drawPreview;

function updateSliderReadouts() {
  scaleValue.value = Number(scaleControl.value).toFixed(2);
  xValue.value = xControl.value;
  yValue.value = yControl.value;
}

function fitPhoto(source) {
  const maxSide = 2000;
  const ratio = Math.min(1, maxSide / Math.max(source.naturalWidth, source.naturalHeight));
  canvas.width = Math.round(source.naturalWidth * ratio);
  canvas.height = Math.round(source.naturalHeight * ratio);
  hasPhoto = true;
  emptyState.hidden = true;
  downloadButton.disabled = false;
  resetButton.disabled = false;
  [scaleControl, xControl, yControl].forEach(control => control.disabled = false);
  updateSliderReadouts();
  drawPreview();
}

function drawPreview() {
  if (!hasPhoto || !photo.complete || !photo.naturalWidth) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  if (!garment.complete || !garment.naturalWidth) return;

  // 以照片寬度估算衣服大小；參觀者可再用滑桿或直接拖曳調整。
  const garmentWidth = canvas.width * Number(scaleControl.value) / 3.57;
  const garmentHeight = garmentWidth * garment.naturalHeight / garment.naturalWidth;
  const centerX = canvas.width * (0.5 + Number(xControl.value) / 100);
  const topY = canvas.height * (0.32 + Number(yControl.value) / 100) - garmentHeight * 0.13;

  ctx.save();
  // 輕微投影增加衣服與照片的層次；衣服本身的布紋與皺褶仍由 PNG 提供。
  ctx.shadowColor = 'rgba(35, 27, 18, 0.18)';
  ctx.shadowBlur = Math.max(3, garmentWidth * 0.012);
  ctx.shadowOffsetY = Math.max(2, garmentWidth * 0.006);
  ctx.drawImage(garment, centerX - garmentWidth / 2, topY, garmentWidth, garmentHeight);
  ctx.restore();
}

photoInput.addEventListener('change', () => {
  const file = photoInput.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  photo.onload = () => {
    fitPhoto(photo);
    URL.revokeObjectURL(url);
    statusText.textContent = '照片已載入。可拖曳衣服，或使用下方滑桿調整大小與位置。';
  };
  photo.onerror = () => {
    URL.revokeObjectURL(url);
    statusText.textContent = '無法讀取這張照片，請重新選擇。';
  };
  photo.src = url;
});

for (const control of [scaleControl, xControl, yControl]) {
  control.addEventListener('input', () => {
    updateSliderReadouts();
    drawPreview();
  });
}

resetButton.addEventListener('click', () => {
  scaleControl.value = '2.7';
  xControl.value = '0';
  yControl.value = '0';
  updateSliderReadouts();
  drawPreview();
  statusText.textContent = '衣服位置已重設。';
});

// 可直接在照片上拖曳衣服；範圍仍受滑桿設定的上下限控制。
canvas.addEventListener('pointerdown', event => {
  if (!hasPhoto || !garment.complete || !garment.naturalWidth) return;
  const rect = canvas.getBoundingClientRect();
  const garmentWidth = canvas.width * Number(scaleControl.value) / 3.57;
  const garmentHeight = garmentWidth * garment.naturalHeight / garment.naturalWidth;
  const centerX = canvas.width * (0.5 + Number(xControl.value) / 100);
  const topY = canvas.height * (0.32 + Number(yControl.value) / 100) - garmentHeight * 0.13;
  const pointerX = (event.clientX - rect.left) * canvas.width / rect.width;
  const pointerY = (event.clientY - rect.top) * canvas.height / rect.height;
  if (pointerX < centerX - garmentWidth / 2 || pointerX > centerX + garmentWidth / 2 || pointerY < topY || pointerY > topY + garmentHeight) return;

  dragging = true;
  previousPointer = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  canvas.style.cursor = 'grabbing';
  event.preventDefault();
});

canvas.addEventListener('pointermove', event => {
  if (!dragging || !previousPointer) return;
  const rect = canvas.getBoundingClientRect();
  const dx = event.clientX - previousPointer.x;
  const dy = event.clientY - previousPointer.y;
  xControl.value = String(Math.max(-40, Math.min(40, Number(xControl.value) + dx / rect.width * 100)));
  yControl.value = String(Math.max(-40, Math.min(40, Number(yControl.value) + dy / rect.height * 100)));
  previousPointer = { x: event.clientX, y: event.clientY };
  updateSliderReadouts();
  drawPreview();
});

function stopDragging() {
  dragging = false;
  previousPointer = null;
  canvas.style.cursor = 'grab';
}
canvas.addEventListener('pointerup', stopDragging);
canvas.addEventListener('pointercancel', stopDragging);

downloadButton.addEventListener('click', () => {
  if (!hasPhoto) return;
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
