# 某處 · SOMEWHERE

> 這是完整的使用與維護說明，原本放在首頁 README。專案介紹請看 [README](../README.md)（英文）或 [繁體中文版](../README.zh-TW.md)。
> 部分內容可能是舊的；以程式碼和設定檔為準。

在地圖上圈出一段街道、一座山，或你住過的街區。某處會在瀏覽器裡把建物、地形、樹冠、道路和水面組成一座可旋轉的臺灣微縮模型。你可以替它配色、布光、拍成海報，也能下載 3D 檔案。

**[開啟地圖](https://somewhere.itsmigu.com/)** · [直接看台北 101](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=ink&dof=lens&view=tower&time=0.32) · [GitHub Pages 備用站](https://ianlkl11234s.github.io/taiwan-diorama/)

| [象山・信義](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=moss) | [淡水河口](https://somewhere.itsmigu.com/web/viewer.html?pack=tamsui-estuary&style=blueprint) | [九份](https://somewhere.itsmigu.com/web/viewer.html?pack=jiufen&style=clay) | [日月潭](https://somewhere.itsmigu.com/web/viewer.html?pack=sun-moon-lake&style=jade) |
|---|---|---|---|
| ![象山與信義區](../data/packs/xiangshan-xinyi/thumb.png) | ![淡水河口](../data/packs/tamsui-estuary/thumb.png) | ![九份山城](../data/packs/jiufen/thumb.png) | ![日月潭](../data/packs/sun-moon-lake/thumb.png) |

建議使用支援 WebGL 2 的桌面瀏覽器。程式碼採 [MIT](../LICENSE)，目前的建物資料含非商業授權來源。使用或分享作品前請先看[資料來源與授權](#資料來源與授權)。

在[首頁](https://somewhere.itsmigu.com/web/)「探索臺灣」用分類切換地標、校園、機場與港口，也可以直接在地圖框選。模型會跟著選區載入。在「工具 → 攝影 → 重新構圖」選擇近景。航班、船舶和地勤皆為示意，恆春機場維持靜態。

## 做出第一座模型

1. **選地點**　搜尋地名或輸入經緯度。「今日某處」依臺灣日期切換精選地點，「隨機選點」可換一處，確認後再生成。範圍涵蓋臺灣本島、澎湖、金門、馬祖、小琉球、綠島與蘭嶼。可開啟建物精細度圖層，先看當地資料覆蓋。
2. **圈範圍**　調整邊長至 0.8–3 公里。龜山島附近可放大到 3.8 公里。可用方形、圓形、多邊形，或以貝茲曲線沿河岸和街廓描邊，再按「生成模型」。
3. **找視角**　生成中可左右拖曳旋轉地形預覽。預覽採簡化取樣，進入 3D 後以模型構圖為準，農田與魚塭會在資料抵達後淡入。拖曳旋轉、按住 Ctrl 或滑鼠右鍵拖曳平移、滾輪縮放。按 R 回到全景。
4. **挑主題**　側欄的「收／簡／全」控制顯示內容。「簡」提供快速風格、時間、天氣、景深、常用地景與「儲存與匯出」。「全」可調其餘圖層與效能。
5. **收藏與分享**　「收藏畫面」會存在目前瀏覽器，可從「換地點」或地圖重新開啟。分享連結包含選區座標、裁切輪廓、主題、相機、光影、展示框、海水、稻作與主要地景圖層設定。對方的裝置會重新生成模型，資料更新、畫面比例和動態物件可能造成差異。若要保留當下畫面，請匯出 PNG。

生成模型時，步道會沿地形鋪成暖色小徑，沿線樹冠會留出空間。路寬與留白為微縮示意。在「簡」或「全」勾選 **步道標線**，可用淡金色標示地表步道，或依名稱單看路線。縱走行程和判定與既有步道重疊的軌跡保留在選單中，避免在林間重複開路。不同來源可能重疊，未收錄不代表沒有步道。標線略高於地面以便在樹林中辨識，僅供覽景，不提供導航或即時開放資訊。

## 主題、天氣與鏡頭

新生成的模型會依建築密度、田區、池塘、樹木和地勢推薦風格與構圖。分類只代表選區的主要景觀，可能受圖資缺漏或裁切影響。可從「重新構圖」選最佳全景、微縮俯瞰或低角度風景，或從「套用場景風格」選建築模型、真實地景、微縮世界、黃昏時刻或城市夜景。這些都是模型效果。

打開「主題與建物顯色」，先選分類，再點色票套用主題。每張色票由左至右顯示建物、地形、樹木和水面。切換分類只會瀏覽選項，切換主題也會保留當前天氣與景深。

| 分類 | 主題 |
|---|---|
| 素模 | 純白建築、白卡紙藝、深底白模、石墨黑 |
| 配色 | 山林青苔、赤陶砂岩、櫻色石灰、群青藍圖、岩灰藍、微縮街景 |
| 材質 | 紙質透光、暖色樹脂、翡翠切塊、樹脂沙層、藍灰壓克力、霧玻璃箱 |

- **建物顯色**　用主題原色或單色看量體，也可以標記「我家」、依地點類別分色、顯示插針或用色階看樓高。
- **環境**　拖動時間軸，搭配晴朗、多雲、細雨、驟雨、飄雪或雪晴。「飄雪」是下雪中的陰天，「雪晴」是雪停後的低斜冬陽，兩者都會讓屋頂、樹冠、窗台與空地積雪，車道則是融雪的濕路面。勾選「節慶燈飾」會加上跨街燈串、樹燈、屋簷燈與一棵聖誕樹。雪與燈飾都是想像的示意，不代表當地真的下雪或有掛燈。入夜會自動開啟車流，手動切換後沿用你的選擇。軌道光帶可另外開啟。
- **焦段**　不加木框也能使用 35、50、85 mm。切換時相機會補償距離，方便比較透視。按「原始」可還原預設視角。
- **景深**　「全清晰」適合讀街廓。「鏡頭對焦」以旋轉中心為焦平面，前後景柔化。「移軸柔焦」保留畫面中段清晰。
- **玻璃與攝影棚**　只有「霧玻璃箱」預設開啟玻璃罩。選擇木框後，可切換柔光、側光或日照。棚拍會暫停玻璃和浮動，開關攝影棚會保留焦段。

試試同一片信義區的三種構圖：[白卡紙藝與白橡木，50 mm](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=card&time=0.34&studio=oak&light=soft&lens=50) · [純白建築與胡桃木，85 mm](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=white&time=0.34&studio=walnut&light=side&lens=85) · [深底白模與黑木，35 mm](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=ink&dof=lens&time=0.34&studio=black&light=soft&lens=35)。

**街區人流**　在「全」勾選「街區人流」，拉近可看到行人沿有圖資的平緩步行路段移動。人數、步速和同行關係為示意。微縮街景會在部分具名市場和超商附近的臨街牆面加入色帶與燈光。建築外觀為推估，未對應到店面實景。一般瀏覽不會載入舊版騎樓與機車模型。

### 近看軌道、車站與街區設施

選「微縮街景」，打開「全 → 街區與圖層 → 近看設施」。選單只列出這個範圍已生成的模型，選取後會停止慢轉與浮動，按 R 可回到全景。建議先用 0.8 公里選框試試大安站的文湖線、劍潭站的吊索屋頂、駁二大義的輕軌，或高鐵台中站的多股道。

- 「實體軌道、列車與車站」使用 [OpenStreetMap](https://www.openstreetmap.org/copyright) 2026-06-21 快照的個別股道、橋隧及站點。地下段與缺乏足夠地面證據的捷運路段不鋪實體軌道。「軌道光帶」獨立顯示路線，包含地下段。
- 「YouBike、公車站與店面」在近景顯示。站牌、車柱與球場依圖資定位，部分市場、超商、醫院、學校、寺廟與警消設施會依具名 POI 及建物外牆增加入口細節。空間不足、圖資缺漏或超出繪製上限時會省略。
- 可在「全 → 街區與圖層」勾選「城市循環 · 48 秒」。列車、纜車和汽車沿連續穿過選框的路段行駛，取消勾選可暫停，再勾選會接續播放。想看行人請另開「街區人流」。省電或偏好減少動態效果時可手動播放。
- 「道路細節與車輛」依道路等級、路幅和圖資加入標線、路緣、路燈、號誌及街上車輛。道路有斷點、出框空間不足或路徑受阻時，車輛會省略，軌道車輛可能維持靜態。
- 站棚、橋高、車廂與停放數量是微縮示意。有對應號誌的路段會依示意燈號減速、停等和起步。未模擬完整路口避讓，也沒有串接即時班次或可借車數。部分站區建物會與軌道重疊。小型零件呈現在畫面與 PNG，現有 STL／GLB 匯出不含這些附加圖層。

**衛星雲圖**　在天氣下方勾選「依衛星雲圖調整光影」，可取得一次日本氣象廳向日葵衛星 B13 紅外線影像。紅點標示選區中心，依周邊影像亮度連續調整雲影和光照，分享時保留雲影強度。影像超過 90 分鐘或讀取失敗時保留手動設定。這項效果無法判斷街區雲形或降雨，請以氣象機關的資訊為準。

**城市時刻**　[台北 101 跨年](https://somewhere.itsmigu.com/web/viewer.html?scene=nye&crowd=1&dof=tilt)可切換微縮景深。徒手攀登暫停開放。

## 地方景觀

展開「地方景觀」，可切換「自然地景（含推估）」、「只用圖資分類」或「關閉」。勾選「顯示地景名稱」或從清單挑選代表地景，點名稱可查看來源。分享連結會保留圖層和名稱開關。

- 在坪林看順坡排列的茶園，在東勢找柑橘園與葡萄棚。玉井部分芒果園依鄉鎮優勢作物推估。切到「只用圖資分類」後，未標示作物的果園會改用通用樹形。
- 福隆的浴場與水質測站分開標示。測站顯示資料內的採樣日期，不能據此判斷目前水質或是否開放。港船、遊客與陽傘都是示意。
- 光電場、貨櫃場、校園、運動場、跑道、濕地與岩岸會隨當地圖資呈現。小物件數量會依顯示品質調整。地景名稱只出現在互動畫面。

自由選區生成時會參考 ESA WorldCover 2021 的地表分類，協助辨認沿海水面、農田空隙與林冠。這是歷史資料，細田埂、現有樓高與果樹品種不能靠它判定。田園的「自然地景」會使用分類輔助，切到圖資輪廓可對照原始田界。海床修正屬於生成地形，切換地景裝飾仍會保留。

## 建築高度與效能

點建築可查看高度來源。建物輪廓與樓高可能來自不同資料，只有部分建物使用門牌分棟或校準。建照與官方樓層也要換算為公尺。

瀏覽器生成時，若周圍 200 公尺至少有 8 棟鄰房、農地和池塘占比超過 25%，且推估高度至少 30 公尺並達鄰棟中位數的 3 倍，就會對部分低可信度來源提供「自然地景（模擬）」，顯示中位數的 1.5 倍。地標、已辨識的地點、門牌校準和官方樓層等保留原值。若真有高樓，請切回「原始高度」。匯出採目前顯示的高度。舊資料包沒有這項判斷。

「全」中的「效能設定」可切換自動、節能與精緻，選擇會留在瀏覽器。節能會降低像素與陰影上限、減少動態更新。已載入的田園貼圖等會在下次生成時採用新設定。

## 選擇輸出格式

| 格式 | 適合用途 | 輸出內容 |
|---|---|---|
| PNG | 分享、展覽海報 | 2400 × 1740 像素，保留主題、景深、棚拍木框和落款 |
| STL | 交給切片軟體 | 預設 150 mm 的模型幾何。列印前請檢查封閉性、薄壁與懸空細節 |
| GLB | 在 Blender 等工具繼續編輯 | 地形、建物、水面、側壁及適用的模型底座。棚拍木框、燈光與畫面後製不隨檔案匯出 |

**森林與山林景物**　選「阿里山林道」或「玉山與排雲」會自動讀取林型與山林景物。其他模型可在「全」分別開啟兩個圖層。「山稜薄霧」只出現在有明顯高差的山稜，拉近會淡出。開啟「樹梢微風」或稻田微風，樹冠會跟著風帶擺動。霧與風預設關閉。

- 全部主題都會顯示樹幹、樹冠和地面陰影，靠近可見分枝與葉叢。新生成的模型會把部分樹冠取樣點沿道路或果園排列。位置、樹形與顏色為示意，約 100 公尺的林型概覽不能辨認單株樹種。沒有林型資料時依地貌與樹高選形。
- 山屋與營地只顯示玉山官方座標子集。林道、路標和三角點依公開圖資放置，可能缺漏或有偏移。路標造型沒有方向指引功能。模型不提供即時路況、開放狀態或登山導航。新增樹木與山林景物可拍入海報，未加入 STL、GLB。

**海島模型**　選「龜山島」並生成模型，展開「全」即可調整海水透明度、水下垂直倍率與海床等深線。「自然」為 40%，「清透」為 85%，「裸海床」為 100%。可用滑桿微調。越透明，海床的深藍染色也越淡。海岸 STL 保留海床並略過水面，GLB 可分開編輯海面與地形。等深線和水色屬畫面效果。海床使用約 450 公尺一格的 GEBCO，部分近岸以坡面推估，不可用於航行或測量。

**田園與海岸**　選「池上金秋」「三星盛綠」「虎尾田園」或「安南魚塭」會自動讀取田園圖資。自選範圍若已有密集小池或大片標記農地，也會自動讀取。未啟動時可在「全」勾選「農田、魚塭與灌排水路」。辨識為海岸或島嶼時會嘗試讀取燈塔、風機與箱網。其他選區可手動勾選對應圖層，資料讀取完成後再拍海報。

- 「全」裡的「田園範圍」預設為自然地景。道路圍合且以田區為主的區塊會向內補田。已標示的耕地可從鄰田延伸，建物、道路、水道及池面會阻隔補田。切到「圖資輪廓」可以比較補田前的形狀，仍有裁切、去重和小面積篩選。
- 有田區時可選混合作物、整地、注水、插秧、盛綠、結穗、金黃或收割。插秧、盛綠、結穗與金黃可開啟微風。田界按附近田埂方向整形，分塊和作物僅供構圖，不代表地籍或當季種植狀態。
- 本機新版在部分漁電共生區會依衛星水面、地形和道路推估分池，另列「推估補池」。實際光電板範圍可能缺漏，圖上池埂和板列僅供觀賞。
- 魚塭面數採用有衛星水體支持的小型 OSM 池界，切割後的面數不等於實際養殖戶數。自然地景中拉近可見示意打水機、水花和少量棚屋，可開啟「池面微波與打水機水花」。自然地景會依周邊已比對的魚塭、模型中池群的密度和排列調整無名鄰池水色。兩側池岸靠近時會補窄縫並保留池埂。額外著色的模型池面會分開標示，無法用來認定養殖用途或量測水域面積。田行依附近田向及多條剖線模擬，補小缺口並扣掉重疊，僅供觀賞。箱網浮環、燈塔外觀與風機尺寸均為示意。未顯示可能是來源未涵蓋、未通過篩選或讀取失敗。
- 池面與海面微波、稻浪、風機轉動、夜間掃光與浮筏微動預設關閉。新增的田園材質、植株、海岸景物可拍入 PNG，沒有加入 STL 或 GLB。

**效能提示**　一般靜態場景在畫面穩定後會停止重繪。若操作卡頓或筆電發熱，可先關閉慢轉、浮動、車流與軌道光帶，改用晴朗和全清晰，再縮小選區。[效能實測與限制](EXPERIMENTS.md)記錄了桌機測試環境、背景分頁與記憶體觀察。

## 模型精度與示意細節

- 建物輪廓、樓層和高度來自多種資料。台北 101、高雄 85 大樓、臺中國家歌劇院等地標按基地定位，以程序幾何近似外觀。模型可供視覺探索，不宜用作測量或工程依據。
- 象山站地下站體已從內附模型與瀏覽器即時建模中排除，站名保留為地下地點。這項校正只涵蓋象山站，其他車站仍可能有地下輪廓或高度誤差。
- [信義街屋](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=white&view=block&time=0.35)與[騎樓店面](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=city&view=shop&time=0.35)沿用街區輪廓與道路選點。附加的陽台、店家、機車和車流為示意，僅供畫面及海報呈現。

## 本機開發與部署

新功能與修正先整合到 `dev`，測試完成後選定發版提交，再透過 PR 合入 `main`。推送 `dev` 不會觸發 Pages。Cloudflare 正式站須另行部署並核對版本，詳見[場景驗收與待辦](HANDOFF-city-places.md)。

### 網頁開發（Vite）

建議使用 Node.js 22.12 以上與 npm。在專案根目錄執行以下指令。預設讀取線上圖磚，不需另架建包伺服器。

```bash
npm ci
npm run dev      # 預設連線上 R2，開 http://localhost:4385/web/
npm run build    # 建置靜態產物至 dist/
```
若本機已有 `work/p1/out*/` 預烤圖磚，可用本機圖磚開發：
```bash
VITE_DIORAMA_DATA=/local-data/ npm run dev
```

### 交通圖資與使用統計

- `data/` 內五份圖磚（地景、交通、步道、兩份衛星分類）由 `web/data-sources.json` 指向遠端 v5，瀏覽器只抓選框內的區段，不再隨站打包。改了 `data/` 要換新版本前綴再發布；本機可用 `VITE_DIORAMA_DATA=/local-data/` 直接讀 `data/`。
- `data/transit.pmtiles` 是 z13 向量圖磚，來源為 © OpenStreetMap contributors（ODbL）。安裝 Python osmium 與 tippecanoe 後，用 `python3 scripts/p1/build_transit.py --extract` 從相鄰 analytics 專案的臺灣 PBF 重建。用 `node scripts/verify/verify_transit.mjs` 離線查驗七個站區與裁切結果。
- `data/streetscape.pmtiles` 是 z13 街道設施圖磚（© OpenStreetMap contributors，ODbL），用 `python3 scripts/p1/build_streetscape.py` 重建，`node scripts/verify/verify_streetscape.mjs` 離線查驗擺放規則。
- GA4 預設關閉。建置時提供本站的 `VITE_GA4_ID` 才會在選點頁「全」顯示使用統計選項。須由訪客勾選同意，取消後停止。尊重 DNT／GPC。只有選點頁初始化 Google 標籤，嵌入的檢視器共用事件，直接開啟 viewer 不追蹤。
- 統計範圍為頁面瀏覽、搜尋操作、建模成功／失敗與耗時、主題、天氣、圖層、收藏、複製分享與匯出。使用固定頁名及移除查詢參數與片段的路徑，不傳地點、座標、作品名稱、搜尋字詞或錯誤原文。啟用後再用 GA4 DebugView 驗證接收，避免重複安裝另一份標籤。

### 本機實驗與素材

- 啟動開發伺服器後，可開啟 [台北 101](http://localhost:4385/scripts/experiments/xinyi.html?site=core&baseline&view=landmark)、[高雄 85 大樓](http://localhost:4385/scripts/experiments/xinyi.html?site=kaohsiung&view=landmark)與[臺中國家歌劇院](http://localhost:4385/scripts/experiments/xinyi.html?site=taichung&view=landmark)近景。這三個連結使用專案既有圖磚。
- 台北市府 I3S 白模比較頁僅供本機研究，未打包至公開網站。全國三維模型服務尚未接入。範圍、流量限制與授權查核見 [實驗紀錄](EXPERIMENTS.md)。
- 在專案根目錄執行 `blender --background --factory-startup --python scripts/build_shop.py` 或 `blender --background --factory-startup --python scripts/build_scooter.py` 可重建小吃店或機車。腳本會清空啟動場景並覆寫對應的 GLB。

### 部署

- **正式站（Cloudflare Workers 靜態資產）**：設定見 `wrangler.jsonc` 與 `_headers`，執行 `npm run build` 後透過 `wrangler deploy` 部署至 `https://somewhere.itsmigu.com/`。
- **備用站（GitHub Pages）**：`push main` 由 `.github/workflows/pages.yml` 自動建置部署。

### 內部後端建包（選用）
若要在無 R2 情況下直接從本機原始圖資建包，需備妥 GDAL／OGR 與來源資料（以環境變數 `DIORAMA_GIS_ROOT` 指定根目錄，見 `scripts/01_build_pack.py` 的 `DEFAULTS`）：
```bash
python3 scripts/serve.py --port 4384
```

---

## 資料來源與授權

程式碼（`web/`、`scripts/`）採 **MIT 授權**（見 `LICENSE`）；MIT **不適用於**下列第三方地理資料與其衍生圖磚／資料包。詳細口徑見 [data/SOURCE.md](../data/SOURCE.md)。

| 資料 | 來源 | 授權 |
|---|---|---|
| 紅外線雲圖 | [日本氣象廳 Himawari B13](https://www.jma.go.jp/bosai/map.html#contents=himawari)，本網站加上中心點及晴陰示意 | [日本氣象廳使用條款](https://www.jma.go.jp/jma/kishou/info/coment.html) |
| 龜山島局部高程 | USGS SRTM 30 m、© OpenStreetMap contributors 島界、GEBCO 2025 | 近岸為推估，島界依 ODbL，海底依 GEBCO 使用條款 |
| 地形高程 | 內政部 20 m 數值地形模型（2024）＋ GEBCO 2025 海底地形 | 政府資料開放授權條款第 1 版 ／ GEBCO 使用條款 |
| 臺中建物 | 臺中市政府 臺中市建物圖（114 年版，1/1000） | 政府資料開放授權條款第 1 版（可商用，須署名） |
| 全臺與離島建物輪廓 | Overture Maps Buildings `2026-11-18`（© OpenStreetMap ＋ Shi et al. 2023） | ODbL ／ CC BY 4.0 |
| 樓層校準與聚落補棟 | 臺北市建築執照套繪圖（`151936`）＋ 15 縣市門牌位置坐標開放資料 | 政府資料開放授權條款第 1 版 |
| 建物高度回填／補底 | GlobalBuildingAtlas（TUM, Zhu et al. 2025） | **CC BY-NC 4.0（僅限非商業使用）** |
| 林型與灌叢 | 林業及自然保育署 [第四次森林資源調查林型](https://data.gov.tw/dataset/57873)、[天然植群圖](https://data.gov.tw/dataset/9930) 經 Mini Taiwan Pulse 概覽圖磚 | 政府資料開放授權條款第 1 版 |
| 山林景物 | 林業及自然保育署 [林道](https://data.gov.tw/dataset/38213)、[步道路標](https://data.gov.tw/dataset/173076)、國土測繪中心 [三角點](https://data.gov.tw/dataset/26485)、玉山國家公園 [山屋及營地](https://data.gov.tw/dataset/7449) | 政府資料開放授權條款第 1 版。山屋來源檔另含 © OpenStreetMap contributors（ODbL），模型只選官方座標 |
| 樹冠高 | Meta × WRI Global Canopy Height Map v2 | CC BY 4.0 |
| 登山步道 | Mini Taiwan Pulse 全台步道（2026-06-08） · 林業保育署、雪霸與金門國家公園、臺北市與新北市政府、© OpenStreetMap contributors | 政府資料開放授權條款第 1 版 ／ ODbL |
| 道路／水體／軌道／POI | © OpenStreetMap contributors ＋ 政府開放資料 | ODbL ／ 政府資料開放授權條款第 1 版 |
| 田區與養殖水體 | [Fields of The World](https://fieldsofthe.world/) 2025 田界經整形、© OpenStreetMap contributors 魚塭與衛星偵測交叉比對 | CC BY 4.0 ／ ODbL，contains modified Copernicus Sentinel data |
| 水路與農路 | 宜蘭農田水利管理處、© OpenStreetMap contributors、農業部農村發展及水土保持署 | 宜蘭來源為公開分享，另行散布前須確認條款 ／ ODbL ／ 政府資料開放授權條款第 1 版 |
| 衛星分類 | [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) · Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium | CC BY 4.0，重投影與降採樣 |
| 地方景觀 | © OpenStreetMap contributors、[農業部農情調查](https://data.gov.tw/dataset/7302)、[海保署海灘水質](https://data.gov.tw/dataset/161499) · [資料處理與限制](../data/SOURCE.md) | ODbL ／ 政府資料開放授權條款第 1 版 |
| 海岸景物 | 航港局燈塔（6091）、漁業署海上箱網範圍（127504）、© OpenStreetMap contributors 風機 | 政府資料開放授權條款第 1 版 ／ ODbL |
| 地圖底圖 | OpenFreeMap、OpenStreetMap、內政部國土測繪中心（NLSC）、Esri | 依各底圖條款署名 |

> 因建物高度回填與部分補底仍含 GlobalBuildingAtlas（CC BY-NC 4.0），本專案衍生圖磚、資料包與線上服務整體**僅供非商業使用**。水塔、頂樓加蓋、部分路幅、高架高度與河湖深度為推估或示意，詳見 `notes/DECISIONS.md`。

---

## 專案結構

| 路徑 | 說明 |
|---|---|
| `index.html`、`web/` | 網站前端（`index.html`／`app.js` 選點與切形、`viewer.html`／`main.js` 3D 引擎、`styles.js` 16 個主題、`weather.js` 3D 雲與雨景、`snow.js` 積雪與飄雪、`festive.js` 節慶燈飾、`landmarks-geo.js` 地標庫、`rail.js`、`traffic.js`、`exporter.js`、`gen/` 瀏覽器 Worker 建包） |
| `wrangler.jsonc`、`_headers` | Cloudflare Workers 靜態部署（`somewhere.itsmigu.com`）與快取／安全標頭 |
| `data/packs/` | 內附 4 處示範資料包（象山・信義、淡水河口、九份、日月潭），來源見 [data/SOURCE.md](../data/SOURCE.md) |
| `scripts/p1/` | 全臺預烤圖磚管線（`run.py`、`fetch_addresses.py`、`build_buildings_v3.py`、`build_buildings_v4.py`、`patch_v4_islands.py`、`build_quality_map.py`、`build_poi.py`、`build_rail.py`） |
| `scripts/experiments/` | 資料補強先導實驗腳本（如 `exp_addr_enrich.py` 三城門牌／建照誤差驗證） |
| `scripts/verify/` | 各階段 Playwright 真實 GPU 視覺與功能自動驗收腳本 |
| `scripts/p2/`、`scripts/p3/` | 瀏覽器建包精度比對、三瀏覽器相容性與地名熱度腳本 |
| `docs/` | 交接與技術文件：`HANDOFF.md`（現況入口）、`EXPERIMENTS.md`（實驗總結）、`PLAN-launch.md`、`PERF.md`、`P1`–`P3` 驗證報告 |
| `notes/DECISIONS.md` | 第一至第十七輪完整設計決策與實測紀錄 |
