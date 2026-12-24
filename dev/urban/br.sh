# bash dev/urban/br.sh [宽x高] [质量]：八个机位的分项 GPU 毫秒
a=(); for v in "-1950,1.6,-520,.4,.05,10" "-1950,60,-520,2.4,-.5,10" "-2100,25,120,1.2,-.25,10" "-1300,40,-420,-2.4,-.25,10" "-1900,250,0,-2.2,-.45,10" "-2560,2,-200,1,.1,10" "-2100,120,120,-2,-.4,21"; do a+=("(await import('/dev/urban/look.js'), await V.at($v), await BR(${N:-14}, ${K:-undefined}))"); done
node dev/shot.mjs "world.html?q=${2:-2}&m=urban" shots/w/urban_br --wait=60 --size=${1:-2560x1440} "${a[@]}" 2>&1 | grep -v "useProgram\|404\|X3577\|X4\|^$" | cut -c1-400
