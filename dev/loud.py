# 量各曲响度并把 LOUD 表写回 sound_songs.js
import subprocess,json,re
K=['ferry neon salt mud slow croc sequin sat bowl','ebb crab light step1 ticket chaseM reef foam bed','title ending freeDay freeNight mission chase heist']
T=dict(bed=-24,title=-19,ending=-17,freeDay=-29,freeNight=-29,mission=-20,chase=-17,heist=-20)
p='src/game/sound_songs.js';s=open(p,encoding='utf8').read();s0=re.sub(r'const LOUD = \{.*?\};','const LOUD = {};',s);open(p,'w',encoding='utf8').write(s0)
R=[]
for i,k in enumerate(K):
    a=','.join("['%s',%d,50]"%(x,0 if x in('title','freeDay','freeNight') else 24) for x in k.split())
    o=subprocess.run(['node','dev/shot.mjs','dev/sound.html','shots/sound-l%d'%i,'many(%s)'%a],capture_output=True,encoding='utf8').stdout
    for l in o.splitlines():
        if l.startswith('0 ['): R+=json.loads(l[2:])
B=dict(re.findall(r"export const (\w+) = \{[^\n]*?\bg: ([\d.]+), (?:kit|talk|form)",s0));L={}
for r in R:
    b=float(B[r['key']]);L[r['key']]=round(b*10**((T.get(r['key'],-18)-r['lufs'])/20),2);print(r['key'],r['lufs'],r['pk'],r['bad'],r['bs'],r['rt'],b,'->',L[r['key']])
s=s0.replace('const LOUD = {};','const LOUD = '+json.dumps(L).replace('"','')+';');open(p,'w',encoding='utf8').write(s)
