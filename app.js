import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// 換衣服時優先用相同檔名覆蓋 assets/Garment_1_3D.glb。
// 若新模型骨骼命名不同，請只修改此處 bones 對照表。
const CONFIG = {
  modelUrl: './assets/Garment_1_3D.glb',
  worldHeight: 2.4,
  targetWidthToShoulders: 1.78,
  targetHeightToTorso: 1.12,
  modelYaw: 0,
  minimumVisibility: 0.45,
  bones: {
    leftClavicle: 'Bip001 L Clavicle',
    leftUpperArm: 'Bip001 L UpperArm',
    leftForearm: 'Bip001 L Forearm',
    leftHand: 'Bip001 L Hand',
    rightClavicle: 'Bip001 R Clavicle',
    rightUpperArm: 'Bip001 R UpperArm',
    rightForearm: 'Bip001 R Forearm',
    rightHand: 'Bip001 R Hand'
  }
};

const stage = document.querySelector('#stage');
const video = document.querySelector('#camera');
const rendererCanvas = document.querySelector('#threeCanvas');
const capturedImage = document.querySelector('#capturedImage');
const guide = document.querySelector('#guide');
const loadingLabel = document.querySelector('#loading');
const trackingBadge = document.querySelector('#trackingBadge');
const startButton = document.querySelector('#startCamera');
const stopCameraButton = document.querySelector('#stopCamera');
const captureButton = document.querySelector('#capture');
const retakeButton = document.querySelector('#retake');
const downloadButton = document.querySelector('#download');
const resetButton = document.querySelector('#reset');
const cameraFacing = document.querySelector('#cameraFacing');
const statusText = document.querySelector('#status');
const scaleControl = document.querySelector('#scale');
const xControl = document.querySelector('#offsetX');
const yControl = document.querySelector('#offsetY');
const scaleValue = document.querySelector('#scaleValue');
const xValue = document.querySelector('#xValue');
const yValue = document.querySelector('#yValue');

const scene = new THREE.Scene();
const camera3d = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
camera3d.position.set(0, 0, 5);
camera3d.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({
  canvas: rendererCanvas,
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

scene.add(new THREE.HemisphereLight(0xffffff, 0x877861, 2.1));
const keyLight = new THREE.DirectionalLight(0xfff3dc, 2.2);
keyLight.position.set(-1.5, 2.5, 4);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xdce9ff, 0.8);
fillLight.position.set(2, 0.5, 2);
scene.add(fillLight);

const garmentAnchor = new THREE.Group();
scene.add(garmentAnchor);

let garmentScene = null;
let garmentBounds = null;
let garmentReady = false;
let poseLandmarker = null;
let cameraStream = null;
let cameraReady = false;
let poseLoading = false;
let cameraSession = 0;
let trackedPose = null;
let isCaptured = false;
let capturedBlobUrl = null;
let lastVideoTime = -1;
let lastPoseStatus = '';
const bones = {};
const originalBoneQuaternions = new Map();

function say(message) {
  statusText.textContent = message;
}

function setTrackingBadge(message, state = '') {
  if (trackingBadge.textContent === message && trackingBadge.className === `tracking-badge ${state}`) return;
  trackingBadge.textContent = message;
  trackingBadge.className = `tracking-badge ${state}`;
}

function updateReadouts() {
  scaleValue.value = Number(scaleControl.value).toFixed(2);
  xValue.value = xControl.value;
  yValue.value = yControl.value;
}

function resizeScene() {
  const width = Math.max(1, stage.clientWidth);
  const height = Math.max(1, stage.clientHeight);
  const halfHeight = CONFIG.worldHeight / 2;
  const halfWidth = halfHeight * width / height;
  camera3d.left = -halfWidth;
  camera3d.right = halfWidth;
  camera3d.top = halfHeight;
  camera3d.bottom = -halfHeight;
  camera3d.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  if (garmentReady && trackedPose) fitGarment(trackedPose);
}

new ResizeObserver(resizeScene).observe(stage);
window.addEventListener('resize', resizeScene);

function loadGarment() {
  loadingLabel.hidden = false;
  new GLTFLoader().load(CONFIG.modelUrl, gltf => {
    garmentScene = gltf.scene;
    garmentScene.updateMatrixWorld(true);

    const originalBounds = new THREE.Box3().setFromObject(garmentScene);
    const center = originalBounds.getCenter(new THREE.Vector3());
    garmentBounds = originalBounds.getSize(new THREE.Vector3());
    garmentScene.position.sub(center);

    garmentScene.traverse(object => {
      if (object.isMesh) {
        object.frustumCulled = false;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!material) continue;
          material.side = THREE.DoubleSide;
          material.needsUpdate = true;
        }
      }
    });

    garmentAnchor.add(garmentScene);
    garmentAnchor.rotation.y = CONFIG.modelYaw;
    garmentAnchor.updateMatrixWorld(true);

    // Some FBX-to-GLB exporters expose skin joints through the mesh skeleton
    // even when their object hierarchy differs. Search both the scene and skins.
    const boneCandidates = new Map();
    garmentScene.traverse(object => {
      if (object.isBone && object.name) boneCandidates.set(object.name, object);
      if (object.isSkinnedMesh && object.skeleton) {
        for (const bone of object.skeleton.bones) {
          if (bone?.name) boneCandidates.set(bone.name, bone);
        }
      }
    });
    const normalizeBoneName = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedBoneCandidates = new Map(
      [...boneCandidates].map(([name, bone]) => [normalizeBoneName(name), bone])
    );
    const missingBoneNames = [];

    for (const [key, name] of Object.entries(CONFIG.bones)) {
      const bone = garmentScene.getObjectByName(name)
        || boneCandidates.get(name)
        || normalizedBoneCandidates.get(normalizeBoneName(name));
      if (bone) {
        bones[key] = bone;
        originalBoneQuaternions.set(bone, bone.quaternion.clone());
      } else missingBoneNames.push(name);
    }

    garmentReady = true;
    loadingLabel.hidden = true;
    startButton.disabled = false;
    startButton.textContent = '啟動相機';
    updateControlState();
    const foundBoneCount = Object.keys(bones).length;
    const expectedBoneCount = Object.keys(CONFIG.bones).length;
    if (foundBoneCount === expectedBoneCount) {
      say('3D 衣服與 8 個手臂骨骼均已載入。啟動相機後，請讓雙肩、手臂與腰部入鏡。');
    } else {
      const missingNames = missingBoneNames.join('、');
      say(`3D 衣服已載入；手臂骨骼找到 ${foundBoneCount}/${expectedBoneCount} 個。未找到：${missingNames}。衣身仍可試穿，但缺少的袖子骨骼不會跟隨手臂。`);
      console.warn('Garment arm bones not found:', { found: [...boneCandidates.keys()], missing: missingBoneNames });
    }
    resizeScene();
  }, undefined, error => {
    loadingLabel.hidden = true;
    startButton.disabled = true;
    say('無法載入 3D 衣服。請確認 assets/Garment_1_3D.glb 已上傳至 GitHub。');
    console.error('GLB load failed:', error);
  });
}

function updateControlState() {
  const enabled = cameraReady && Boolean(poseLandmarker) && !isCaptured;
  [scaleControl, xControl, yControl, resetButton].forEach(control => { control.disabled = !enabled; });
  captureButton.disabled = !enabled || !trackedPose;
  downloadButton.disabled = !isCaptured;
}

function videoCropForStage() {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  const stageAspect = stage.clientWidth / stage.clientHeight;
  const sourceAspect = sourceWidth / sourceHeight;
  if (sourceAspect > stageAspect) {
    const cropWidth = sourceHeight * stageAspect;
    return { x: (sourceWidth - cropWidth) / 2, y: 0, width: cropWidth, height: sourceHeight };
  }
  const cropHeight = sourceWidth / stageAspect;
  return { x: 0, y: (sourceHeight - cropHeight) / 2, width: sourceWidth, height: cropHeight };
}

function stagePoint(landmark) {
  if (!landmark || (landmark.visibility ?? 1) < CONFIG.minimumVisibility) return null;
  const crop = videoCropForStage();
  const x = (landmark.x * video.videoWidth - crop.x) / crop.width;
  const y = (landmark.y * video.videoHeight - crop.y) / crop.height;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, visibility: landmark.visibility ?? 1 };
}

function stageToWorld(point) {
  return new THREE.Vector3(
    camera3d.left + point.x * (camera3d.right - camera3d.left),
    camera3d.top - point.y * (camera3d.top - camera3d.bottom),
    0
  );
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function fitGarment(pose) {
  if (!garmentReady || !garmentBounds || !pose?.leftShoulder || !pose?.rightShoulder) return;

  const leftShoulder = stageToWorld(pose.leftShoulder);
  const rightShoulder = stageToWorld(pose.rightShoulder);
  const shoulderMid = leftShoulder.clone().add(rightShoulder).multiplyScalar(0.5);
  const shoulderWidth = leftShoulder.distanceTo(rightShoulder);
  if (shoulderWidth < 0.05) return;

  const hipMid = pose.leftHip && pose.rightHip
    ? stageToWorld(midpoint(pose.leftHip, pose.rightHip))
    : shoulderMid.clone().add(new THREE.Vector3(0, -shoulderWidth * 1.05, 0));
  const torsoLength = Math.max(shoulderWidth * 0.75, shoulderMid.distanceTo(hipMid));
  const userScale = Number(scaleControl.value);
  const scaleX = shoulderWidth * CONFIG.targetWidthToShoulders * userScale / Math.max(garmentBounds.x, 0.001);
  const scaleY = torsoLength * CONFIG.targetHeightToTorso * userScale / Math.max(garmentBounds.y, 0.001);

  garmentAnchor.scale.set(scaleX, scaleY, Math.sqrt(scaleX * scaleY));
  const xOffset = Number(xControl.value) / 100 * (camera3d.right - camera3d.left);
  const yOffset = Number(yControl.value) / 100 * (camera3d.top - camera3d.bottom);
  const topOfGarment = shoulderMid.y + shoulderWidth * 0.025;
  garmentAnchor.position.set(shoulderMid.x + xOffset, topOfGarment - garmentBounds.y * scaleY / 2 + yOffset, 0);

  // 只依肩線傾斜旋轉衣服，避免身體偏轉時衣服突然翻轉。
  const leftToRight = leftShoulder.x < rightShoulder.x
    ? rightShoulder.clone().sub(leftShoulder)
    : leftShoulder.clone().sub(rightShoulder);
  garmentAnchor.rotation.z = Math.atan2(leftToRight.y, leftToRight.x);
  garmentAnchor.rotation.y = CONFIG.modelYaw;
  garmentAnchor.updateMatrixWorld(true);

  driveArms(pose);
}

function alignBoneToLandmarks(bone, child, start, end) {
  if (!bone || !child || !start || !end) return;
  const targetDirection = stageToWorld(end).sub(stageToWorld(start));
  if (targetDirection.lengthSq() < 1e-7) return;
  targetDirection.normalize();

  const bonePosition = bone.getWorldPosition(new THREE.Vector3());
  const childPosition = child.getWorldPosition(new THREE.Vector3());
  const restDirectionInCurrentRoot = childPosition.sub(bonePosition).normalize();
  if (restDirectionInCurrentRoot.lengthSq() < 1e-7) return;

  const currentWorldRotation = bone.getWorldQuaternion(new THREE.Quaternion());
  const swing = new THREE.Quaternion().setFromUnitVectors(restDirectionInCurrentRoot, targetDirection);
  const desiredWorldRotation = swing.multiply(currentWorldRotation);
  const parentWorldRotation = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(parentWorldRotation.multiply(desiredWorldRotation));
  garmentAnchor.updateMatrixWorld(true);
}

function driveArms(pose) {
  // 每一幀先還原骨骼原始姿勢，再套用最新追蹤方向，避免連續旋轉造成漂移。
  for (const [bone, quaternion] of originalBoneQuaternions) bone.quaternion.copy(quaternion);
  garmentAnchor.updateMatrixWorld(true);

  const shoulderMid = midpoint(pose.leftShoulder, pose.rightShoulder);
  alignBoneToLandmarks(bones.leftClavicle, bones.leftUpperArm, shoulderMid, pose.leftShoulder);
  alignBoneToLandmarks(bones.leftUpperArm, bones.leftForearm, pose.leftShoulder, pose.leftElbow);
  alignBoneToLandmarks(bones.leftForearm, bones.leftHand, pose.leftElbow, pose.leftWrist);
  alignBoneToLandmarks(bones.rightClavicle, bones.rightUpperArm, shoulderMid, pose.rightShoulder);
  alignBoneToLandmarks(bones.rightUpperArm, bones.rightForearm, pose.rightShoulder, pose.rightElbow);
  alignBoneToLandmarks(bones.rightForearm, bones.rightHand, pose.rightElbow, pose.rightWrist);
}

function poseFromResult(result) {
  const landmarks = result?.landmarks?.[0];
  if (!landmarks) return null;
  const get = index => stagePoint(landmarks[index]);
  const pose = {
    leftShoulder: get(11), rightShoulder: get(12),
    leftElbow: get(13), rightElbow: get(14),
    leftWrist: get(15), rightWrist: get(16),
    leftHip: get(23), rightHip: get(24)
  };
  if (!pose.leftShoulder || !pose.rightShoulder) return null;
  return pose;
}

function smoothPose(nextPose, previousPose, amount = 0.38) {
  if (!nextPose || !previousPose) return nextPose;
  const result = {};
  for (const key of Object.keys(nextPose)) {
    const next = nextPose[key];
    const previous = previousPose[key];
    if (!next) {
      result[key] = null;
      continue;
    }
    if (!previous) {
      result[key] = next;
      continue;
    }
    result[key] = {
      x: previous.x + (next.x - previous.x) * amount,
      y: previous.y + (next.y - previous.y) * amount,
      visibility: next.visibility
    };
  }
  return result;
}

function renderLoop() {
  requestAnimationFrame(renderLoop);
  if (cameraReady && poseLandmarker && !isCaptured && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try {
      const result = poseLandmarker.detectForVideo(video, Math.round(video.currentTime * 1000));
      trackedPose = smoothPose(poseFromResult(result), trackedPose);
      guide.hidden = Boolean(trackedPose);
      if (trackedPose) {
        fitGarment(trackedPose);
        if (lastPoseStatus !== 'found') {
          say('已偵測到肩膀。請自然放鬆手臂，衣服會依肩寬與軀幹比例調整。');
          setTrackingBadge('人體追蹤中', 'active');
          lastPoseStatus = 'found';
        }
      } else {
        garmentAnchor.visible = false;
        if (lastPoseStatus !== 'missing') {
          say('請面向鏡頭，讓左右肩膀完整入鏡。');
          setTrackingBadge('尋找人物中', 'warning');
          lastPoseStatus = 'missing';
        }
      }
      garmentAnchor.visible = Boolean(trackedPose);
      updateControlState();
    } catch (error) {
      console.warn('Pose tracking frame skipped:', error);
    }
  }
  renderer.render(scene, camera3d);
}

async function createPoseLandmarker() {
  const visionVersion = '0.10.22';
  const cdnSources = [
    {
      label: 'jsDelivr',
      moduleUrl: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${visionVersion}/vision_bundle.mjs`,
      wasmUrl: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${visionVersion}/wasm`
    },
    {
      label: 'unpkg',
      moduleUrl: `https://unpkg.com/@mediapipe/tasks-vision@${visionVersion}/vision_bundle.mjs`,
      wasmUrl: `https://unpkg.com/@mediapipe/tasks-vision@${visionVersion}/wasm`
    },
    {
      label: 'esm.sh',
      moduleUrl: `https://esm.sh/@mediapipe/tasks-vision@${visionVersion}`,
      wasmUrl: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${visionVersion}/wasm`
    }
  ];
  const failures = [];

  for (const source of cdnSources) {
    try {
      const vision = await import(source.moduleUrl);
      const files = await vision.FilesetResolver.forVisionTasks(source.wasmUrl);
      const options = {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      };
      try {
        const tracker = await vision.PoseLandmarker.createFromOptions(files, options);
        console.info('MediaPipe loaded from:', source.label);
        return tracker;
      } catch (gpuError) {
        console.info('GPU pose delegate unavailable; retrying with CPU.', gpuError);
        options.baseOptions.delegate = 'CPU';
        const tracker = await vision.PoseLandmarker.createFromOptions(files, options);
        console.info('MediaPipe loaded from:', source.label, 'using CPU.');
        return tracker;
      }
    } catch (error) {
      failures.push(`${source.label}: ${error?.message || error}`);
      console.warn('MediaPipe source failed; trying the next source.', source.label, error);
    }
  }

  const detail = failures[failures.length - 1] || '未知載入錯誤';
  throw new Error(`MediaPipe 的 jsDelivr、unpkg 與 esm.sh 載入來源均失敗。請切換 Wi-Fi／行動網路後重試；最後錯誤：${detail}`);
}

async function stopCamera() {
  cameraSession += 1;
  if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
  cameraStream = null;
  video.srcObject = null;
  cameraReady = false;
  trackedPose = null;
  lastVideoTime = -1;
  lastPoseStatus = '';
  garmentAnchor.visible = false;
  guide.hidden = false;
  stage.classList.remove('is-captured');
  startButton.textContent = poseLoading ? '正在結束追蹤載入…' : '啟動相機';
  startButton.disabled = !garmentReady || poseLoading;
  stopCameraButton.hidden = true;
  captureButton.disabled = true;
  [scaleControl, xControl, yControl, resetButton].forEach(control => { control.disabled = true; });
  setTrackingBadge('等待啟動相機');
}

async function initializePoseTracker(session = cameraSession) {
  if (!cameraReady) return;
  if (poseLandmarker) {
    startButton.disabled = false;
    startButton.textContent = '關閉相機';
    stopCameraButton.hidden = true;
    setTrackingBadge('尋找人物中', 'warning');
    say('相機已啟動。請正面站立，讓肩膀與上半身完整入鏡。');
    updateControlState();
    return;
  }
  if (poseLoading) return;
  poseLoading = true;
  startButton.disabled = true;
  startButton.textContent = '載入追蹤中…';
  stopCameraButton.hidden = false;
  say('相機已開啟，正在載入人體追蹤模型…');
  try {
    const tracker = await createPoseLandmarker();
    if (session !== cameraSession || !cameraReady) {
      tracker.close();
      return;
    }
    poseLandmarker = tracker;
    startButton.textContent = '關閉相機';
    startButton.disabled = false;
    stopCameraButton.hidden = true;
    setTrackingBadge('尋找人物中', 'warning');
    say('相機已啟動。請正面站立，讓肩膀與上半身完整入鏡。');
    updateControlState();
  } catch (error) {
    console.error('Pose Landmarker initialization failed:', error);
    if (session === cameraSession && cameraReady) {
      startButton.disabled = false;
      startButton.textContent = '重試人體追蹤';
      stopCameraButton.hidden = false;
      setTrackingBadge('追蹤模型載入失敗', 'warning');
      const detail = [error?.name, error?.message].filter(Boolean).join('：').slice(0, 180);
      say(`相機已開啟，但人體追蹤載入失敗${detail ? `（${detail}）` : ''}。請切換網路後按「重試人體追蹤」。`);
    }
  } finally {
    poseLoading = false;
    if (!cameraReady) {
      startButton.disabled = !garmentReady;
      startButton.textContent = '啟動相機';
    }
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    say('此瀏覽器無法使用相機。請以 HTTPS 網址開啟，並允許相機權限。');
    return;
  }
  if (cameraReady) {
    if (poseLandmarker) {
      await stopCamera();
      say('相機已關閉。');
    } else {
      await initializePoseTracker(cameraSession);
    }
    return;
  }
  if (poseLoading) return;
  startButton.disabled = true;
  say('正在啟動相機與人體追蹤…');
  try {
    // 先在使用者點擊後立即要求相機權限，避免等待模型下載期間失去 iOS 瀏覽器的使用者操作狀態。
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: cameraFacing.value },
        width: { ideal: 1280 },
        height: { ideal: 1600 }
      }
    });
    video.srcObject = cameraStream;
    await video.play();
    await new Promise(resolve => {
      if (video.videoWidth > 0) resolve();
      else video.addEventListener('loadedmetadata', resolve, { once: true });
    });
    cameraReady = true;
    cameraSession += 1;
    isCaptured = false;
    stage.classList.remove('is-captured');
    startButton.textContent = '載入追蹤中…';
    startButton.disabled = true;
    stopCameraButton.hidden = false;
    setTrackingBadge('相機已開啟', 'warning');
    resizeScene();
    updateControlState();
    await initializePoseTracker(cameraSession);
  } catch (error) {
    console.error(error);
    if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
    cameraReady = false;
    startButton.disabled = false;
    startButton.textContent = '重新啟動相機';
    stopCameraButton.hidden = true;
    const reason = [error?.name, error?.message].filter(Boolean).join('：').slice(0, 180);
    const message = error?.name === 'NotAllowedError'
      ? '相機權限未開啟。請在瀏覽器設定允許相機，再重新啟動。'
      : error?.name === 'NotFoundError'
        ? '找不到可用的相機。請確認裝置有相機，或改用其他手機。'
        : `相機啟動失敗${reason ? `（${reason}）` : ''}。請檢查相機是否正被其他 App 使用，或改選前鏡頭再試。`;
    say(message);
    setTrackingBadge('相機尚未啟動', 'warning');
  }
}

function coverCrop(sourceWidth, sourceHeight, targetAspect) {
  const sourceAspect = sourceWidth / sourceHeight;
  if (sourceAspect > targetAspect) {
    const width = sourceHeight * targetAspect;
    return { x: (sourceWidth - width) / 2, y: 0, width, height: sourceHeight };
  }
  const height = sourceWidth / targetAspect;
  return { x: 0, y: (sourceHeight - height) / 2, width: sourceWidth, height };
}

function makePhotoBlob() {
  return new Promise((resolve, reject) => {
    const targetAspect = stage.clientWidth / stage.clientHeight;
    const crop = coverCrop(video.videoWidth, video.videoHeight, targetAspect);
    const maxSide = 2400;
    const reduction = Math.min(1, maxSide / Math.max(crop.width, crop.height));
    const output = document.createElement('canvas');
    output.width = Math.max(1, Math.round(crop.width * reduction));
    output.height = Math.max(1, Math.round(crop.height * reduction));
    const context = output.getContext('2d');
    context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, output.width, output.height);
    context.drawImage(rendererCanvas, 0, 0, output.width, output.height);
    output.toBlob(blob => blob ? resolve({ blob, output }) : reject(new Error('Photo export failed')), 'image/png');
  });
}

async function capturePhoto() {
  if (!cameraReady || !trackedPose || !garmentReady) return;
  captureButton.disabled = true;
  say('正在合成試穿照片…');
  try {
    // 讓 3D 畫面先以最新一組人體關鍵點完成繪製，再合成照片。
    fitGarment(trackedPose);
    renderer.render(scene, camera3d);
    const { blob } = await makePhotoBlob();
    if (capturedBlobUrl) URL.revokeObjectURL(capturedBlobUrl);
    capturedBlobUrl = URL.createObjectURL(blob);
    capturedImage.src = capturedBlobUrl;
    isCaptured = true;
    stage.classList.add('is-captured');
    retakeButton.hidden = false;
    say('照片已拍攝。確認效果後可下載，或重新拍攝。');
    downloadButton.disabled = false;
  } catch (error) {
    console.error(error);
    say('照片合成失敗，請重新拍攝。');
    captureButton.disabled = false;
  }
}

function resetAdjustments() {
  scaleControl.value = '1';
  xControl.value = '0';
  yControl.value = '0';
  updateReadouts();
  if (trackedPose) fitGarment(trackedPose);
  say('衣服比例與位置已重設。');
}

startButton.addEventListener('click', async () => {
  await startCamera();
});

stopCameraButton.addEventListener('click', async () => {
  await stopCamera();
  say('相機已關閉。');
});

cameraFacing.addEventListener('change', async () => {
  if (!cameraReady) return;
  await stopCamera();
  await startCamera();
});

for (const control of [scaleControl, xControl, yControl]) {
  control.addEventListener('input', () => {
    updateReadouts();
    if (trackedPose) fitGarment(trackedPose);
  });
}

resetButton.addEventListener('click', resetAdjustments);
captureButton.addEventListener('click', capturePhoto);
retakeButton.addEventListener('click', () => {
  isCaptured = false;
  stage.classList.remove('is-captured');
  retakeButton.hidden = true;
  downloadButton.disabled = true;
  captureButton.disabled = !trackedPose;
  say('請重新站定位，確認衣服對齊後再拍攝。');
});

downloadButton.addEventListener('click', () => {
  if (!capturedBlobUrl) return;
  const link = document.createElement('a');
  link.href = capturedBlobUrl;
  link.download = `穿上記憶-${new Date().toISOString().slice(0, 10)}.png`;
  link.click();
});

window.addEventListener('pagehide', () => {
  if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
  if (poseLandmarker) poseLandmarker.close();
  if (capturedBlobUrl) URL.revokeObjectURL(capturedBlobUrl);
});

updateReadouts();
resizeScene();
loadGarment();
renderLoop();
