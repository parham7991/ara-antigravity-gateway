#!/usr/bin/env python3
"""Create the local social preview for the ARA Gateway website (requires Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
S = 2
im = Image.new('RGB', (1200*S, 630*S), '#091621')
d = ImageDraw.Draw(im)
def xy(points): return [(int(x*S),int(y*S)) for x,y in points]
def rect(box, color, radius=0, outline=None, width=1):
    box=tuple(int(x*S) for x in box)
    d.rounded_rectangle(box,radius=radius*S,fill=color,outline=outline,width=width*S)
def text(pos, label, size, color, bold=False):
    f='/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if bold else '')+'.ttf'
    d.text((pos[0]*S,pos[1]*S),label,font=ImageFont.truetype(f,size*S),fill=color)
# Product mark and ARA parent endorsement.
rect((56,44,98,86),'#e5f8f7',8)
mark = Image.open(Path(__file__).with_name('brand-mark.png')).convert('RGBA').resize((34*S,34*S), Image.Resampling.LANCZOS)
im.paste(mark, (60*S,48*S), mark)
text((109,46),'Antigravity Gateway',22,'#f4fbfd',True)
text((109,75),'by ARA TM',11,'#b4c8d0')
text((60,147),'OPEN SOURCE   /   LOCAL FIRST',13,'#7fe4dd',True)
text((55,190),'Your models.',62,'#f4fbfd',True)
text((55,269),'Your rules.',62,'#63e5da',True)
text((55,348),'Inside Antigravity.',48,'#f4fbfd',True)
text((60,455),'More models. A safer route.',20,'#b4c8d0')
text((60,559),'antigravity-gateway.aratm.tech',15,'#b4c8d0')
rect((704,108,1138,525),'#102c3c',12,'#315669')
# A stack of isometric routing layers: a conceptual illustration, not a product screenshot.
for (x,y,c,side) in [(901,359,'#173b53','#0b2533'),(901,327,'#1768b0','#0f5287'),(901,295,'#2789a3','#1b6d80'),(901,263,'#32bfb9','#168e8d'),(901,231,'#d5f6f5','#94c8c9')]:
    top=[(x-140,y),(x+10,y-68),(x+150,y+3),(x,y+75)]
    side1=[(x-140,y),(x,y+75),(x,y+88),(x-140,y+13)]
    side2=[(x,y+75),(x+150,y+3),(x+150,y+16),(x,y+88)]
    d.polygon(xy(side1),fill=side);d.polygon(xy(side2),fill=side);d.polygon(xy(top),fill=c)
text((732,130),'A LOCAL GATEWAY',13,'#b4d8dc',True)
text((1030,130),'ARA / 3.7',12,'#63e5da',True)
d.line(xy([(732,165),(1108,165)]),fill='#416270',width=S)
text((732,475),'YOUR MODELS. YOUR ROUTE.',13,'#d4f7f6',True)
im.resize((1200,630),Image.Resampling.LANCZOS).save(Path(__file__).resolve().parents[1]/'assets/og.png',optimize=True)
