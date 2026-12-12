# all.sh <seed0> <count>
N=$PWD; for f in fx fx2; do rm -rf probe-$f probe/base/probe-$f; cp -r probe/$f probe-$f; cp -r probe/$f probe/base/probe-$f; done
D="node --conditions=slothlet-dev"; ls probe/*.mjs; nproc; node -v
echo "=== B"; timeout 1200 $D probe/b.mjs $N /tmp/nb.json & timeout 1200 $D probe/b.mjs $N/probe/base /tmp/bb.json & wait; node probe/bcmp.mjs
echo "=== C"; timeout 1200 $D probe/c.mjs $N /tmp/nc.json & timeout 1200 $D probe/c.mjs $N/probe/base /tmp/bc.json & wait; node probe/ccmp.mjs
echo "=== F"; date; bash probe/go.sh $1 $2; date
echo "=== RAW"; (head -c 2500000 /tmp/next.jsonl | gzip -9 | base64 -w0); echo; (head -c 2500000 /tmp/base.jsonl | gzip -9 | base64 -w0); echo
