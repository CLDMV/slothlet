npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
borrow() { VITEST_HEAP_MB=2560 timeout 400 npm run vitest -- --workers 1 tests/vitests/suites/run/run-borrow-routing.test.vitest.mjs -t "R44|R46" > /tmp/b.log 2>&1; echo "##### borrow rows $1 exit $?"; sed 's/\x1b\[[0-9;]*m//g' /tmp/b.log | grep -a '^ FAIL \|Tests ' | sort -u | cut -c1-220; }
borrow after; cp -r src /tmp/src-new; rm -r src; cp -r pp/base/src src; borrow before; rm -r src; cp -r /tmp/src-new src; echo "=== BORROW DONE"
node kb/table.mjs k-kept2; echo "=== KEPT2 DONE"; node pp/p-args.mjs next=kb/plain kept=kb/kept planbase=pp/base plan=.; echo "=== ARGS DONE"
SLOTHLET_K=strict node kb/k-api.mjs kept=kb/kept; echo "=== API KEPT DONE"; SLOTHLET_K=strict SLOTHLET_K_ASK=1 node kb/k-api.mjs ask=kb/kept; echo "=== API ASK DONE"; node kb/k-api.mjs next=kb/plain; echo "=== END"
