from pathlib import Path
import json, os
camera=json.loads(Path('camera.json').read_text())
center=(camera['lon'],camera['lat'])
place=os.getenv('PLACE') or ('臺南中西區' if center==(120.2025,22.993) else '某處')
if len(place)>7 or any(x in place for x in '{}\\\r\n'):
    raise ValueError('Use a short plain place name')
def tc(frame):
    k=round(frame*100/30)
    return f'0:00:{k//100:02}.{k%100:02}'
content="""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 784
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: main,Noto Serif CJK TC,45,&H00E9F3FF,&HFFFFFF,&H000000,&H000000,0,0,0,0,100,100,4,0,1,0,0,4,0,0,0,1
Style: tag,Noto Sans CJK TC,33,&H00BDC1B5,&HFFFFFF,&H000000,&H000000,0,0,0,0,100,100,3,0,1,0,0,4,0,0,0,1
Style: stamp,DejaVu Sans Mono,46,&H009FC6FB,&HFFFFFF,&H000000,&H000000,0,0,0,0,100,100,1,0,1,0,0,6,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
def add(first,end,style,x,y,caption):
    global content
    content+=f'Dialogue: 0,{tc(first)},{tc(end)},{style},,0,0,0,,{{\\pos({x},{y})}}{caption}\n'
add(0,1441,'main',40,46,'人走了以後，光還在')
add(0,1441,'tag',1228,46,place+'　／　模擬人流')
add(0,1441,'tag',40,736,'01　街廓與行人')
add(0,1441,'tag',1000,736,'02　光的足跡')
for i in range(0,1441,5):
    t=(240+i)%1440
    add(i,i+5,'stamp',1870,46,f'{t//60:02}:{t%60:02}')
add(1200,1441,'tag',1600,46,'翌日')
Path('clock.ass').write_text(content)
