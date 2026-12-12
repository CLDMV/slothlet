mkdir -p kb/pub && (cd kb/pub && echo '{"name":"pub","private":true,"type":"module"}' > package.json && npm i --no-audit --no-fund --ignore-scripts @cldmv/slothlet@3.24.0 2>&1 | tail -1)
echo "##### third read: next"; node kb/k-fourth.mjs v3.24.0=kb/pub next=kb/plain; node kb/k-third.mjs next=kb/plain
for k in strict module; do echo "##### $k"; SLOTHLET_K=$k node kb/k-fourth.mjs any=kb/any; SLOTHLET_K=$k node kb/k-third.mjs k=. any=kb/any; for t in k-second k-routes A3a A3b A3c; do SLOTHLET_K=$k node kb/$t.mjs any=kb/any; done; done
echo "=== THIRD DONE"
