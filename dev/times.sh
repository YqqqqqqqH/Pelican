i=0; for h in 6.6 10.5 18.35 22; do
node dev/shot.mjs "index.html?test=1" shots/tm$i "(()=>{const S=__sim;document.body.className='ready clean';S.go(330,8,1);S.time($h);S.shot('side',.5);return S.frame(6)})()" "(()=>{const S=__sim;S.shot('drone',.7);return S.frame(4)})()" "(()=>{const S=__sim;S.look(3,1.2,-3,-3,1.9,6,60,0);return 1})()" 2>&1 | grep -v 404 & i=$((i+1)); [ $i = 2 ] && wait; done; wait
python dev/sheet.py shots/tm.png 3 'shots/tm[0-9]-*.png'
