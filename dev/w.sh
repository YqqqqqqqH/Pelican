#!/bin/bash
# bash dev/w.sh 前缀 "表达式"... ：截图并拼成一张 shots/w/前缀.jpg；MOD=buildings,flora 可附加模块
p=$1; shift; rm -f shots/w/$p-*.png; node dev/shot.mjs "world.html?q=${Q:-2}&m=$MOD" shots/w/$p --wait=60 "$@" 2>&1 | grep -v "useProgram\|404\|X3577\|X4\|^$" | cut -c1-${CUT:-900}; python dev/sheet.py shots/w/$p.jpg ${C:-2} "shots/w/$p-*.png"
