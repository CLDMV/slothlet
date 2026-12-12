node -v; npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
mkdir -p kb/pub && (cd kb/pub && echo '{"name":"pub","private":true,"type":"module"}' > package.json && npm i --no-audit --no-fund --ignore-scripts @cldmv/slothlet@3.24.0 2>&1 | tail -1)
node kb/k-jobs.mjs v3.24.0=kb/pub next=kb/plain
for k in strict module; do SLOTHLET_K=$k node kb/k-jobs.mjs $k=.; done
node kb/k-answers.mjs next=kb/plain k=. | sed -n "1,200p"
node kb/k-routes.mjs next=kb/plain; for k in strict module; do echo "##### $k"; SLOTHLET_K=$k node kb/k-routes.mjs k=.; done
KONLY="IN A RUN" node kb/bench-a3.mjs next=kb/plain k=. ops=1000 rounds=5 passes=3
echo "=== JOBS DONE"
for k in strict module; do echo "=== TESTS $k $(date +%T)"; SLOTHLET_K=$k npm run vitest -- --workers 2 --test-list kb/files.json > kb/t-$k.log 2>&1; echo "exit $?"; tail -40 kb/t-$k.log; done
echo "=== END"
