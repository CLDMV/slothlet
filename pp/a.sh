npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail /tmp/ci.log
node kb/table.mjs k-kept2 k-kept k-matrix k-second k-third k-fourth k-routes k-asis k-who k-hold A3a A3b A3c; node kb/k-kept.mjs planbase=pp/base plan=.; node kb/k-kept2.mjs planbase=pp/base plan=.; node pp/p-args.mjs next=kb/plain strict=kb/kept planbase=pp/base plan=.; echo "=== TABLE DONE"
for t in pp/base .; do n=$([ $t = . ] && echo after || echo before); cp pp/causes.mjs $t/causes-run.mjs; ( cd $t && timeout 900 node --conditions=slothlet-dev causes-run.mjs $n 2>&1 | grep CAUSE ); done; echo "=== CAUSES DONE"
node pp/p-this.mjs before=pp/base after=. > /tmp/this.txt 2>&1; echo "##### this"; python3 pp/wrong.py /tmp/this.txt; node pp/p-proto.mjs before=pp/base after=.; echo "=== THIS DONE"
rows() { npm run vitest -- --workers 1 --test-list pp/rows.json > /tmp/r.log 2>&1; echo "--- issue rows, $1: exit $?"; sed 's/\x1b\[[0-9;]*m//g' /tmp/r.log | grep -a '^ FAIL \|Tests  ' | sort -u | cut -c1-260; sed 's/\x1b\[[0-9;]*m//g' /tmp/r.log | grep -a '^AssertionError' | sort | uniq -c | head -20 | cut -c1-260; }
rows after; mv src /tmp/new; cp -r pp/base/src src; rows before; rm -rf src; mv /tmp/new src; echo "=== ROWS DONE"
node pp/p-ret.mjs before=pp/base after=. > /tmp/ret.txt 2>&1; python3 pp/wrong.py /tmp/ret.txt; node --conditions=slothlet-dev pp/bench-cb.mjs; echo "=== RET DONE"
for t in pp/base .; do echo "##### twice $t"; node --conditions=slothlet-dev pp/twice.mjs $t; done; echo "=== TWICE DONE"; node pp/bench-this.mjs; echo "=== END"
