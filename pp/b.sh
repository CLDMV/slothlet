# The run and class test files on the prototype; every file that fails is run again without it.
npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail /tmp/ci.log
clean() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }
one() { VITEST_HEAP_MB=2560 npm run vitest -- --workers 1 --test-list $1 > /tmp/t.log 2>&1; echo "--- $2 $1 $(date +%T) exit $? files ok $(clean /tmp/t.log | grep -a -c 'PASSED (') bad $(clean /tmp/t.log | grep -a -c 'FAILED (')"; clean /tmp/t.log | grep -a '^ FAIL ' | sort -u | cut -c1-300; clean /tmp/t.log | grep -a '^AssertionError\|^TypeError\|^SlothletError\|^Error\|❯ tests' | sort | uniq -c | sort -rn | head -40 | cut -c1-260; }
for l in pp/l/*.json; do one $l after; clean /tmp/t.log | grep -a '^ FAIL ' | grep -o 'tests/vitests[^ >]*mjs' | sort -u >> /tmp/bad.txt; done; echo "=== AFTER DONE"
sort -u /tmp/bad.txt | python3 -c 'import sys,json; json.dump([l.strip() for l in sys.stdin if l.strip()],open("pp/bad.json","w"))'; cat pp/bad.json
mv src /tmp/src-new; cp -r pp/base/src src; one pp/bad.json before; echo "=== END"
