#!/bin/bash
# bash dev/fauna.sh 前缀 "表达式"… ：装好 dev/fauna_g.js 再跑，结果 shots/g/fauna_前缀.jpg
p=$1; shift; MOD=${MOD:-fauna} CUT=3000 timeout ${T:-170} bash dev/g.sh fauna_$p "import('/dev/fauna_g.js').then(()=>1)" "$@"; rm -f shots/g/fauna_$p-0.png; python dev/sheet.py shots/g/fauna_$p.jpg ${C:-2} "shots/g/fauna_$p-*.png"
