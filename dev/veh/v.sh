#!/bin/bash
# bash dev/veh/v.sh 前缀 "V.car(...)" … 先装拍车助手
p=$1; shift; MOD=${MOD:-roads,garage} C=${C:-2} timeout ${T:-170} bash dev/g.sh $p "import('/dev/veh/dbg.js').then(()=>1)" "$@" 2>&1 | grep -v veh_train | tail -${N:-14}
