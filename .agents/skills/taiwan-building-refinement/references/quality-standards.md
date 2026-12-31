# 品質標準

以 ID、原輪廓、地點、座標、相同版次為鍵。精修前後保存 JSON。切框邊緣、洞、多邊形、懸空層、塔身、地標和手工資料優先排除。異期影像、門牌偏移、屋頂視差、地下車站或馬賽克都可能造成誤判。

|層級|可執行處置|
|---|---|
|confirmed|可重現的模型內部矛盾或人工複核的獨立佐證。只有範圍和來源明確且通過保護檢查才能建立校正，不能自動拆除|
|probable|針塔、門牌面積、道路或鄰房相交超過門檻。回查門牌、建照、建物部件與地上層|
|unknown|可能為庭院、操場、防火巷、山坡入口、停車場或年代差。保留原狀|

數值門檻以 scripts/building-evidence/audit.js 為準。看母棟、附加物、屋頂和水塔索引是否仍正確。面積須為正、頂點有限、坡頂投影面積等於足跡、孔洞無三角形跨越。新增密度規則先確認沒有吃掉人行空間。每輪跑 `node --test tests/building-evidence/*.test.mjs`，再跑既有校園、聚落、街屋、屋面與高度檢查。QA 在原始包，真正套用在校園與地標之後，兩者不可混計。

## 回放與來源精度

- 先跑 `node scripts/building-evidence/review/seams.mjs` 和 `node scripts/building-evidence/review/known.mjs`。以全球整數坐標逐 ID 比對跨磚副本，區分量化、頂點簡化及面積不符。沒有鄰磚副本時先查它是否真的跨界。
- 針對已有官方內環的固定基底跑 `python scripts/building-evidence/review/verify.py`。舊版候選失效時先看 diff，禁止直接變更版本欄使驗證過關。生成新候選後還需重驗。
- 全批結束跑 `python scripts/building-evidence/review/roundtrip.py`。逐框重建 Worker 結果、重算可套用清單、檢查原環未變與母棟 ID、樓高、數量、面積並再次 QA。可直接重跑，重用通過且指紋未變的框。此步只證明模型內一致性。
- 先讀 docs/building-evidence/HANDOFF.md。整合 patch 由下一輪經授權者在獨立副本驗證。實驗預覽不需要套用 patch。
