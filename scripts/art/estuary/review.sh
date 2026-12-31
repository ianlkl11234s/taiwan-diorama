set -eu
cd "$(dirname "$0")"
for name in Before-the-First-Light The-River-Remembers; do
  until ffprobe -v error -show_entries stream=duration "$name.mp4" 2>/dev/null | grep -q '24.000000'; do sleep 2; done
  ffprobe -v error -show_entries stream=width,height,duration,nb_frames,codec_name "$name.mp4"
  ffmpeg -xerror -v error -i "$name.mp4" -vf "select='eq(n,48)+eq(n,213)+eq(n,289)+eq(n,335)+eq(n,398)+eq(n,539)',scale=458:-2,tile=2x3" -frames:v 1 -q:v 2 -y "$name.jpg"
  ffmpeg -xerror -v error -i "$name.mp4" -vf "scale=896:504:flags=lanczos" -c:v libx264 -g 12 -crf 20 -preset veryfast -threads 2 -movflags +faststart -y "$name-small.mp4"
done
