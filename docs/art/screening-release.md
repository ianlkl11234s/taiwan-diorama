# 放映室與地標圖鑑的公開驗收

2027-01-01 台灣時間。檢查使用無登入狀態的 Chromium，手機版以觸控模式模擬。以下為當時的版本與線上結果，往後可依本頁末尾的命令重跑。

| 公開版 | dev 的來源 | main 與部署 |
| --- | --- | --- |
| [藝術放映室](https://ianlkl11234s.github.io/taiwan-diorama/art/) | [#31](https://github.com/ianlkl11234s/taiwan-diorama/pull/31) · 8342762 | [#32](https://github.com/ianlkl11234s/taiwan-diorama/pull/32) · c18549c · [成功](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53011964414) |
| [地標圖鑑](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/)與[首頁](https://ianlkl11234s.github.io/taiwan-diorama/web/) | #27 建物證據與工具、#33 首批圖鑑、#34 兩入口 · 4dae1c9 | [#35](https://github.com/ianlkl11234s/taiwan-diorama/pull/35) · 6d32e83 · [成功](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53012742800) |

## #35 公開站複驗

- 放映室同步對照按「入夜」後實播，暫停，再切換建築、光跡、對照。三次讀回播放位置均為 33.1425 秒。
- 三支無聲 MP4 皆支援 Range。分別讀取 123456–124455 位元組，均回傳 HTTP 206 與 1000 bytes。建築版共 18,833,674 bytes，光跡版 14,817,964 bytes，對照版 16,709,463 bytes。
- 25 個同站連結與圖像 HEAD 成功。另開時間切片、人群聚散、河岸雙片、構圖作品集與紙上城市，檢查互動內容載入與窄螢幕寬度。
- 390 像素觸控視窗由手機入口打開圖鑑，搜尋白沙岬只留下 1 張卡，切換至街區並解碼影像。桌機入口網址和手機入口一致。圖鑑當時有 5 座，正式地圖仍是舊版，建築對照尚未開放。#35 不更改水體和主場景渲染。
- 另於本機驗收 390 及 1280 像素圖鑑、25 個隔離模型座標與尺寸，及 #27 的 33 項 Node 和 18 項 Python 測試。

```sh
BASE=https://ianlkl11234s.github.io/taiwan-diorama/ node scripts/verify/verify_screening.mjs
```

試片的人流與殘光規則見 [afterglow](../../scripts/art/afterglow/README.md)。舊有的離線腳本和私用預覽只供重製，網站發行版直接放在 art 資料夾。
