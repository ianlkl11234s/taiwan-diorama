#!/usr/bin/env bash
# Web copies for the non-commercial exhibition. Keep source renders outside the public tree.
set -euo pipefail
src=work/after/public
mkdir -p art
for key in pair light city River-Time Vigil Xinyi-1700-0630 Somewhere-P9 somewhere Before-the-First-Light The-River-Remembers; do
 case "$key" in
 pair) width=1728; q=21;;
 light|city) width=1280; q=21;;
 *) width=1056; q=22;;
 esac
 ffmpeg -v error -nostdin -y -i "$src/$key.mp4" -an -map_metadata -1 -vf "scale='min(iw,$width)':-2:flags=lanczos,format=yuv420p" -c:v libx264 -preset veryfast -threads 4 -crf "$q" -g 48 -movflags +faststart "art/$key.mp4"
 du -h "art/$key.mp4"
done
