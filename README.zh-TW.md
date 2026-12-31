# 某處 Somewhere

**把臺灣的任何一角，變成一座 3D 微縮模型。**

在地圖上圈出一段街道、一座山，或你住過的街區。瀏覽器會把地形、建物、樹木、道路和水面組成模型，讓你旋轉、打光和拍照。
免費，不必註冊。

### [▶ 選一個地方](https://somewhere.itsmigu.com/)

建議用電腦開啟。

[English](README.md) · **繁體中文** · [完整說明](docs/GUIDE.md) · [回報問題](https://github.com/ianlkl11234s/taiwan-diorama/issues)

[![九份山城的微縮模型](docs/images/jiufen.jpg)](https://somewhere.itsmigu.com/web/viewer.html?pack=jiufen&style=clay)

## 先看做好的

| [象山・信義](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=moss) | [淡水河口](https://somewhere.itsmigu.com/web/viewer.html?pack=tamsui-estuary&style=blueprint) | [九份](https://somewhere.itsmigu.com/web/viewer.html?pack=jiufen&style=clay) | [日月潭](https://somewhere.itsmigu.com/web/viewer.html?pack=sun-moon-lake&style=jade) |
|---|---|---|---|
| ![象山與信義區的模型](data/packs/xiangshan-xinyi/thumb.png) | ![淡水河口的模型](data/packs/tamsui-estuary/thumb.png) | ![九份的模型](data/packs/jiufen/thumb.png) | ![日月潭的模型](data/packs/sun-moon-lake/thumb.png) |

## 做一座自己的

1. **找地點。** 搜尋地名、輸入座標，或讓網站幫你挑。
2. **畫範圍。** 用方形、圓形或自己畫輪廓，寬度 0.8 到 3 公里。
3. **選外觀。** 設定風格、時間、天氣和鏡頭。
4. **存起來。** 收藏在瀏覽器、複製分享連結，或匯出檔案。

| 匯出格式 | 適合用來 |
|---|---|
| PNG | 做海報、分享 |
| STL | 3D 列印。列印前請檢查薄壁和縫隙 |
| GLB | 在 Blender 等工具繼續編輯 |

範圍涵蓋臺灣本島、澎湖、金門、馬祖、小琉球、綠島和蘭嶼。

## 使用前請先知道

- **這是模型，不是測量成果。** 許多建物高度是推估的。點一下建物，就能看到高度從哪裡來。
- **會動的東西只是示意。** 列車、飛機、車輛和行人，都不代表實際班次或數量。
- **天氣也是示意。** 雪和節慶燈飾是想像的。
- **沒畫出來，不代表不存在。** 圖資會有缺漏。
- **只限非商業使用。** 部分建物高度的來源不允許商業使用，所以這裡做出的模型也不能用於商業用途。

請不要用它來導航、登山、施工或測量。

## 資料從哪裡來

| 資料 | 主要來源 |
|---|---|
| 地形和海底 | 內政部 20 公尺數值地形模型、GEBCO |
| 建物 | Overture Maps、臺中市政府、GlobalBuildingAtlas（CC BY-NC 4.0） |
| 道路、水域、鐵路、地點 | OpenStreetMap、政府開放資料 |
| 樹木和地表 | Meta 與 WRI 樹冠高度、林業及自然保育署、ESA WorldCover |

完整清單和各自的授權，請看[資料來源](data/SOURCE.md)。

## 怎麼做到的

- **沒有伺服器在幫你建模。** 模型由瀏覽器的背景執行緒組出來，只讀取地圖檔中落在你選的範圍內的部分，所以不必替每個地方預先準備。見 [`worker.js`](web/gen/worker.js) 和 [`sources.js`](web/gen/sources.js)。
- **可疑的高度會和鄰居比對。** 有些來源會在魚塭中間放一棟高樓。如果一棟可信度較低的建物比 200 公尺內的鄰居高出太多，四周又是農田或池塘，網站會提供一個較低的模擬高度，原始數值仍然保留。見 [`height-review.js`](web/gen/height-review.js)。
- **柔和的陰影是先算好的。** 另一個背景執行緒會從每個點往八個方向看，算出天空被擋住多少，所以拖動滑桿時畫面不會卡住。見 [`ao-worker.js`](web/ao-worker.js)。
- **3D 列印檔是封閉的實體。** 匯出時會補上側牆和底面，把模型轉正，再縮放成 150 毫米寬。見 [`exporter.js`](web/exporter.js)。

## 在自己的電腦執行

你需要 [Node.js](https://nodejs.org) 22.12 以上版本。圖資會從我們的公開儲存空間讀取。

```bash
git clone --depth 1 https://github.com/ianlkl11234s/taiwan-diorama.git
cd taiwan-diorama
npm ci
npm run dev
```

接著打開 <http://localhost:4385/web/>。所有功能、資料夾結構和部署方式，請看[完整說明](docs/GUIDE.md)。

## 授權

程式碼採用 [MIT 授權](LICENSE)。**MIT 授權不包含圖資，以及用圖資做出的模型。** 請見上面的使用限制。

---

Migu 的個人專案。歡迎到 [Threads](https://www.threads.com/@ianlkl1314) 打招呼。
