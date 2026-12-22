# sh dev/bshot.sh 前缀 "表达式"...  建筑截图拼 2 列
p=$1; shift; rm -f shots/_$p-*.png; node dev/shot.mjs dev/buildings.html shots/_$p "$@" 2>&1 | grep -v "X3577\|404" | cut -c1-1500; python dev/sheet.py shots/buildings-$p.jpg 2 "shots/_$p-?.png"; rm -f shots/_$p-*.png
