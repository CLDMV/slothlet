clean() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }
pack() { rm -rf $2; mkdir -p $2; cp -r $1/src $1/index.mjs $1/index.cjs $2/; sed 's#"\./dist/#"./src/#g' $1/package.json > $2/package.json; }
timeout 4500 node kb/bench-size.mjs rounds=3; echo "=== SIZE DONE"
# one existing test file on the final rule (strict with the second read's changes)
cp -r src /tmp/src-k; rm -rf src && cp -r kb/any/src src
printf '["tests/vitests/suites/run/run-tree-copy-members.test.vitest.mjs"]' > kb/l-one.json
SLOTHLET_K=strict npm run vitest -- --workers 1 --test-list kb/l-one.json > /tmp/o.log 2>&1; echo "--- run-tree-copy-members, strict: exit $?"; clean /tmp/o.log | grep -a '^ FAIL \|^AssertionError\|Tests  \|PASSED (\|❯ tests' | sort -u | cut -c1-260
echo "##### who: before #1313, next"; node kb/k-who.mjs before1313=kb/pre next=kb/plain; for n in 1 0; do echo "##### who: strict, near=$n"; SLOTHLET_K_NEAR=$n SLOTHLET_K=strict node kb/k-who.mjs any=kb/any; done
echo "##### holder: before #1313, next"; node kb/k-hold.mjs before1313=kb/pre next=kb/plain; for h in scan read none; do echo "##### holder: $h"; SLOTHLET_K_HOLD=$h SLOTHLET_K=strict node kb/k-hold.mjs any=kb/any; done
for p in k-matrix k-second k-third k-fourth k-routes k-asis A3a A3b A3c; do SLOTHLET_K=strict node kb/$p.mjs any=kb/any; done; echo "=== FINAL PROBES DONE"
echo "##### matrix before #1313"; node kb/k-matrix.mjs before1313=kb/pre before=kb/base
echo "=== ONE DONE"
# slothlet-vine: as installed (3.x, partial by default), plain next, the final rule with the warning
( cd kb/vine && npm ci --ignore-scripts > /tmp/vci.log 2>&1 || tail -20 /tmp/vci.log
  V() { VITEST_WORKERS=2 timeout 900 node tests/run-vitest.mjs > /tmp/v.log 2>&1; echo "--- vine $1: exit $?"; clean /tmp/v.log | grep -a 'Test Files\|Tests  \|PASSED\|FAILED' | tail -4 | cut -c1-200; clean /tmp/v.log | grep -a '^ FAIL ' | sort -u | cut -c1-220 | head -60; }
  V "slothlet as installed $(node -p 'JSON.parse(require("fs").readFileSync("node_modules/@cldmv/slothlet/package.json")).version')"
  pack ../plain node_modules/@cldmv/slothlet; V next
  pack ../any node_modules/@cldmv/slothlet; : > /tmp/vine.jsonl; export SLOTHLET_K=strict SLOTHLET_K_WARN=1 SLOTHLET_K_WARNLOG=/tmp/vine.jsonl; V "strict with the warning"; node ../warn-sum.mjs /tmp/vine.jsonl )
echo "=== VINE DONE"
# the 154 files on the final rule, with the warning counted
: > /tmp/w.jsonl
for l in kb/l/0*.json kb/l/10.json kb/l/5*.json; do SLOTHLET_K=strict SLOTHLET_K_WARN=1 SLOTHLET_K_WARNLOG=/tmp/w.jsonl VITEST_HEAP_MB=2560 npm run vitest -- --workers 1 --test-list $l > /tmp/t.log 2>&1; echo "--- strict $l $(date +%T) exit $? files ok $(clean /tmp/t.log | grep -a -c 'PASSED (') bad $(clean /tmp/t.log | grep -a -c 'FAILED (')"; clean /tmp/t.log | grep -a '^ FAIL ' | sort -u | cut -c1-300; clean /tmp/t.log | grep -a '^AssertionError\|❯ tests' | sort | uniq -c | sort -rn | head -12 | cut -c1-260; done
node kb/warn-sum.mjs /tmp/w.jsonl; echo "=== END"
