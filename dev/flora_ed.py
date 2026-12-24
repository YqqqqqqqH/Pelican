import sys,re
f,*pairs=sys.argv[1:]
s=open(f,encoding='utf8').read()
for i in range(0,len(pairs),2):
    a,b=pairs[i],pairs[i+1]
    if s.count(a)<1: print('NOT FOUND',a[:80]); continue
    s=s.replace(a,b)
open(f,'w',encoding='utf8',newline='\n').write(s)
