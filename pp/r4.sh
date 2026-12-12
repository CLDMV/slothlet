npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
node kb/bench-live3.mjs; echo "=== LIVE3 DONE"; node kb/bench-first3.mjs; echo "=== END"
