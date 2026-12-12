npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
node kb/bench-ask.mjs; echo "=== END"
