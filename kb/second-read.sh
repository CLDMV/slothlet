mkdir -p kb/pub && (cd kb/pub && echo '{"name":"pub","private":true,"type":"module"}' > package.json && npm i --no-audit --no-fund --ignore-scripts @cldmv/slothlet@3.24.0 2>&1 | tail -1)
echo "##### next and 3.24.0"; node kb/k-second.mjs v3.24.0=kb/pub next=kb/plain
for k in strict module; do echo "##### $k (k = text as it was, any = with the changes)"; SLOTHLET_K=$k node kb/k-second.mjs k=. any=kb/any; SLOTHLET_K=$k node kb/k-routes.mjs any=kb/any; for s in A3a A3b A3c; do SLOTHLET_K=$k node kb/$s.mjs any=kb/any; done; done
echo "=== SECOND DONE"
