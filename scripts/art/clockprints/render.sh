set -euo pipefail
cd "$(dirname "$0")"
mkdir -p plates
node coast.mjs
g++ -O3 -ffast-math -fopenmp -march=native coast.cpp -o coast
OMP_NUM_THREADS=3 ./coast | ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 1440x810 -i - -start_number 0 -pix_fmt yuvj444p -q:v 2 plates/%02d.jpg
