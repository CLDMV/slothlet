cd /work; node kb/bench-first2.mjs; echo "=== FIRST2 DONE"; SLOTHLET_K=strict SLOTHLET_K_CHECK=1 SLOTHLET_K_ALWAYS=1 timeout 1500 node --conditions=slothlet-dev kb/k-reuse.mjs kb/reuse; echo "=== REUSE2 DONE"
node kb/bench-live.mjs; echo "=== LIVE2 DONE"
