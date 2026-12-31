# 驗收
按 docs/landmark-studio/HANDOFF.md 安裝環境。執行 node tests/landmark-studio/check.mjs 和 node scripts/landmark-studio/preview.mjs，另開終端跑 python scripts/landmark-studio/capture.py ntm（替換 ID）。生成前後須同一種子、尺寸、時間、視角與圖資版本。先檢查 A 對照，再檢查 B 高角、C 背面、D 垂直、E 遠景。用 view_image 看接地、比例、辨識點、方向、路網、穿插、視覺密度。補查多個主題和同框地標。以 JSON 核算載入、建模、三角形、幾何、繪製呼叫與幀時間。檢查未過要改模型重跑，勿用 --resume 略過已變更檔。地理與視覺分別給結論。外部圖資失敗記 blocked，不拿示意底圖補。
