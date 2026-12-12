npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
cp pp/causes.mjs causes-run.mjs; timeout 600 node --conditions=slothlet-dev causes-run.mjs after 2>&1 | grep CAUSE; echo "=== CAUSES DONE"; node --conditions=slothlet-dev pp/twice.mjs . 2>&1 | grep 'full run\|no run'; echo "=== TWICE DONE"
SLOTHLET_K=strict node pp/p-ret.mjs kept=kb/kept > /tmp/ret.txt 2>&1; python3 pp/wrong.py /tmp/ret.txt; echo "=== RET KEPT DONE"
for h in read scan; do echo "##### holder, $h"; SLOTHLET_K_HOLD=$h SLOTHLET_K=strict node kb/k-hold.mjs kept=kb/kept; SLOTHLET_K_HOLD=$h SLOTHLET_K=strict SLOTHLET_K_ASK=1 node kb/k-who.mjs ask=kb/kept; echo "=== HOLD $h DONE"; done
node kb/k-who.mjs next=kb/plain; echo "=== WHO NEXT DONE"; SLOTHLET_K=strict node kb/k-who.mjs kept=kb/kept; echo "=== END"
