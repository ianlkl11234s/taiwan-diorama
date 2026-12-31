# 地標工作室交接

## 發布邊界

- [#33](https://github.com/ianlkl11234s/taiwan-diorama/pull/33) 首批五處圖鑑與隔離模型、[#34](https://github.com/ianlkl11234s/taiwan-diorama/pull/34) A 的首頁連結、[#38](https://github.com/ianlkl11234s/taiwan-diorama/pull/38) 清單與地面修正均已進 dev。首頁從 web/index.html 前往 `../landmarks/`，Vite build 把 public/landmarks 複製至 dist/landmarks。圖鑑可搜尋、比較前後、切換街區與開啟地圖。地圖連結只設定取景，正式 viewer 仍用原有模型。由 A 負責合併與發布。
- 目錄只涉及 web/places/landmark-studio、scripts/landmark-studio、tests/landmark-studio、docs/landmark-studio、本專案的 taiwan-landmark-modeling Skill 以及靜態 public/landmarks。保護 [#27](https://github.com/ianlkl11234s/taiwan-diorama/pull/27) 總統府、中正紀念堂、臺北大巨蛋、桃園巨蛋、國父紀念館及臺南美術館兩館。
- 分開讀 [清單](coverage.md)、[現況](STATUS.md)、[既有入口](INVENTORY.md)、[下一批](BACKLOG.md)、[技能測試](SKILL-TESTS.md)。模型與靜態展示的狀態各自獨立。catalog.json 的 research 有逐棟參考、層次、取捨與不確定性，沒有實測的高度保留空值。所有模型使用手寫幾何。專案資料依 [SOURCE.md](../../data/SOURCE.md) 限非商用，勿提交原始照片或驗收檔。

## 驗收與續跑

先看 [各棟畫面判讀](VISUAL-REVIEW.md)、[同場景效能](PERFORMANCE.md) 與 [Skill](../../.agents/skills/taiwan-landmark-modeling/SKILL.md)。可直接在新工作階段指定 `$taiwan-landmark-modeling 研究下一批三座候選，先核對位置與影像權利，批次命名 wave2`。以下第一行建立批次，第二行供中斷後使用。只有選取、排程與進度寫入由這支工具處理，研究與建模仍照 Skill 流程執行。

```sh
python .agents/skills/taiwan-landmark-modeling/scripts/select.py --mode next -n 3 --batch wave2
python .agents/skills/taiwan-landmark-modeling/scripts/select.py --batch wave2 --resume
```

## 乾淨 checkout

在專案根目錄使用 Node 24、Python 3、系統 Chromium、Mesa、curl、diff 與 Noto Sans CJK。Cloud 無需 Mac。僅需研究時 select.py 使用 Python 標準函式庫。

```sh
npm ci --cache /tmp/landmark-npm --no-audit
python -m venv work/studio-venv
. work/studio-venv/bin/activate
python -m pip install playwright Pillow PyYAML shapely
python tests/landmark-studio/skill.py
node tests/landmark-studio/check.mjs
node tests/landmark-studio/panels.mjs
node scripts/landmark-studio/inventory.mjs
node scripts/landmark-studio/verify-sources.mjs
python scripts/landmark-studio/export.py
git apply --check docs/landmark-studio/integration.patch
node scripts/landmark-studio/preview.mjs
```

瀏覽 `http://127.0.0.1:4391/web/places/landmark-studio/?id=chengen`，加 `&before` 比較原版，加 `&all` 同框載入。畫面由正式 viewer 與 Worker 生成。正式站沒有此測試入口。Vite 開發時圖鑑使用 /landmarks/index.html，正式 build 用 /landmarks/。

第二個終端亦啟用上述虛擬環境。下列 pack.py 預設抓整套共用 PMTiles 到 work/landmark-studio/cache，初次可能超過 300 MB。curl 僅用公開資產並保留 TLS 驗證，先找 repo 的 data。原生 Worker 會以 Range 按需讀取。若遇 403 或缺圖磚，記錄失敗，不以空白街區補。單件可在 pack.py、capture.py 命令後加 ID。驗證腳本要求系統 chromium 可執行，報表字型可用 --font 指定 TTC。

```sh
. work/studio-venv/bin/activate
python scripts/landmark-studio/pack.py
python tests/landmark-studio/integration.py
python scripts/landmark-studio/audit.py work/landmark-studio/packs
python scripts/landmark-studio/capture.py --cache work/landmark-studio/packs --sources --resume
python scripts/landmark-studio/capture.py --cache work/landmark-studio/packs --sources --control theatre baisha taichung
node scripts/landmark-studio/generation.mjs
python scripts/landmark-studio/report.py
```

--resume 只用於同版續跑。若站點位置或資料變動，以 pack.py --refresh ID 重建。受影響的配對重拍時略去 --resume。逐張檢查後更新 catalog、VISUAL-REVIEW、交接和 CSV，才用 gallery.py 匯出通過項目。用 `python scripts/landmark-studio/report.py --zip` 產生 work/landmarks-review.zip。不要將 work/ 或大量驗收 PNG 存入 Git。產品用精簡 WebP 只有開啟圖鑑才會載入。

```sh
python scripts/landmark-studio/gallery.py
npm run build
python -m http.server 4394 --bind 127.0.0.1 --directory dist
# 另一個終端
python tests/landmark-studio/gallery.py http://127.0.0.1:4394
```

## 給 A 和 B 的 3D 接入

1. 用 `node scripts/landmark-studio/preview.mjs --patch` 對照 [最小補丁](integration.patch)。正常開發伺服器完全不套用。隔離伺服器只在記憶體插入 places/index.js、places/spatial.js、places-adapter.js 的鉤子。正式接入前由 A 與 B 審核，不得直接把測試版帶入正式地圖。補丁只辨識 viewer 的 `studio=all` 或單一 ID，無參數保持原版。若決定預設開啟，另設明確的回退選項。
2. registry 只先載入站點資料。planPlaces 排除取景框外模型，依 ID 匯入單一模型。生成完成後才執行 replaceFootprints。精修沿用既有 ID。站點資料中的 outlines 為東、南公尺，原點為 WGS84 的 center。angle、shift 與 scale 只用於模型。給 B 的 [GeoJSON](exclusions.geojson) 是經、緯度，按 ID 分組，與原建物重疊比例大於 0.48 才排除，禁止再次旋轉或清空外接框。三貂角僅有估計範圍，現有包未移除建物。
3. [地面報告](geo-report.json) 的 excluded 數字是該版 pack 索引，不是跨版本的建物 ID。將底部任一頂點低於 1.8 m 的三角形投影，對照鄰棟、水域多邊形、道路中心線及半路寬緩衝。排除步道、自行車道、階梯及田間小徑。忽略鄰棟 0.01 m² 以下碎片。onSitePercent 是基座投影落在輪廓內的比例，屋前階梯與塔座可略超出。它不代表建築測量精度。樹木、路面高度、屋簷與高架仍要逐鏡檢視。
4. integration.py 在真實瀏覽器測試兩廳院雙棟、林百貨與測候所和孔廟三棟，確認鏡頭裁切、動態載入、無意外排除、水面格網標高與道路輸入不變。白沙岬、鵝鑾鼻、三貂角與專案海岸燈塔點位相差約 30、146、68 m，均匹配一座 beacon。鵝鑾鼻距離 150 m 門檻很近，未來若改定位須複查。正式夜景光束仍須與 A 共同驗收。

## 本輪再驗

[政府資料來源覆核](SOURCES.md) 發現上游海岸圖層標示的資料集編號指向大專校院名錄。需由海岸圖層維護者追溯原始快照。三座燈塔的匹配測試只針對現有專案點位。

二次核對來源為 73 筆地名、110 筆 POI 與 5 筆原站點。重跑用 verify-sources.mjs，必要時傳入兩個現成檔案路徑（placenames.json、poi_z14.pmtiles）。POI 為點時查一公尺內同名點，為面時查面內或邊界五公尺內。研究資料的 sourcePoint 與修正後的塔心或建築中心分開。此測試驗證點面一致性，不能證明營運現況。

原始 A 版 ready 早於交通載入，會出現前後缺軌道。capture.py 現在等 transit 和 settled 回報，並將 city frame 固定為 0。新增的 panels.js 依顏色暫存連續面片再交給原合批流程。以 panels.mjs 核對 25 件的頂點、法線與材質順序逐位元相同，舊的 WebGL 影像可比。generation.json 的 3 次暖機、9 次計時為 Node create 測試，與瀏覽器時間分開。新版圖鑑滑桿只比較相同 A 鏡頭，原版及街區圖按使用者操作載入。

## 可重現的測試基準

- 第一批工作從 main 的 3e59538 開始。最終圖鑑及量測以 dev 的 46eccd3 加本工作室分支為基準。另在 dev 的 51e8003 隔離副本測試 PR 差異、補丁生成、Skill、政府目錄與同框場景。三個共用入口均未直接修改。
- 測試執行 25 棟生成、頂點法線與材質合批一致性、188 筆原始來源對照、25 個街區的低層投影、兩廳院及臺南三館同框、三塔匹配。390 與 1280 px 圖鑑測試會解碼全部展示圖並檢查首次載入、篩選、對照、鍵盤及回圖連結。
- 先看 work/landmark-studio/overview.jpg，再開 work/landmark-studio/index.html。若從封存檔開始，將整包解壓後打開 index.html。歷次截圖不隨 Git 送出，僅保留通過的圖鑑縮圖與報告。重新驗收要保存新的輸出檔，並按資料改動檢查影像與同框效果。
