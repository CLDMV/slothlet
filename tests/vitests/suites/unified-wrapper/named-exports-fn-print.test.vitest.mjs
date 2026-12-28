/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/named-exports-fn-print.test.vitest.mjs
 *	@Date: 2026-12-22T12:24:30-08:00 (1797971070)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T14:19:36+00:00 (1798035576)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function member of an instance node prints as plain JS prints it, with named exports beside it (#2070).
 *
 * A module whose file holds named exports beside a default instance composes its members onto a layer over the
 * instance. A function member read through the layer comes back bound to the instance, as a method read is, and
 * the print has shown that bound form — `Proxy([Function …])` — where the plain instance prints the function
 * itself. The plain twin of the fixture's instance, carrying the named exports as members, is the oracle for how
 * the member prints: the host's, a module's, a run's and a module-in-run print of the node shows each function
 * member — of every kind the fixture holds: an arrow, an async function, a generator, a class that extends
 * another, a null-prototype function, a plain function with a hidden member, one with a getter, one with nested
 * members — the way the plain instance shows it, under every util.inspect option the print answers to. What the
 * node's inspect hook hands out is a display stand-in for the original, never the module's own function (#632):
 * closed to change, holding nothing of the member, and printing as the original prints — so a member change after
 * an earlier print shows in the next one, and one reader's print never changes another's. Nothing of
 * the member runs for a print beyond what plain util.inspect runs of it: its getters only where inspect is asked
 * to read them. Deny rules pin what the print shows and refuses as it stands: a
 * deny on a composed instance's function member does not hold (#2159) and the member read directly prints the
 * bound form (#2161), while a folder deny hides the member and refuses the read. The rows run in eager/lazy ×
 * async/live × precise/fast, with permissions off (absent and as a real config) and disabled, and under deny
 * rules.
 * @module tests/vitests/suites/unified-wrapper/named-exports-fn-print
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { layerUnderlying } from "#helpers/composition";

const FIXTURE = resolve("api_tests/api_test_2070_named_fn_print");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);
const OFF_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, attribution: "off" })));
const MODE_CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

/** The plain twin of the fixture's instance: the same shapes, the named exports carried as members. */
let twinGetterRuns = 0;

function makeTwin() {
	twinGetterRuns = 0;
	class Base {}
	class K extends Base {}
	const afn = async function afn() {};
	afn.tag = "A";
	const gen = function* gen() {};
	gen.tag = "G";
	const np = Object.setPrototypeOf(function np() {}, null);
	const nf = function nf(___a, ___b) {};
	Object.defineProperty(nf, "hidden", { value: "H", enumerable: false });
	const gfn = function gfn() {};
	Object.defineProperty(gfn, "g", {
		get() {
			twinGetterRuns++;
			return "G";
		},
		set() {},
		enumerable: true
	});
	const wfn = function wfn() {};
	wfn.inner = function inner() {};
	wfn.obj = { deep: 1 };
	class C {
		constructor() {
			// The fn member is built the way the fixture builds it, by assignment in the constructor, so its name
			// is the anonymous one the fixture's arrow carries; every other shape is a named expression, whose
			// name the assignment does not change.
			this.fn = () => 1;
			this.fn.extra = "E";
			this.afn = afn;
			this.gen = gen;
			this.K = K;
			this.np = np;
			this.nf = nf;
			this.gfn = gfn;
			this.wfn = wfn;
		}
	}
	const twin = new C();
	twin.show = function show() {};
	twin.showRun = function showRun() {};
	twin.count = function count() {
		return 0;
	};
	twin.getterCount = function getterCount() {
		return 0;
	};
	return twin;
}

/** The members a print of the node or the twin is compared by, one line each. */
const PRINTED = ["fn", "afn", "gen", "K", "np", "nf", "gfn", "wfn"];

/** The line a print gives a member, trimmed of its indent and separator: the exact text the member's print is compared by. */
function memberLine(print, member) {
	const line = print.split("\n").find((line) => line.trimStart().startsWith(`${member}:`));
	// The `<ref *N>` marker's index is the render's own numbering of its repeats, not the member's: each render
	// counts the repeats it has met, and a node's print meets them in a different order than the twin's does. The
	// index is stripped, the marker itself kept — a repeat is a repeat.
	return line === undefined
		? undefined
		: line
				.trim()
				.replace(/,$/, "")
				.replace(/<ref \*\d+>/g, "<ref *>");
}

/** The module's own function behind a composed node's member, read off the value the layer is over. */
function moduleOwnMember(api, member) {
	const impl = resolveWrapper(api.ns).____slothletInternal.impl;
	const underlying = layerUnderlying(impl);
	return underlying[member];
}

describe.each(CONFIGS)(
	"a function member prints as plain JS prints it beside named exports (#2070) — $mode/$runtime/$attribution",
	({ mode, runtime, attribution }) => {
		const options = { base: FIXTURE, mode, runtime, silent: true, permissions: { policy: "allow", caller: { attribution }, rules: [] } };
		const label = attribution;
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(text, `host print (${label})`).not.toContain("Proxy(");
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a module's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const { mod } = await api.ns.show();
			expect(mod, `module print (${label})`).not.toContain("Proxy(");
			expect(memberLine(mod, "fn"), `module fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a run's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = await api.slothlet.context.run({}, () => util.inspect(api.ns));
			expect(text, `run print (${label})`).not.toContain("Proxy(");
			expect(memberLine(text, "fn"), `run fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a module's print in a run shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const { mod } = await api.slothlet.context.run({}, () => api.ns.showRun());
			expect(mod, `module print in a run (${label})`).not.toContain("Proxy(");
			expect(memberLine(mod, "fn"), `module fn line in a run (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("the node's inspect hook never hands the module's own function out", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			const own = moduleOwnMember(api, "fn");
			// What the hook hands for a function member is a display stand-in: an object of its own, holding nothing
			// the member holds, callable as nothing, and printing as the member prints.
			expect(hooked.fn, `hook member (${label})`).not.toBe(own);
			expect(hooked.afn, `hook afn member (${label})`).not.toBe(moduleOwnMember(api, "afn"));
			expect(typeof hooked.fn, `hook member kind (${label})`).toBe("object");
			expect(Object.keys(hooked.fn), `hook member keys (${label})`).toEqual([]);
			expect(hooked.fn.inner, `hook member inner (${label})`).toBeUndefined();
			expect(Object.getOwnPropertyDescriptor(hooked.fn, "g"), `hook member descriptor (${label})`).toBeUndefined();
			expect(() => hooked.afn(), `hook member call (${label})`).toThrow(TypeError);
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			expect(memberLine(util.inspect(hooked), "afn"), `hook afn line (${label})`).toBe(memberLine(util.inspect(twin), "afn"));
		});

		it("a write through the hook's result does not reach the module's function", async () => {
			api = await slothlet(options);
			const own = moduleOwnMember(api, "fn");
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			// The stand-in is closed: a write to it is refused, and reaches nothing.
			expect(Reflect.set(hooked.fn, "extra", "X"), `write refused (${label})`).toBe(false);
			expect(own.extra, `module's own extra (${label})`).toBe("E");
			expect(await api.ns.fn(), `member call (${label})`).toBe(1);
		});

		it("nothing of the member runs for the prints", async () => {
			api = await slothlet(options);
			util.inspect(api.ns);
			await api.ns.show();
			await api.slothlet.context.run({}, () => util.inspect(api.ns));
			api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(await api.ns.count(), `call count (${label})`).toBe(0);
		});

		it("the member still answers as the instance's, read and called", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			expect(typeof api.ns.fn, `member kind (${label})`).toBe(typeof twin.fn);
			expect(await api.ns.fn(), `member call (${label})`).toBe(twin.fn());
			expect(api.ns.fn.extra, `member extra (${label})`).toBe(twin.fn.extra);
		});

		it("every function member prints as the plain instance prints it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			for (const member of PRINTED) {
				expect(memberLine(text, member), `member ${member} line (${label})`).toBe(memberLine(util.inspect(twin), member));
			}
		});

		it("the print answers the inspect options as the plain instance does, for every member", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			for (const opts of [
				{ showHidden: true },
				{ getters: true },
				{ depth: 0 },
				{ depth: 1 },
				{ depth: null },
				{ showProxy: true },
				{ sorted: true },
				{ compact: false }
			]) {
				const text = util.inspect(api.ns, opts);
				// With showProxy the node is a proxy, and the proxy's own display costs the render one level the plain
				// twin does not pay: the member sits one deeper, so its hook is handed one less of the budget and an
				// object-valued member of the member truncates one step sooner. The twin is printed at one less depth
				// for that comparison, which is the same accounting the node's render paid for the wrapper.
				const twinOpts = opts.showProxy ? { ...opts, depth: (opts.depth ?? 2) - 1 } : opts;
				const twinText = util.inspect(twin, twinOpts);
				for (const member of PRINTED) {
					expect(memberLine(text, member), `member ${member} line (${label}, ${Object.keys(opts)[0]})`).toBe(memberLine(twinText, member));
				}
			}
		});

		it("a getter on a function member runs only where inspect reads getters, as the twin's does", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const beforeApi = await api.ns.getterCount();
			const beforeTwin = twinGetterRuns;
			// A print that reads no getters runs none, on the member and on the twin.
			util.inspect(api.ns);
			util.inspect(twin);
			const midApi = await api.ns.getterCount();
			const midTwin = twinGetterRuns;
			expect(midApi - beforeApi, `getter runs without getters (${label})`).toBe(midTwin - beforeTwin);
			// Asked to read getters, the member's getter runs as the twin's does.
			const hostText = util.inspect(api.ns, { getters: true });
			const twinText = util.inspect(twin, { getters: true });
			const endApi = await api.ns.getterCount();
			const endTwin = twinGetterRuns;
			expect(endApi - midApi, `getter runs with getters (${label})`).toBe(endTwin - midTwin);
			expect(memberLine(hostText, "gfn"), `gfn line with getters (${label})`).toBe(memberLine(twinText, "gfn"));
		});

		it("a member change after an earlier print shows in the next print", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const before = util.inspect(api.ns);
			expect(memberLine(before, "fn"), `fn line before (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			api.ns.fn.extra = "F";
			const changedTwin = makeTwin();
			changedTwin.fn.extra = "F";
			const changed = util.inspect(api.ns);
			expect(memberLine(changed, "fn"), `fn line after (${label})`).toBe(memberLine(util.inspect(changedTwin), "fn"));
		});

		it("one reader's print does not change another reader's", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			// A write through what one reader's print handed lands nowhere the print reads: every later print, by
			// any reader, shows the member as it was stored.
			expect(Reflect.set(hooked.fn, "extra", "POISON-other"), `write refused (${label})`).toBe(false);
			const host = util.inspect(api.ns);
			expect(memberLine(host, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			const { mod } = await api.ns.show();
			expect(memberLine(mod, "fn"), `module fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			const again = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(memberLine(util.inspect(again), "fn"), `second hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a node reached again through a member or a function member of its own prints its cycle once", async () => {
			// A node with a function member is still recognised as the one being printed: the print ends, at any depth.
			for (const [name, link] of [
				["a member", (node) => (node.me = node)],
				["an object member", (node) => (node.box = { back: node })],
				["an array member", (node) => (node.kids = [node])]
			]) {
				api = await slothlet(options);
				link(api.ns);
				const twin = makeTwin();
				link(twin);
				const marks = (text) => (text.match(/\[Circular \*\d+\]/g) ?? []).length;
				const text = util.inspect(api.ns, { depth: 6 });
				expect(text.startsWith("<ref *"), `${name} ref (${label})`).toBe(true);
				expect(marks(text), `${name} repeats (${label})`).toBe(marks(util.inspect(twin, { depth: 6 })));
				await api.shutdown();
				api = null;
			}
			api = await slothlet(options);
			api.ns.wfn.node = api.ns;
			for (const text of [util.inspect(api.ns, { depth: 6 }), (await api.other.probe()).node]) {
				expect(text, `function member (${label})`).toContain("node: [Circular *1]");
			}
		});

		it("a print made inside a function member's print is a print of its own", async () => {
			api = await slothlet(options);
			const box = {};
			let ask;
			let asked = false;
			Object.defineProperty(box, util.inspect.custom, {
				value: (depth, given) => {
					if (asked) return "inside";
					asked = true;
					return ask(given) ?? "outside";
				}
			});
			api.ns.wfn.box = box;
			const print = (how) => {
				asked = false;
				ask = how;
				return util.inspect(api.ns, { depth: 6 });
			};
			let inside;
			let kept;
			print((given) => {
				kept = given;
				inside = util.inspect(api.ns, { depth: 6 });
			});
			expect(inside, `inside (${label})`).toContain("box: inside");
			expect(inside, `inside (${label})`).not.toContain("[Circular");
			expect(() =>
				print(() => {
					throw new Error("the member's own hook");
				})
			).toThrow("the member's own hook");
			// Neither a print that threw nor options a hook kept say anything to a later print.
			expect(
				print(() => undefined),
				`after a throw (${label})`
			).toContain("box: outside");
			expect(util.inspect(api.ns, { ...kept, depth: 6 }), `kept options (${label})`).toContain("box: inside");
		});

		it("a comparator for sorted reaches a function member's own members", async () => {
			api = await slothlet(options);
			const how = { sorted: (a, b) => (a < b ? 1 : -1), breakLength: Infinity, compact: 9 };
			// The member's whole text, its own members in the comparator's order.
			const whole = (text) =>
				/wfn: \[Function: wfn\] \{ (obj: \{ deep: 1 \}|inner: \[Function: inner\]), (obj: \{ deep: 1 \}|inner: \[Function: inner\]) \}/.exec(
					text
				)?.[0];
			const plain = whole(util.inspect(makeTwin(), how));
			expect(plain, `the twin's order (${label})`).toBe("wfn: [Function: wfn] { obj: { deep: 1 }, inner: [Function: inner] }");
			expect(whole(util.inspect(api.ns, how)), `the member's order (${label})`).toBe(plain);
		});

		it("a print with customInspect false shows the node's own shell", async () => {
			// Node never calls the hook with customInspect false, so the print is the node's own shell, not the
			// twin's. Pinned as it stands.
			api = await slothlet(options);
			const text = util.inspect(api.ns, { customInspect: false });
			expect(text, `shell print (${label})`).not.toContain("fn:");
		});
	}
);

describe.each(OFF_CONFIGS)(
	"a function member prints as plain JS prints it beside named exports (#2070) — $mode/$runtime, permissions off",
	({ mode, runtime }) => {
		const options = { base: FIXTURE, mode, runtime, silent: true };
		const label = "off";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(text, `host print (${label})`).not.toContain("Proxy(");
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("a module's print shows the member as the plain instance shows it", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const { mod } = await api.ns.show();
			expect(mod, `module print (${label})`).not.toContain("Proxy(");
			expect(memberLine(mod, "fn"), `module fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("the node's inspect hook never hands the module's own function out", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(hooked.fn, `hook member (${label})`).not.toBe(moduleOwnMember(api, "fn"));
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});

		it("the member still answers as the instance's, read and called", async () => {
			api = await slothlet(options);
			const twin = makeTwin();
			expect(typeof api.ns.fn, `member kind (${label})`).toBe(typeof twin.fn);
			expect(await api.ns.fn(), `member call (${label})`).toBe(twin.fn());
		});
	}
);

describe.each(MODE_CONFIGS)(
	"a function member prints as plain JS prints it (#2070) — $mode/$runtime, permissions off as a real config",
	({ mode, runtime }) => {
		const label = "mode off";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it, and the hook hands no original out", async () => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "off", caller: { attribution: "precise" } }
			});
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(hooked.fn, `hook member (${label})`).not.toBe(moduleOwnMember(api, "fn"));
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});
	}
);

describe.each(MODE_CONFIGS)(
	"a function member prints as plain JS prints it (#2070) — $mode/$runtime, permissions disabled",
	({ mode, runtime }) => {
		const label = "disabled";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows the member as the plain instance shows it, and the hook hands no original out", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: { mode: "disabled" } });
			const twin = makeTwin();
			const text = util.inspect(api.ns);
			expect(memberLine(text, "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
			const hooked = api.ns[util.inspect.custom](2, {}, util.inspect);
			expect(hooked.fn, `hook member (${label})`).not.toBe(moduleOwnMember(api, "fn"));
			expect(memberLine(util.inspect(hooked), "fn"), `hook fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		});
	}
);

describe.each(MODE_CONFIGS)("a deny on the member pins what the print shows (#2159, #2161) — $mode/$runtime", ({ mode, runtime }) => {
	const label = "member deny";
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("the print shows the member as it does with no deny", async () => {
		// A deny on a composed instance's function member does not hold (#2159). Only the node's print is pinned:
		// what a denied call answers and what the member read directly prints are neither plain JavaScript nor the
		// docs' answer, and are not held here (see #2343).
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "precise" }, rules: [{ caller: "other.**", target: "ns.fn", effect: "deny" }] }
		});
		const twin = makeTwin();
		const out = await api.other.probe();
		expect(memberLine(out.node, "fn"), `other fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
		expect(memberLine(util.inspect(api.ns), "fn"), `host fn line (${label})`).toBe(memberLine(util.inspect(makeTwin()), "fn"));
	});
});

describe.each(MODE_CONFIGS)(
	"a deny on the member's read and call pins what the print shows (#2159, #2161) — $mode/$runtime",
	({ mode, runtime }) => {
		const label = ":read/:call deny";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("a :read deny and a :call deny leave the print as it is without the deny", async () => {
			// Only the node's print is pinned; what the call answers and the member read prints are not held here
			// (see the member deny's row, #2343).
			for (const suffix of [":read", ":call"]) {
				api = await slothlet({
					base: FIXTURE,
					mode,
					runtime,
					silent: true,
					permissions: {
						policy: "allow",
						caller: { attribution: "precise" },
						rules: [{ caller: "other.**", target: `ns.fn${suffix}`, effect: "deny" }]
					}
				});
				const twin = makeTwin();
				const out = await api.other.probe();
				expect(memberLine(out.node, "fn"), `other fn line (${label} ${suffix})`).toBe(memberLine(util.inspect(twin), "fn"));
				await api.shutdown();
				api = null;
			}
		});
	}
);

describe.each(MODE_CONFIGS)("a deny on the node's read pins what the print shows (#2159, #2161) — $mode/$runtime", ({ mode, runtime }) => {
	const label = "node :read deny";
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a :read deny on the node leaves the print as it is without the deny", async () => {
		// Only the node's print is pinned (see the member deny's row, #2343).
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: {
				policy: "allow",
				caller: { attribution: "precise" },
				rules: [{ caller: "other.**", target: "ns:read", effect: "deny" }]
			}
		});
		const twin = makeTwin();
		const out = await api.other.probe();
		expect(memberLine(out.node, "fn"), `other fn line (${label})`).toBe(memberLine(util.inspect(twin), "fn"));
	});
});

describe.each(MODE_CONFIGS)("a deny on the folder hides the member and refuses the read — $mode/$runtime", ({ mode, runtime }) => {
	const label = "folder deny";
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a folder deny hides fn from the reader's print and refuses the read and the call", async () => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "precise" }, rules: [{ caller: "other.**", target: "ns.**", effect: "deny" }] }
		});
		const out = await api.other.probe();
		expect(out.node, `other node print (${label})`).not.toContain("fn:");
		expect(out.member, `other member read (${label})`).toBe("THREW PERMISSION_DENIED");
		expect(out.call, `other call (${label})`).toBe("THREW PERMISSION_DENIED");
	});
});

describe.each(MODE_CONFIGS)(
	"a deny on the folder for a second caller hides the member and refuses the read — $mode/$runtime",
	({ mode, runtime }) => {
		const label = "second caller folder deny";
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("a folder deny for third.** hides fn from its print and refuses its read and call", async () => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "allow",
					caller: { attribution: "precise" },
					rules: [{ caller: "third.**", target: "ns.**", effect: "deny" }]
				}
			});
			const out = await api.third.probe();
			expect(out.node, `third node print (${label})`).not.toContain("fn:");
			expect(out.member, `third member read (${label})`).toBe("THREW PERMISSION_DENIED");
			expect(out.call, `third call (${label})`).toBe("THREW PERMISSION_DENIED");
		});
	}
);
