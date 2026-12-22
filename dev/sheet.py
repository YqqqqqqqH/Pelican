import sys,glob
from PIL import Image
o,c,*fs=sys.argv[1:]; c=int(c); fs=[f for p in fs for f in sorted(glob.glob(p))]; r=-(-len(fs)//c); w=1920//c; h=w*9//16
W=Image.new('RGB',(w*c,h*r))
for i,f in enumerate(fs): W.paste(Image.open(f).convert('RGB').resize((w,h),Image.LANCZOS),((i%c)*w,(i//c)*h))
W.save(o)
