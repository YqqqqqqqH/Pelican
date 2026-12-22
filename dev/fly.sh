# 并行截取飞行段：bash dev/fly.sh 前缀
P=$1; W="--size=1280x720"
G='(()=>{const S=__sim;document.body.className="ready clean";S.go(1440,11,0);let g=0;const T=TT;while(!(S.track.wrap(S.r.s)<700&&S.track.wrap(S.r.s)>=T)&&g++<4000)S.run(1/60);S.run(.0001);S.shot("SH",UU);return [S.frame(3),S.r.y,S.r.v]})()'
g(){ echo "$G" | sed "s/TT/$1/;s/SH/$2/;s/UU/$3/"; }
node dev/shot.mjs "index.html?test=1" shots/$P-a "$(g 4 lip .5)" "$(g 25 glide .5)" "$(g 48 under .5)" $W 2>&1 | grep -v X4122 | grep -v 404 &
node dev/shot.mjs "index.html?test=1" shots/$P-b "$(g 76 scoop .2)" "$(g 88 scoop .5)" "$(g 96 scoop .8)" $W 2>&1 | grep -E '^[0-9]' &
node dev/shot.mjs "index.html?test=1" shots/$P-c "$(g 115 climb .5)" "$(g 137 landing .5)" "$(g 180 fishy .5)" $W 2>&1 | grep -E '^[0-9]' &
wait
