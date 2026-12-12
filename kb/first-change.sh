npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
node kb/bench-first.mjs; echo "=== COPY DONE"
SLOTHLET_K=strict SLOTHLET_K_CHECK=1 SLOTHLET_K_ALWAYS=1 timeout 1500 node --conditions=slothlet-dev kb/k-reuse.mjs kb/reuse
export SLOTHLET_K_CHECKLOG=/tmp/check.jsonl; for p in k-matrix k-second k-third k-fourth k-routes k-asis k-who k-hold A3a A3b A3c; do SLOTHLET_K=strict SLOTHLET_K_CHECK=1 SLOTHLET_K_ALWAYS=1 node kb/$p.mjs any=kb/reuse > /tmp/$p.txt 2>&1; echo "$p: wrong rows $(grep -c WRONG /tmp/$p.txt)"; done; unset SLOTHLET_K_CHECKLOG
node -e 'const t={},l={};for(const x of require("fs").readFileSync("/tmp/check.jsonl","utf8").trim().split("\n").map(JSON.parse)){for(const[k,v]of Object.entries(x.stats))t[k]=(t[k]??0)+v;for(const d of x.list)l[d]=(l[d]??0)+1}console.log("all probes",JSON.stringify(t),JSON.stringify(l))'; echo "=== REUSE DONE"
node kb/bench-live.mjs; for s in 0/off 2/off 2/on; do LT=kb/count LS=$s READS=1 node --conditions=slothlet-dev kb/bench-live.mjs; done; echo "=== LIVE DONE"
node kb/bench-plain.mjs; echo "=== PLAIN DONE"
for t in plain pre; do echo "##### permissions on, $t"; PT=kb/$t timeout 900 node --conditions=slothlet-dev --max-old-space-size=3000 kb/bench-perm.mjs; done
for r in 0 1; do PRUN=$r PROF="100,000 members" PT=kb/plain node --conditions=slothlet-dev --cpu-prof --cpu-prof-dir=/tmp/prof$r kb/bench-perm.mjs; node kb/prof-top.mjs /tmp/prof$r; done; PROF="1,000 members" PT=kb/plain node --conditions=slothlet-dev --cpu-prof --cpu-prof-dir=/tmp/prof2 kb/bench-perm.mjs; node kb/prof-top.mjs /tmp/prof2
mkdir -p /tmp/v3 && cp kb/bench-perm.mjs /tmp/v3/ && ( cd /tmp/v3 && echo '{"type":"module"}' > package.json && npm i @cldmv/slothlet@3.24.0 > /tmp/v3.log 2>&1; echo "##### 3.24.0"; PV3=1 timeout 900 node --max-old-space-size=3000 bench-perm.mjs; PV3=1 PROF="100,000 members" node --cpu-prof --cpu-prof-dir=/tmp/prof3 bench-perm.mjs; node /work/kb/prof-top.mjs /tmp/prof3 ); echo "=== PERM DONE"
node kb/k-kept.mjs before1313=kb/pre next=kb/plain; SLOTHLET_K=strict node kb/k-kept.mjs any=kb/any; echo "=== END"
