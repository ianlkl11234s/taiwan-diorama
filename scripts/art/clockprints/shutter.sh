set -euo pipefail
cd "$(dirname "$0")"
g++ -O3 -ffast-math shutter.cpp -o shutter
node -e "console.log(require('./times.json').night.join(' '))" > night.txt
ffmpeg -v error -i plates/%02d.jpg -frames:v 49 -f rawvideo -pix_fmt rgb24 - | ./shutter | ffmpeg -v error -y -f rawvideo -s 1440x810 -pix_fmt rgb24 -r 24 -i - -vf 'scale=1440:810:out_color_matrix=bt709,format=yuv420p' -color_primaries bt709 -colorspace bt709 -color_trc bt709 -c:v libx264 -crf 16 -preset fast -movflags +faststart 'River-Time.mp4'
