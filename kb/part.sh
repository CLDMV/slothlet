node -v; npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
case " $LISTS " in *" 50 "*) timeout 1200 bash kb/third-read.sh 2>&1;; esac
case " $LISTS " in *" 05 "*) timeout 1500 bash kb/second-read.sh 2>&1;; esac
export SLOTHLET_K_PASSIVE=1
clean() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }
one() { SLOTHLET_K=$1 VITEST_HEAP_MB=2560 npm run vitest -- --workers 1 --test-list $2 > /tmp/t.log 2>&1; echo "--- $1 $2 $(date +%T) exit $? files ok $(clean /tmp/t.log | grep -a -c 'PASSED (') bad $(clean /tmp/t.log | grep -a -c 'FAILED (')"
	clean /tmp/t.log | grep -a '^ FAIL ' | sed 's/^ FAIL *//; s/ > .*//' >> /tmp/bad.txt
	clean /tmp/t.log | grep -a '^ FAIL ' | sort -u | cut -c1-330; clean /tmp/t.log | grep -a '^AssertionError\|^TypeError\|^Error\|❯ tests' | sort | uniq -c | sort -rn | head -40 | cut -c1-300; }
if [ -f "$BAD1" ] && [ "$(cat $BAD1)" != "[]" ] && case " $LISTS " in *" 05 "*) true;; *) false;; esac; then echo "### part 1 failing files with the rules off"; one "" $BAD1; fi
for n in $LISTS; do l=kb/l/$n.json; one strict $l; one module $l; done
sort -u /tmp/bad.txt | node -e 'const l=require("fs").readFileSync(0,"utf8").split("\n").filter(Boolean);require("fs").writeFileSync("kb/l-bad.json",JSON.stringify(l));console.log("failing files:",l)'
echo "### the failing files with the rules off"; [ "$(cat kb/l-bad.json)" = "[]" ] || one "" kb/l-bad.json
echo "=== END"
