#!/bin/bash
# bash dev/flora.sh 前缀 "V.S(...)" ...  植被截图（第 0 张是加载辅助，丢弃）
p=$1; shift; MOD=${MOD:-flora} bash dev/w.sh $p "import('/dev/flora_h.js').then(()=>1)" "$@"; rm -f shots/w/$p-0.png; python dev/sheet.py shots/w/$p.jpg ${C:-2} "shots/w/$p-*.png"
