# 對位
用 web/gen/geom.js 的 tmerc(...center).fwd(lon,lat) 轉東、北公尺，足跡存 [east,-north]，尚未套旋轉。模型局部 +z 為正面，angle 是繞 +y 的度數，正面方位角 180-angle。先檢查垂直投影與建築基底，塔頂可能因視差偏離。舊站體常有多個外框，附屬月台與鄰屋分開。sites.json 的 outlines 與建物重疊比例決定 omit，不能把取景範圍拿來清場。以原 place ID 覆蓋精修，避免雙份。不要自行添加地表或移動路網。檢查 viewer 的 places().heights、遮罩、道路邊、水域與邊界裁切。更新後重跑排除資料匯出。
