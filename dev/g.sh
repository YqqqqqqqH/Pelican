#!/bin/bash
# bash dev/g.sh 前缀 "表达式"… ：在真正的游戏（peru.html?test）里跑，截图拼成 shots/g/前缀.jpg。MOD=roads,flora 只装部分模块
p=$1; shift; mkdir -p shots/g; rm -f shots/g/$p-*.png; node dev/shot.mjs "peru.html?test&q=${Q:-2}${MOD:+&m=$MOD}" shots/g/$p --wait=60 --timeout=150000 "$@" 2>&1 | grep -v "useProgram\|404\|X3577\|X4\|^$" | cut -c1-${CUT:-900}; python dev/sheet.py shots/g/$p.jpg ${C:-2} "shots/g/$p-*.png"
