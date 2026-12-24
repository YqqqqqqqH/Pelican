# 布局图：python tools/world/viewmap.py x0 z0 x1 z1 out
import json,sys,os,numpy as np
from PIL import Image,ImageDraw
d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'out'); J=json.load(open(d+'/layout.json',encoding='utf8')); a=[float(v) for v in sys.argv[1:5]]; W=1500; k=W/(a[2]-a[0]); Hh=int((a[3]-a[1])*k)
f=d+('/height2.f32' if os.path.exists(d+'/height2.f32') else '/height.f32'); h=np.fromfile(f,'<f4').reshape(1344,2048); C=4.6875
gz,gx=np.gradient(h,C); s=np.clip((gx*.6+gz*.45+.66)/np.sqrt(gx*gx+gz*gz+1),0,1); v=np.where(h>0,(110+130*s),70).astype('u1'); im=Image.fromarray(v).crop([(a[0]+4800)/C,(a[1]+3150)/C,(a[2]+4800)/C,(a[3]+3150)/C]).resize((W,Hh),3).convert('RGB'); D=ImageDraw.Draw(im); q=lambda p:((p[0]-a[0])*k,(p[1]-a[1])*k)
col={'centro':(214,160,70),'miraflores':(150,175,205),'barranco':(205,110,110),'popular':(190,170,150),'cerro':(190,100,60),'campo':(110,150,70),'andes':(170,110,70),'inca':(150,140,120),'selva':(130,100,60)}
for l in J['F']+J['L']: D.polygon([q(p) for p in l['P']],fill=col.get(l['d'],(180,150,120)),outline=(40,35,30))
for e in J['E']: D.line([q(J['N'][e[0]]),q(J['N'][e[1]])],fill=(250,240,120) if e[2] in('ave','hw') else (245,245,245) if e[2]!='track' else (150,130,90),width=max(1,int(e[3]*k*.7)))
im.save(sys.argv[5],quality=88)
