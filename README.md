# ygo-card

遊戲王卡片翻譯：拍照或輸入卡名，查中文效果。

```
index.html            網頁本體（GitHub Pages 入口，須在根目錄）
sw.js                 離線快取（須在根目錄才能管到整個網站）
manifest.webmanifest  安裝到主畫面的設定
css/style.css         樣式
js/common.js          共用小工具、下載卡片資料
js/cards.js           查詢與顯示卡片
js/detect.js          找出照片裡的卡片
js/ocr.js             文字辨識與比對
js/camera.js          電腦版鏡頭拍照
js/main.js            主流程與啟動
data/cards.json       卡片資料
data/jptext.json      日文效果文（順序須與 cards.json 一致）
icons/                App 圖示
```

新增、搬移或改名檔案時，`sw.js` 的 `FILES` 清單也要一起改，否則離線會失效。
