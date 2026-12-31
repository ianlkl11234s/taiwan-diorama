# C 線交接

## 第一批

- 首頁由 A 在「探索臺灣」放相對連結 `../landmarks/`（從 web/index.html 算起）。網域若掛在子路徑請保留相對路徑。靜態圖鑑位於 public/landmarks，Vite build 自動複製至 dist/landmarks。圖鑑使用兩個小型展示圖及地圖深連結。原始驗收圖留在 work/landmark-studio。正式地圖在接入前仍使用舊模型。
- registry、模型及占地位於 web/places/landmark-studio。先執行 `node scripts/landmark-studio/preview.mjs`，開 `http://127.0.0.1:4391/web/places/landmark-studio/?id=chengen`。加 &before 對照，&all 同時載入框內工作室地標。開發伺服器請用 /landmarks/index.html 檢查圖鑑。正式 build 測 /landmarks/。
- `git apply --check docs/landmark-studio/integration.patch` 只檢查。由 A 審閱接入，補丁預設只有 viewer 查詢參數 studio=all 或 studio=個別ID 才啟用，不會自動在正式地圖出現。讓首頁自動載入前，先確認與 B 的裁切及 A 的光影共同驗收。若要預設開啟，請在 registry.js 將無參數模式對應到 all，保留空值作舊版開關。請勿將研究狀態直接當作上線許可。
- 已查 [PR #27](https://github.com/ianlkl11234s/taiwan-diorama/pull/27)。保護總統府、中正紀念堂、臺北大巨蛋、桃園巨蛋、國父紀念館、臺南美術館兩館。兩廳院與中正紀念堂是不同建築，勿按整個園區排除。無任何水體、共用 renderer、主入口、正式圖磚或通用建物修改。
- B 只使用已核對的 individual outlines。東、南公尺，origin = WGS84 center，禁止套兩次 angle。模型由既有場所介面掛載，先生成成功才移除重疊房屋。三座新燈塔沿用 beacons 介面取代示意塔，無獨立光影。保留既有地標 ID，避免重複。
- 尚未部署。地名及屋頂平面有來源，立面、尺寸及裝飾為估算。細節見 catalog.json 的 research。權利依 data/SOURCE.md，限非商業用途。

## 第二批地面檢查

已在 25 份固定視窗的原始 pack 核對基座，依車道寬度、池塘和鄰棟收窄兩廳院、故宮、三貂角、香山、日南、澎湖天后宮和舊臺中站。交給 B 的 exclusions.geojson 是個別輪廓與重疊門檻，不可按聯集包絡清除，三貂角是估計包絡，現有資料未移除任何建物。geo-report.json 的索引只對這批 pack 有效。平面測試不保證未來圖資或地下設施。所有屋面、幾何修正都在 C 的目錄，尚待第二輪視覺確認。
