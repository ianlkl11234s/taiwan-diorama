# 隔離建築實驗紀錄

基底 b34c8ec。Cloud 2026-12-31。正式佇列與建包輸入維持唯讀。

1. 下載並核對 v7、v1、v2，重讀全臺 5,580 張 z14。來源探測與重算值見 research.json 和 census.json。
2. 以 Vite 的記憶體轉換掛接真實 Worker 與 viewer，輸出僅在 work/evidence。首輪大稻埕測到逐棟量體過於整齊，降低增建比例。SwiftShader 每幀耗時數秒，改測 Mesa。
