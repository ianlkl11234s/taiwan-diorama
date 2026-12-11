#!/bin/zsh
# 拍「四種風格 × 日／夜」8 張預覽（同一個 3/4 斜俯視 hero 視角、不含 UI）。
# 前提：已用 README 的指令在 4380 開好靜態伺服器。
# 用法：zsh scripts/02_capture.sh [輸出資料夾，預設 renders/preview]
# 環境變數：URL（預設 4380）、VIEW（hero／close，預設 hero）、STYLES（預設 "white fog resin"）、
#           DNS（預設 "day night"）、PREFIX（檔名前綴，例如 close_）
set -e
HERE=${0:A:h}
OUT=${1:-$HERE/../renders/preview}
mkdir -p $OUT
URL=${URL:-http://127.0.0.1:4380/web/viewer.html}   # 第五輪起 /web/ 是選地點外層，模型頁是 viewer.html
SES=diorama-capture-$$
ARGS="--enable-unsafe-swiftshader,--use-gl=angle,--use-angle=swiftshader,--ignore-gpu-blocklist,--enable-webgl"
# 每次呼叫 90 秒上限（macOS 沒有 timeout），唯一 session 名
ab() { perl -e 'alarm shift; exec @ARGV' 90 agent-browser --session $SES "$@"; }

ab --args $ARGS set viewport 1400 900 >/dev/null
ab --args $ARGS open $URL >/dev/null
[[ $(ab eval "!!document.createElement('canvas').getContext('webgl2')") == true ]] || { echo "沒有 WebGL2"; exit 1; }
for i in {1..30}; do [[ $(ab eval "!!(window.__diorama && window.__diorama.ready)") == true ]] && break; sleep 1; done
ab eval "window.__diorama.clean(true)" >/dev/null
VIEW=${VIEW:-hero}
for st in ${=STYLES:-white fog resin}; do
  for dn in ${=DNS:-day night}; do
    [[ $dn == night ]] && on=true || on=false
    ab eval "window.__diorama.setStyle('$st'); window.__diorama.setNight($on, true); window.__diorama.setView('$VIEW')" >/dev/null
    sleep 3
    ab eval "window.__diorama.renderNow()" >/dev/null
    sleep 2
    ab screenshot $OUT/${PREFIX}${st}_${dn}.png >/dev/null
    echo "  $OUT/${PREFIX}${st}_${dn}.png"
  done
done
ab close >/dev/null 2>&1 || true
