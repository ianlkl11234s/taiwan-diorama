#!/bin/zsh
# 效能量測：用 agent-browser 的有視窗模式（真實 GPU）開模型頁，呼叫 __diorama.perf()，
# 量「載入到可互動、環繞 10 秒的 FPS（平均／1% low）、拉時間滑桿的 frame time、三角形與 draw calls、記憶體」。
#
# 用法（先開伺服器，例：python3 scripts/serve.py --port 4384）：
#   scripts/perf_bench.sh <標籤> [pack ...]
#   LABEL 會寫進輸出檔名：docs/perf/<標籤>_<pack>.json
# 環境變數：URL（預設 http://127.0.0.1:4384/web/viewer.html）、DPR（預設 2，模擬 Retina）、
#           STYLE（預設 white）、RUNS（每個 pack 量幾次，預設 2，取第 2 次以上，避開第一次的著色器編譯）
#
# 注意：rAF 受螢幕更新率上限（60／120 Hz），視窗被蓋住或機器忙時也會被節流，所以另量「GPU 每格毫秒」
# （連畫 n 格後讀回 1 像素、等 GPU 做完）當主要指標。自動化瀏覽器的像素比固定是 1，所以用 perf({dpr}) 在頁面裡強制。
set -e
LABEL=${1:?用法：perf_bench.sh <標籤> [pack ...]}; shift
PACKS=("$@"); (( $#PACKS )) || PACKS=(xiangshan-xinyi tamsui-estuary)
URL=${URL:-http://127.0.0.1:4384/web/viewer.html}
DPR=${DPR:-2}; STYLE=${STYLE:-white}; RUNS=${RUNS:-2}
OUT=$(cd "$(dirname $0)/.." && pwd)/docs/perf
mkdir -p $OUT
ab() { perl -e 'alarm shift; exec @ARGV' ${T:-90} agent-browser --session diorama-perf "$@"; }
# 視窗被其他視窗蓋住時 Chrome 會把 rAF 降到 30 Hz，關掉背景節流
ARGS="--disable-backgrounding-occluded-windows,--disable-renderer-backgrounding,--disable-background-timer-throttling"
ab close >/dev/null 2>&1 || true; sleep 3
ab --headed --args "$ARGS" set viewport 1440 900 >/dev/null
for PK in $PACKS; do
  for i in $(seq 1 $RUNS); do
    ab --headed --args "$ARGS" open "$URL?pack=$PK&r=$i" >/dev/null; sleep 3
    for _ in {1..60}; do [[ $(ab eval "!!(window.__diorama && __diorama.ready)" 2>/dev/null | tail -1) == true ]] && break; sleep 1; done
    sleep 2
    ab eval "__diorama.setStyle('$STYLE'); __diorama.setGlass(true); 'ok'" >/dev/null
    R=$(T=120 ab eval "__diorama.perf({dpr: $DPR})" | tail -1)
    # agent-browser 回傳的是 JSON 字串（外層再包一次引號）
    python3 -c "import json,sys; r=json.loads(json.loads(sys.argv[1])); r['run']=int(sys.argv[2]); print(json.dumps(r, ensure_ascii=False))" "$R" $i > $OUT/${LABEL}_${PK}.run$i.json
    python3 -c "import json,sys; r=json.load(open(sys.argv[1])); o=r['orbit']; s=r['slider'] or {}; print(f\"{sys.argv[2]:<18} run{r['run']} 載入 {r['load_ms']['interactive']} ms｜環繞 GPU {o['gpu_ms_per_frame']} ms/格＝{o['fps_gpu_bound']} fps｜rAF {o['fps_avg']} fps（1% low {o['fps_1pct_low']}）｜滑桿 GPU {s.get('gpu_ms_per_frame')} ms/格，rAF {s.get('ms_avg')} ms（p99 {s.get('ms_p99')}）｜{r['per_frame']['triangles']/1e3:.0f}k 三角形 {r['per_frame']['calls']} calls｜heap {r['js_heap_mb']} MB｜GPU 估 {r['gpu_mem_est_mb']['total']} MB\")" $OUT/${LABEL}_${PK}.run$i.json $PK
  done
done
