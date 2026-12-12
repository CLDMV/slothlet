N=$PWD; rm -rf probe-fx2 probe/base/probe-fx2; cp -r probe/fx2 probe-fx2; cp -r probe/fx2 probe/base/probe-fx2
node --conditions=slothlet-dev probe/b.mjs "$N" /tmp/nb.json & node --conditions=slothlet-dev probe/b.mjs "$N/probe/base" /tmp/bb.json & wait; node probe/bcmp.mjs
