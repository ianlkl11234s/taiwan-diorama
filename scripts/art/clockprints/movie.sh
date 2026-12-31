set -eu
cd "$(dirname "$0")"
node movie.mjs
ffmpeg -v error -y -framerate 24 -i walk/%03d.jpg -vf 'scale=1440:810:out_color_matrix=bt709,format=yuv420p' -color_primaries bt709 -colorspace bt709 -color_trc bt709 -c:v libx264 -crf 16 -preset fast -movflags +faststart Vigil.mp4
