cd r2; node -v; mkdir -p trees/pub && (cd trees/pub && echo '{"name":"pub","private":true,"type":"module"}' > package.json && npm i --no-audit --no-fund --ignore-scripts @cldmv/slothlet@3.24.0 2>&1 | tail -3; node -p 'const p=require("./node_modules/@cldmv/slothlet/package.json");p.name+" "+p.version')
for s in D1-json D2-callback; do node repro/$s.mjs next=trees/23-bafb107b3 base=trees/00-3ed07d6ae v3.24.0=trees/pub; done
echo "=== END"
