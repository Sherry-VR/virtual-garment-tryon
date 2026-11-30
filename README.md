# 穿上記憶｜3D 衣服試穿體驗

GitHub Pages 靜態網頁。參觀者使用手機相機，透過 MediaPipe Pose Landmarker 偵測肩膀、手臂與髖部，並由 Three.js 顯示 3D 衣服、調整比例及輸出 PNG 試穿照片。相機影像只在參觀者裝置瀏覽器中處理。

## 專案檔案

- `index.html`：手機操作介面。
- `style.css`：相機舞台與響應式介面。
- `app.js`：Three.js 場景、GLB 載入、相機、MediaPipe 人體追蹤與照片合成。
- `assets/Garment_1_3D.glb`：目前 3D 衣服，含貼圖、Skin 與 Biped 骨架。
- `assets/mediapipe/`：本機提供的 MediaPipe Tasks Vision 0.10.21、WASM 與 Pose Landmarker Lite 模型。
- `assets/flour-sack-shirt.png`：舊版 2D 衣服素材，保留作為備份，目前頁面不再使用。

## 放到 GitHub Pages

將本資料夾中的 `index.html`、`style.css`、`app.js` 與完整 `assets` 資料夾上傳至 repository 對應位置，commit 並推送後，用 GitHub Pages 的 HTTPS 網址開啟。MediaPipe 程式、WASM 與追蹤模型由 Repository 本機提供；Three.js 與 3D 衣服仍需首次連線載入。

## 更換衣服模型

1. 新模型匯出為 GLB，並放入 `assets` 資料夾。
2. 若新檔沿用 `Garment_1_3D.glb` 檔名，直接覆蓋即可，不必修改程式路徑。
3. 若骨骼仍採用 `Bip001 L/R Clavicle`、`UpperArm`、`Forearm`、`Hand` 命名，可直接使用目前設定。若骨骼名稱不同，只需修改 `app.js` 開頭 `CONFIG.bones` 對照表。
4. 若衣服尺寸比例或朝向不同，調整 `CONFIG.targetWidthToShoulders`、`CONFIG.targetHeightToTorso` 或 `CONFIG.modelYaw`。

## 目前功能與限制

- 固定使用後鏡頭，建議由朋友協助拍攝；頁面不提供自拍模式。
- 相機畫面內提供拍照、相機開關與展開式試穿微調，拍攝與下載不必捲動至頁面下方。
- 若人體追蹤模型無法啟動，畫面會保留相機串流並顯示錯誤細節；請先確認 `assets/mediapipe` 已完整上傳，再重新整理或重試。
- 以左右肩寬估算衣服寬度，以肩部至髖部距離調整衣長。
- 左右手臂的鎖骨、上臂與前臂依追蹤關鍵點轉動。
- 可微調整體比例、上下及左右位置，拍照後可下載 PNG。
- 不會上傳參觀者照片或鏡頭影像；退出頁面會關閉相機。
- 目前沒有人體分割遮罩，因此衣服與手臂交疊處可能出現遮擋不完全；布料也不會進行即時物理模擬。
- 每種新衣服模型仍需實際拍攝測試，必要時校正朝向、比例和骨骼名稱。
