p='src/lib/helpers/run-snapshot.mjs'; s=open(p).read()
def r(a,b):
    global s
    assert s.count(a)==1,a[:50]; s=s.replace(a,b)
r("let kRuns = 0;\n","let kRuns = 0;\n/** Scratch: what a reader gets for an object inside a view (set by k-proto). */\nexport const kHook = { inner: null };\n")
r("			return handOutRaw(snap, value);\n		},\n		set:","			if (kHook.inner !== null && value !== null && typeof value === \"object\" && Reflect.isExtensible(shell)) return kHook.inner(snap, view, value);\n			return handOutRaw(snap, value);\n		},\n		set:")
r("			if (\"value\" in described) described.value = handOutRaw(snap, described.value);\n			// A closed","			if (\"value\" in described)\n				described.value = kHook.inner !== null && Reflect.isExtensible(target) ? kHook.inner(snap, view, described.value) : handOutRaw(snap, described.value);\n			// A closed")
open(p,'w').write(s)
