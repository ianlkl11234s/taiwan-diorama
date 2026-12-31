// 同一組 WebGL 原始畫格製作帶章名版，不重新壓縮已輸出的無字影片。
import {execFileSync} from 'node:child_process';
import {acts} from '../../web/kinetic.js';
const dir='work/kinetic';
const fonts='/usr/share/fonts/opentype/noto/Noto';
const slate='0x193f3f', rust='0xad5c3e', paper='0xf6f2e8';
const text=(label,x,y,size,color=slate,face='Sans',extra='')=>
  `drawtext=fontfile=${fonts}${face}CJK-Regular.ttc:text='${label}':x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}${extra}`;
const sites=['象山・信義','象山・信義','九份','象山・信義','日月潭','日月潭'];
const filters=[
  'pad=960:800:0:0:'+paper,
  text('某處',30,745,26,slate,'Serif'),text('S O M E W H E R E',100,754,12),
  'drawbox=x=239:y=746:w=1:h=28:c=0x9ba497:t=fill',
  text('P 0 9',850,738,12,rust),
];
for(const [i,[,title]] of acts.entries()){
  const only=`:enable='between(n,${i*100},${i*100+99})'`;
  filters.push(text('0'+(i+1),264,752,16,rust,'Sans',only),
    text(title.split('').join(' '),305,746,25,slate,'Serif',only),
    text(sites[i], '930-tw', 756,17,slate,'Sans',only),
    `drawbox=x=${i*160}:y=720:w=160:h=3:c=${rust}:t=fill${only}`);
}
const preview=process.argv.includes('--sample');
const args=preview ? ['-i',dir+'/frames/0050.jpg','-frames:v','1','-vf',filters.join(','),'-q:v','2',dir+'/sample.jpg'] :
  ['-framerate','20','-i',dir+'/frames/%04d.jpg','-frames:v','600','-vf',filters.join(','),
    '-c:v','libx264','-threads','3','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/Somewhere-P9-screening.mp4'];
execFileSync('ffmpeg',['-v','error','-y',...args]);
