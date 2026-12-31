set -eu
cd "$(dirname "$0")"
node scene.mjs
g++ -O3 -ffast-math -march=native -fopenmp light.cpp -o light
OMP_NUM_THREADS=3 ./light | ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 1440x810 -r 24 -i - -vf 'scale=1440:810:out_color_matrix=bt709,format=yuv420p' -color_primaries bt709 -colorspace bt709 -color_trc bt709 -c:v libx264 -crf 16 -threads 3 -preset veryfast -movflags +faststart 'Before-the-First-Light.mp4'
