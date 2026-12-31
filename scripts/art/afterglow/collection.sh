#!/usr/bin/env bash
set -eu
# Copy only finished, owner-viewable works into the isolated serving directory.
cd work
mkdir -p after/public
cp ../scripts/art/afterglow/player.html after/public/index.html
cp time/{Somewhere-Time.html,Somewhere-Time.zip,Estuary.jpg,Vigil-still.jpg,River-Time.mp4,Vigil.mp4} after/public/
cp tide/{Somewhere-Tide.html,Tide-study.zip,The-River-Remembers.mp4,Before-the-First-Light.mp4} after/public/
cp kinetic/{Somewhere-P9.html,Somewhere-P9.zip,Somewhere-P9.mp4} after/public/
cp exhibit/{Somewhere-collection.html,P7.jpg,P8.jpg} after/public/
cp release/Xinyi-1700-0630.mp4 art-direction/videos/somewhere.mp4 after/public/
for film in The-River-Remembers Somewhere-P9 Xinyi-1700-0630 somewhere; do
 ffmpeg -v error -y -ss 6 -i "after/public/$film.mp4" -frames:v 1 -vf 'scale=704:-2' -q:v 3 "after/public/$film.jpg"
done
