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

## #40 三個入口與五景

[PR #40](https://github.com/ianlkl11234s/taiwan-diorama/pull/40) 將 #36、#37、#38、#39 一起發行。main 084f295，[Pages 53015011968](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53015011968) 成功。2027-01-01 02:15–02:17 臺灣時間從公開網址複驗。

- 390 和 1280 像素的[首頁](https://ianlkl11234s.github.io/taiwan-diorama/web/)皆讀到[藝術放映室](https://ianlkl11234s.github.io/taiwan-diorama/art/)、[地標圖鑑](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/)、[建築對照](https://ianlkl11234s.github.io/taiwan-diorama/building-review/)。從窄螢幕實際切換建築對照的第三個鏡位及調整後視圖。入口腳本、光景、建築與地標三頁的公開檔案逐位元與發行內容一致。
- [雲過某處](https://ianlkl11234s.github.io/taiwan-diorama/art/sky/) 五景成功切換、時間軸往返、播放、暫停、畫質切換。下載畫面得到 fire-1750.jpg。觸控窄螢幕停用 WebGL 仍可切換及解碼五幅劇照。這次發行先展示互動版，五段影片另批上線。
- 下表為 WebGL 省電畫質的首尾影格差，逐畫面縮至 96×54，對上 27 列、下 11 列分別加總 RGB 絕對差並除以對應的 RGBA 樣本數。此測試只檢查畫面變動與可重現性。每秒的太陽位置與 web/solar.js 同地同時計算的最大角度差低於 0.0013°。

| 光景 | 上方 | 下方 | 時間軸回到開頭 |
| --- | ---: | ---: | ---: |
| 金邊 | 27.87 | 4.83 | 0 |
| 初透 | 17.18 | 17.56 | 0 |
| 雨歇 | 32.52 | 9.81 | 0 |
| 渡口 | 12.10 | 7.58 | 0 |
| 晚燈 | 2.68 | 11.91 | 0 |

```sh
SKY_URL=https://ianlkl11234s.github.io/taiwan-diorama/art/sky/ node scripts/verify/verify_skylight.mjs
```

同次檢查的放映室實播至 33.1679 秒，三版本互切前後讀回相同時刻。三片各回傳 HTTP 206 及指定區段的 1000 bytes，所有 27 個站內連結與圖像、五個互動展間、白沙岬街區切換及坡地建築換鏡均通過。

## #45 台南的互動光跡

[製作 #44](https://github.com/ianlkl11234s/taiwan-diorama/pull/44) · e23d542 · [發行 #45](https://github.com/ianlkl11234s/taiwan-diorama/pull/45) · main 5dd5e59 · [Pages 53016918877](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53016918877) 成功。

台灣時間 2027-01-01 02:28–02:29 回讀放映室和[《光的記憶》](https://ianlkl11234s.github.io/taiwan-diorama/art/echo/)的 HTML、日照圖集與光跡檔，和發行檔相同。1440 像素桌面與 390 像素觸控模擬均可切換三種餘光、拖動分界和時間軸、播放暫停、重設及存下 1280 × 800 JPG。兩種切片模式畫面有差異。停用 WebGL 的 320 像素視窗保留對照圖和影片入口。放映室的純光跡於 20:40 切入互動版，時間與圖層皆正確。

放映室三片實播互切後同為 33.1259 秒。三片的區間請求皆回傳 HTTP 206 及 1000 bytes，31 個站內連結與圖像及五個互動展間通過。重跑方式見 [afterglow](../../scripts/art/afterglow/README.md)。

## #47 讓同一分鐘去另一座城市

[製作 #46](https://github.com/ianlkl11234s/taiwan-diorama/pull/46) · dab6016 · [發行 #47](https://github.com/ianlkl11234s/taiwan-diorama/pull/47) · main d188806 · [Pages 53018136029](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53018136029) 成功。

台灣時間 2027-01-01 02:36–02:38 比對公開站與發行檔。兩個展間的 HTML、三份互動程式、基隆的日照圖集、封面、時間表與光跡資料一致。

- 在 390 像素觸控模式從台南到基隆，再從[保存下來的 16:01](https://ianlkl11234s.github.io/taiwan-diorama/art/echo/?place=keelung&at=961&cut=flow&gate=751&hold=long)回到台南，兩次台南取樣結果一致。測試用替代剪貼簿讀回連結，另停用剪貼簿檢查可手動選取的網址。
- 兩地在無 WebGL 2 時都能回到對照圖。台南三片實播互切至 33.1296 秒不跳時，三個 MP4 範圍讀取為 HTTP 206。放映室 32 個連結與圖像及五個舊展間通過。

這次只追加基隆的互動展示。三支完整影片、預設城市與入口維持台南。

## 直接傳送片中的一分鐘

在[放映室](https://ianlkl11234s.github.io/taiwan-diorama/art/)暫停或播放時，按「複製此刻連結」會停住畫面，記住版本和台灣時間。瀏覽器禁止剪貼簿時可從下方欄位手動複製。開啟網址會停在指定分鐘，按播放可繼續。尚未播放時會採用封面的 20:00。連結僅含公開版本和時刻。

- [從 04:00 開始對照](https://ianlkl11234s.github.io/taiwan-diorama/art/?view=pair&at=240)
- [20:30 只看光跡](https://ianlkl11234s.github.io/taiwan-diorama/art/?view=light&at=1230)
- [隔天 01:00 保留建築](https://ianlkl11234s.github.io/taiwan-diorama/art/?view=city&at=1500)

沿用互動展間的時間格式。at 為從首日零時起算的分鐘數，240 到 1680 含首尾。影片每一幀經過一分鐘，每秒 30 幀。以目前幀換算時間，並把相同的時間與版本帶到「拖開建築，調整餘光」。原影片檔與下載網址不變。

```sh
export BASE=https://ianlkl11234s.github.io/taiwan-diorama/
node scripts/verify/verify_screening_links.mjs
node scripts/verify/verify_screening.mjs
```

### 公開站驗收

[影片連結 #55](https://github.com/ianlkl11234s/taiwan-diorama/pull/55) · d207e47 · [發行 #56](https://github.com/ianlkl11234s/taiwan-diorama/pull/56) · main 15948a2 · [Pages 53023728203](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53023728203)

台灣時間 2027-01-01 03:17–03:19 回讀公開站。放映室 HTML 與建置輸出一致。從桌機複製、以手機模式開啟兩個不同的凌晨四點、入夜光跡和隔天凌晨建築畫面，核對了對應影格時間、版本、暫停狀態和互動連結。停用剪貼簿時顯示手動複製欄位。另實播並切換三片，三次皆在第 33.2057 秒，三個網址的區間請求皆為 HTTP 206 且取得指定的 1000 bytes。32 個站內資源與連結可讀，手機及桌機首頁都有三個展覽入口。

Pages 和自訂網域分開部署。當時自訂網域的 /landmarks/ 回傳 404，本次沒有 Cloudflare 部署憑證。請用上方的 Pages 連結。
