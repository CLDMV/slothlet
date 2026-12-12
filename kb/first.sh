nproc; node -v; npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
node kb/k-answers.mjs next=kb/plain k=.
echo "=== END"
