#!/usr/bin/env bash
# Run from the repository root after capture.mjs and routes.py.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"
cd "${OUT:-work/after}"
python3 "$src/plates.py"
g++ -std=c++17 -O3 -ffast-math -march=native "$src/light.cpp" -o light
mkdir -p public
for name in city light; do
  test -p "$name.pipe" || mkfifo "$name.pipe"
done
encode_layer(){
  ffmpeg -nostdin -v error -y -f rawvideo -s 1280x800 -pix_fmt rgb24 -r 30 -i "$1.pipe" \
    -vf "scale=1280:800:out_color_matrix=bt709,format=yuv420p" -color_primaries bt709 -colorspace bt709 -color_trc bt709 \
    -c:v libx264 -crf 16 -preset veryfast -threads 2 -movflags +faststart "public/$1.mp4"
}
encode_layer city &
c=$!
encode_layer light &
l=$!
./light
wait "$c"
wait "$l"
python3 "$src/titles.py"
ffmpeg -nostdin -v error -y -i public/city.mp4 -i public/light.mp4 \
  -filter_complex "[0:v]scale=960:600:flags=lanczos[left];[1:v]scale=960:600:flags=lanczos[right];[left][right]hstack,pad=1920:784:0:92:color=0x080f18,ass=clock.ass,format=yuv420p" \
  -c:v libx264 -crf 17 -preset veryfast -threads 4 -movflags +faststart public/pair.mp4
