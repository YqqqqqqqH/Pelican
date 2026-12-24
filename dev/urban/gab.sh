# bash dev/urban/gab.sh [宽x高] [q]：真游戏里交替开关本模块，GPU 计时查询（每机位 N 轮）取中位数差；空跑时才可信
a=("await import('/dev/urban/gab.js')"); for v in ${V:-"-1950,-520,.4,10" "-2560,-200,1,10" "-2500,200,2.2,17.6" "-2100,120,1.2,21" "-1400,-650,-2.4,10" "-2520,580,-.6,10"}; do a+=("GAB($v)"); done
node dev/shot.mjs "peru.html?test&q=${2:-2}&m=${MOD:-roads,urban,rural,flora}" shots/w/urban_gab --wait=30 --timeout=150000 --size=${1:-2560x1440} "${a[@]}" 2>&1 | grep -v "useProgram\|404\|X3577\|X4\|^$" | cut -c1-400
nvidia-smi --query-gpu=utilization.gpu,clocks.gr --format=csv,noheader
