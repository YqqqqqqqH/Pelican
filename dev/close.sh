P='document.body.className="ready clean";document.getElementById("load")?.remove();'
L(){ echo "(()=>{const S=__sim;$P S.go($1,$2,1.5);S.frame(2);S.look($3)})()"; }
f(){ grep -E 'pageerr|eval err|\[error' | grep -v 404; }
node dev/shot.mjs "index.html?test=1" shots/c-a "$(L 1330 7 '1.3,1.5,1.5,0,1.3,.62,28,.6')" "$(L 1330 7 '1.9,1.2,.5,0,.9,.4,38,.4')" "$(L 10 13.5 '-2.2,1.2,2.0,0,1.0,.4,38,.2')" --wait=900 2>&1 | f &
node dev/shot.mjs "index.html?test=1" shots/c-b "$(L 760 7 '-1.0,1.55,1.4,0,1.35,.7,30,.6')" "$(L 1100 7 '.9,1.3,2.2,0,1.05,.3,34,.5')" "$(L 1500 13 '.2,3.4,-1.2,0,.9,.4,48,.1')" --wait=900 2>&1 | f &
wait; python dev/sheet.py shots/c.png 3 'shots/c-?-?.png'
