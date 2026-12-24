# 山影图：python tools/world/view.py [x0 z0 x1 z1]
import numpy as np, sys, os
from PIL import Image
d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'out'); NX,NZ,C=2048,1344,4.6875
h=np.fromfile(d+'/height.f32','<f4').reshape(NZ,NX); ice=np.fromfile(d+'/ice.f32','<f4').reshape(NZ,NX)
gz,gx=np.gradient(h,C); n=np.sqrt(gx*gx+gz*gz+1); s=np.clip((gx*.6+gz*.45+.66)/n,0,1)
st=[(-60,(20,50,90)),(-1,(60,130,150)),(0,(220,205,165)),(60,(205,185,145)),(250,(165,135,100)),(500,(130,125,85)),(750,(140,140,110)),(950,(150,145,140)),(1300,(235,240,245))]
col=np.stack([np.interp(h,[a for a,_ in st],[b[i] for _,b in st]) for i in range(3)],-1)
X=np.arange(NX)*C-4800; e=np.clip((X-2850)/500,0,1)[None,:,None]*(h>0)[...,None]*np.clip((800-h)/200,0,1)[...,None]; col=col*(1-e)+np.array([50,95,45])*e
col=col*(1-ice[...,None])+np.array([225,238,250])*ice[...,None]; col=col*(.25+.95*s[...,None])
im=Image.fromarray(np.clip(col,0,255).astype('u1'))
if len(sys.argv)>4:
    a=[float(v) for v in sys.argv[1:5]]; im=im.crop([int((a[0]+4800)/C),int((a[1]+3150)/C),int((a[2]+4800)/C),int((a[3]+3150)/C)]); k=1400/im.width; im=im.resize((1400,int(im.height*k)))
im.save('shots/world.jpg',quality=88); print(h.min(),h.max())
