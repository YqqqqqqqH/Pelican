#!/bin/bash
# bash dev/roads_q.sh 前缀 "表达式"…：真游戏 + dev/roads_g.js 的 RG 机位
p=$1; shift; f="$1"; shift; CUT=${CUT:-300} C=${C:-3} MOD=${MOD:-roads,urban,rural,flora} bash dev/g.sh $p "(await import('/dev/roads_g.js'),$f)" "$@"
