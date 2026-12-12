node -v; npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
for k in strict module; do echo "##### $k"; for s in A3a A3b A3c; do SLOTHLET_K=$k node kb/$s.mjs k=.; done; done
SLOTHLET_K=module SLOTHLET_K_PASSIVE=1 node --conditions=slothlet-dev kb/rej.mjs
echo "=== A3 DONE"
export SLOTHLET_K_PASSIVE=1
clean() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }
one() { SLOTHLET_K=$1 VITEST_HEAP_MB=2560 npm run vitest -- --workers 1 --test-list $2 > /tmp/t.log 2>&1; echo "--- $1 $2 $(date +%T) exit $? files ok $(clean /tmp/t.log | grep -a -c 'PASSED (') bad $(clean /tmp/t.log | grep -a -c 'FAILED (')"
	clean /tmp/t.log | grep -a '^ FAIL ' | sed 's/^ FAIL *//; s/ > .*//' >> /tmp/bad.txt
	clean /tmp/t.log | grep -a '^ FAIL ' | sort -u | cut -c1-330; clean /tmp/t.log | grep -a '^AssertionError\|^TypeError\|^Error\|❯ tests' | sort | uniq -c | sort -rn | head -40 | cut -c1-300; }
for l in kb/l/*.json; do one strict $l; one module $l; done
sort -u /tmp/bad.txt | node -e 'const l=require("fs").readFileSync(0,"utf8").split("\n").filter(Boolean);require("fs").writeFileSync("kb/l/bad.json",JSON.stringify(l));console.log("failing files:",l)'
echo "### the failing files with the rules off"; [ "$(cat kb/l/bad.json)" = "[]" ] || one "" kb/l/bad.json
echo "=== END"
