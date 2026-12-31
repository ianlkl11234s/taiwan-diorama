# 實際介面

在 web/places/landmark-studio 下挑選既有元件，參數順序以函式簽名為準。

|用途|實作|可比對的模型|
|---|---|---|
|廡殿、歇山下檐、雙坡|kit.js 的 hip、roofPanel|theatre、concert、gate|
|券洞與柱廊|vault、arcade、row|chengen、pine、hsinchu|
|院落與階臺|hall、steps、windows|palace、confucius、makung|
|木造站體與遮簷|station.js 的 timberStation、porch、canopy|rinan、jiji、fragrant|
|塔身、燈室|beacon.js 的 tower 和 kit.js 的 lantern|baisha、eluanbi、sandiao|
|雙廳共用基座|auditorium.js|theatre、concert|
|曲面、疊板、穹頂|各模型內以面片、slab、SphereGeometry 組合|shihsan、asia、ntm|

巢狀 frame 已含座標變換。屋面用 roofPanel 統一正法線。原始 outlines 不跟著局部縮放移動。獨立材質色碼存 palette.js，經 places/finish.js 套現有主題。新增可共用零件時要附第二個實際用途或清楚的建模需求。
