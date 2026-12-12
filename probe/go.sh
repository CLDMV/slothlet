# go.sh <seed0> <count> : both trees, 2 at a time
set -u
N=$PWD; rm -rf probe-fx probe/base/probe-fx; cp -r probe/fx probe-fx; cp -r probe/fx probe/base/probe-fx
node --conditions=slothlet-dev probe/fuzz.mjs "$N" $1 $2 /tmp/next.jsonl & 
node --conditions=slothlet-dev probe/fuzz.mjs "$N/probe/base" $1 $2 /tmp/base.jsonl & wait
node probe/cmp.mjs
