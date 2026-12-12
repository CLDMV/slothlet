cd r2; node -v; mkdir -p trees/pub && (cd trees/pub && echo '{"name":"pub","private":true,"type":"module"}' > package.json && npm i --no-audit --no-fund --ignore-scripts @cldmv/slothlet@3.24.0 2>&1 | tail -3; node -p 'const p=require("./node_modules/@cldmv/slothlet/package.json");p.name+" "+p.version')
T=$(ls trees | grep -v pub); N=trees/23-bafb107b3; B=trees/00-3ed07d6ae; F=trees/24-2685634e1; P=v3.24.0=trees/pub
echo "=== 1 published first"; for s in A1 A2 A3a A3b A3c; do node repro/$s.mjs $P next=$N base=$B; done
echo "=== 2 around 1313"; for s in A3a A3b A3c; do node repro/$s.mjs before1313=trees/20-b4ddbe03c at1313=trees/21-904e80799; done
echo "=== 3 around 1310 and 1315"; node repro/A2.mjs before1310=trees/15-9b3a2cbf9 at1310=trees/16-1f1ae2003; node repro/A1.mjs before1315=trees/22-3cafc6570 at1315=trees/23-bafb107b3
echo "=== 4 rest"; for s in A1 A2 A3a A3b A3c; do node repro/$s.mjs fix1351=$F; done; for s in B1 B2 B3 C A4 A5; do node repro/$s.mjs next=$N base=$B fix1351=$F $P; done
echo "=== 5 every commit"; A=""; for t in $T; do A="$A $t=trees/$t"; done; for s in A1 A2 A3a A3b A3c A4 A5; do node repro/$s.mjs $A; done
echo "=== END"
