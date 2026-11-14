# 穿上記憶｜手機衣服試穿體驗

獨立的 GitHub Pages 靜態網頁專案。訪客用手機掃描 QR Code 開啟頁面，拍攝或選取照片，將衣服圖套合到照片上，微調後下載 PNG。

## 第一版功能

- 手機拍照或從相簿選照片
- MediaPipe Pose Landmarker 在瀏覽器辨識肩膀位置
- 以 2D 衣服圖片合成，不需 3D 衣服模型
- 可手動調整衣服大小與位置
- 輸出 PNG 到訪客自己的手機
- 照片在瀏覽器本機處理，不上傳到網站

## 專案檔案

- `index.html`：操作介面
- `style.css`：手機版與桌面版版面
- `app.js`：照片處理、肩膀辨識、衣服合成與下載
- `assets/麵粉袋做的衣服.jpg`：目前提供的衣服照片

目前程式會在瀏覽器中嘗試淡化照片的淺色背景。正式展出前建議將衣服影像製作成透明背景 PNG，再更新 `app.js` 中的素材路徑，以改善衣服邊緣品質。

## 本機預覽

請使用支援 HTTPS 或 localhost 的簡易網頁伺服器開啟專案。相機與部分瀏覽器功能不適用於直接以 `file://` 開啟的頁面。首次載入 MediaPipe 程式與模型需要網路連線；照片本身不會傳送到模型服務。

## 使用 GitHub Desktop 建立新專案

1. 在 GitHub 建立新的 repository，建議名稱：`virtual-garment-tryon`。
2. 下載或解壓本專案資料夾至電腦。
3. 開啟 GitHub Desktop，選擇 **File → Add local repository…**，指定本專案資料夾。
4. 若 GitHub Desktop 表示此資料夾不是 repository，選擇 **create a repository**；本資料夾已包含 Git 初始化資料時，直接選取即可。
5. 在 GitHub Desktop 填寫摘要，例如 `Create first photo try-on prototype`，按 **Commit to main**。
6. 按 **Publish repository** 上傳至 GitHub。要讓參觀者透過網址開啟，repository 必須公開，且網站內容會公開可讀。
7. 在 GitHub repository 開啟 **Settings → Pages**，於 **Build and deployment** 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 **Save**。
8. 等待部署完成後，網址格式為 `https://你的帳號.github.io/virtual-garment-tryon/`；將網址製作成 QR Code。

## 重要限制

- GitHub Pages 是靜態網站託管；程式與衣服素材會公開。請勿放入私人照片或敏感資料。
- 第一次使用需要網路載入 MediaPipe 的瀏覽器程式與模型。
- 自動定位只估算肩膀與衣服位置，第一版不會呈現衣服布料皺褶或精準遮擋手臂的 3D 效果。
- 請在 iPhone Safari、Android Chrome 與展場實際 Wi-Fi 環境測試後再公開使用。
