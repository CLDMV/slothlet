mkdir -p kb/pub && (cd kb/pub && echo '{"name":"pub","private":true,"type":"module"}' > package.json && npm i --no-audit --no-fund --ignore-scripts @cldmv/slothlet@3.24.0 2>&1 | tail -1)
echo "##### matrix"; node kb/k-matrix.mjs v3.24.0=kb/pub next=kb/plain; for k in strict module fresh; do echo "##### matrix $k"; SLOTHLET_K=$k node kb/k-matrix.mjs any=kb/any; done
echo "##### as it is: 3.24.0, before tonight (3ed07d6ae), just before #1313, next"; node kb/k-asis.mjs v3.24.0=kb/pub before=kb/base before1313=kb/pre next=kb/plain
for p in k-fourth k-third k-second; do node kb/$p.mjs before1313=kb/pre; done
for k in strict module fresh; do echo "##### $k"; SLOTHLET_K=$k node kb/k-asis.mjs any=kb/any; done
echo "##### fresh, all probes"; export SLOTHLET_K=fresh; for p in k-fourth k-second k-third k-routes A3a A3b A3c; do node kb/$p.mjs any=kb/any; done
echo "##### strict with the warning"; export SLOTHLET_K=strict SLOTHLET_K_WARN=1 SLOTHLET_K_WARNLOG=/tmp/warn.jsonl; for p in k-fourth k-second k-asis; do : > /tmp/warn.jsonl; node kb/$p.mjs any=kb/any > /tmp/w.txt; echo "--- warnings $p: $(wc -l < /tmp/warn.jsonl)"; node -e 'const m=new Map();for(const l of require("fs").readFileSync("/tmp/warn.jsonl","utf8").split("\n").filter(Boolean)){const j=JSON.parse(l),k=j.key+"   at "+(j.stack[0]??"?").replace(/.*\/api\//,"");m.set(k,(m.get(k)??0)+1)}for(const [k,n] of [...m].sort())console.log(String(n).padStart(5),k)'; done
echo "=== FOURTH DONE"
