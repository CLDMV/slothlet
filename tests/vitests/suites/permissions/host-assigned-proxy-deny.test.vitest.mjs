/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/host-assigned-proxy-deny.test.vitest.mjs
 *	@Date: 2026-12-27T05:40:46+00:00 (1798350046)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:20:15-08:00 (1798352415)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny reaches a Proxy assigned into a module's data after load, and stays on a module's own Proxy the
 *   host closes (#2300, #2398).
 * @description
 * A Proxy the host assigns into a module's data after load is a node of its own, as a function assigned the same way is,
 * so a deny beneath it applies to reading it and calling its members (#2300). It still answers for itself where no rule
 * refuses: its keys, its JSON and the members a language asks every value for. A run with a tree of its own is handed
 * the Proxy itself, and the host's change through it takes the writes its traps make with it. A module's own Proxy the
 * host closes with `Object.preventExtensions` or `Object.seal` keeps its reads, calls and writes gated. Eager and lazy;
 * async and live. Outside and inside a full run for the host-assigned rows.
 * @module tests/vitests/suites/permissions/host-assigned-proxy-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_2300_host_proxy/api");
const EXTRA = resolve("api_tests/api_test_2300_host_proxy/extra");
const COUNTING = resolve("api_tests/api_test_936_borrow/api");
const COUNTING_EXTRA = resolve("api_tests/api_test_936_borrow/extra");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The closures the host applies to a module's own Proxy. */
const CLOSURES = ["none", "preventExtensions", "seal"];

/** The rule that refuses `caller` everything beneath `target`. */
const deny = (caller, target) => ({ caller, target, effect: "deny" });

const instances = [];
afterEach(async () => {
	while (instances.length)
		await instances
			.pop()
			.shutdown()
			.catch(() => {});
});

/**
 * Build the instance and await the nodes the rows reach, so the modules are loaded before the host assigns.
 * @param {object} config - The mode and the runtime.
 * @param {{policy?: string, rules?: (Array|null)}} [options] - The policy and the rules ("allow" with no rules by
 *   default, which boots without the permission system).
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { policy = "allow", rules = null } = {}) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(policy === "allow" && rules === null ? {} : { permissions: { mode: "on", policy, ...(rules === null ? {} : { rules }) } })
	});
	instances.push(api);
	for (const node of ["store", "vault", "reader"]) await api[node];
	return api;
}

/**
 * The node at a dotted path, reached from the host and awaited.
 * @param {object} api - The api.
 * @param {string} path - The dotted path.
 * @returns {Promise<*>} The node.
 */
async function nodeAt(api, path) {
	let node = api;
	for (const segment of path.split(".")) node = await node[segment];
	return node;
}

describe.each(CONFIGS)("a Proxy the host assigns into a module's data after load (#2300) > $mode / $runtime", ({ mode, runtime }) => {
	/** The Proxy the host puts into `store.late`, with the members the issue's rows read. */
	const assignProxy = (late) => {
		late.x = new Proxy({ s: "v", obj: { k: 1 }, fn: () => 1 }, {});
	};

	it("the deny beneath its path refuses the reads, the calls and the listing", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.x.**")] });
		assignProxy(await nodeAt(api, "store.late"));
		const at = ["store", "late", "x"];
		expect(await api.reader.readAt(at, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn")).toBe("PERMISSION_DENIED");
		expect(await api.reader.readAt(at, "obj", "k")).toBe("PERMISSION_DENIED");
		// A function member is listed, as on a function assigned the same way; its call is what is refused.
		expect(await api.reader.keysAt(at)).toEqual(["fn"]);
		// The writes are refused too.
		expect(await api.reader.writeAt(at, 1, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.writeAt(at, 2, "obj", "k")).toBe("PERMISSION_DENIED");
	});

	it("denies on the single keys alone refuse the same routes", async () => {
		const api = await boot(
			{ mode, runtime },
			{ rules: [deny("reader.**", "store.late.x.s"), deny("reader.**", "store.late.x.fn"), deny("reader.**", "store.late.x.obj")] }
		);
		assignProxy(await nodeAt(api, "store.late"));
		const at = ["store", "late", "x"];
		expect(await api.reader.readAt(at, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn")).toBe("PERMISSION_DENIED");
		expect(await api.reader.readAt(at, "obj", "k")).toBe("PERMISSION_DENIED");
		expect(await api.reader.writeAt(at, 2, "obj", "k")).toBe("PERMISSION_DENIED");
	});

	it("a function with the same members assigned the same way is refused", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.fx.**")] });
		const late = await nodeAt(api, "store.late");
		const holder = () => 1;
		holder.s = "v";
		holder.obj = { k: 1 };
		holder.fn2 = () => 1;
		late.fx = holder;
		const at = ["store", "late", "fx"];
		expect(await api.reader.readAt(at, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn2")).toBe("PERMISSION_DENIED");
		expect(await api.reader.readAt(at, "obj", "k")).toBe("PERMISSION_DENIED");
		expect(await api.reader.keysAt(at, "obj")).toEqual([]);
	});

	it("the reads are refused inside a full run too", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.x.**")] });
		assignProxy(await nodeAt(api, "store.late"));
		const at = ["store", "late", "x"];
		expect(await api.reader.readInRun("full", at, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.readInRun("full", at, "obj", "k")).toBe("PERMISSION_DENIED");
	});

	it("a Proxy the module exports itself is refused under the same rule", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.x1.**")] });
		const at = ["store", "x1"];
		expect(await api.reader.readAt(at, "obj", "k")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn")).toBe("PERMISSION_DENIED");
	});

	it("an exported Proxy stored again keeps the rules of the export", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.x1.**")] });
		(await nodeAt(api, "store.late")).y = api.store.x1;
		const at = ["store", "late", "y"];
		expect(await api.reader.readAt(at, "obj", "k")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn")).toBe("PERMISSION_DENIED");
	});

	it.each([
		["store.late.x.**", "PERMISSION_DENIED"],
		["store.late.y.**", "v"]
	])("an assigned Proxy stored again is the node it was: under a deny on %s the copy reads %s", async (target, answer) => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", target)] });
		const late = await nodeAt(api, "store.late");
		assignProxy(late);
		late.y = api.store.late.x;
		expect(await api.reader.readAt(["store", "late", "y"], "s")).toBe(answer);
	});

	it("a module's write through it inside a run is refused and changes nothing", async () => {
		const api = await boot({ mode, runtime });
		assignProxy(await nodeAt(api, "store.late"));
		expect(await api.reader.writeInRun("full", ["store", "late", "x"], "w", "s")).toBe("RUN_PROXY_WRITE_REFUSED");
		expect(api.store.late.x.s).toBe("v");
	});

	it("the deny holds after a reload of the module and of the instance", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.x.**")] });
		assignProxy(await nodeAt(api, "store.late"));
		const at = ["store", "late", "x"];
		for (const reload of [() => api.slothlet.api.reload("store"), () => api.slothlet.reload()]) {
			await reload();
			expect((await nodeAt(api, "store.late")).x.s).toBe("v");
			expect(await api.reader.readAt(at, "s")).toBe("PERMISSION_DENIED");
		}
	});

	it("a deny on calls beneath it refuses a module's reads, and leaves the host's and the assigning module's", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.x.**:call")] });
		await api.store.assignProxy();
		expect(await api.reader.readAt(["store", "late", "x"], "s")).toBe("PERMISSION_DENIED");
		expect(api.store.late.x.s).toBe("v");
		expect(await api.store.readAssigned()).toBe("v");
	});

	it("a Proxy the module swaps into its own data after load is refused under the deny on its member", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "k.o.pfn")] });
		expect(await api.reader.callAt(["k", "o"], "pfn")).toBe("PERMISSION_DENIED");
		await api.reader.callAt(["k"], "swap");
		expect(await api.reader.callAt(["k", "o"], "pfn")).toBe("PERMISSION_DENIED");
	});

	it("a Proxy the module swaps into its own data after load is refused under the deny on the holder", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "k.o.**")] });
		expect(await api.reader.callAt(["k", "o"], "pfn")).toBe("PERMISSION_DENIED");
		await api.reader.callAt(["k"], "swap");
		expect(await api.reader.callAt(["k", "o"], "pfn")).toBe("PERMISSION_DENIED");
	});
});

describe.each(CONFIGS)("an assigned Proxy answers for itself where no rule refuses (#2300) > $mode / $runtime", ({ mode, runtime }) => {
	const data = () => ({ s: "v", obj: { k: 1 }, fn: () => 1 });

	it("keys and JSON keep the Proxy's own order after a write and a delete", async () => {
		const api = await boot({ mode, runtime }, { rules: [] });
		const late = await nodeAt(api, "store.late");
		late.x = new Proxy(data(), {});
		const x = api.store.late.x;
		x.n = 3;
		delete x.s;
		expect(Object.keys(x)).toEqual(["obj", "fn", "n"]);
		expect(JSON.stringify(x)).toBe('{"obj":{"k":1},"n":3}');
		expect(JSON.stringify(api.store.late)).toContain('"x":{"obj":{"k":1},"n":3}');
	});

	it("length, name, prototype and toJSON are the Proxy's own answers", async () => {
		const api = await boot({ mode, runtime }, { rules: [] });
		const late = await nodeAt(api, "store.late");
		late.p = new Proxy(data(), {});
		late.m = new Proxy(new Map(), {});
		late.g = new Proxy({}, { get: (target, key) => (typeof key === "string" ? `g:${key}` : undefined) });
		const own = (node) => [node.length, node.name, node.prototype, node.toJSON];
		expect(own(api.store.late.p)).toEqual([undefined, undefined, undefined, undefined]);
		expect(own(api.store.late.m)).toEqual([undefined, undefined, undefined, undefined]);
		expect(own(api.store.late.g)).toEqual(["g:length", "g:name", "g:prototype", "g:toJSON"]);
	});

	it.each([
		["on", []],
		["off", null]
	])("the host is handed the Proxy itself by a run with a tree of its own, permissions %s", async (_state, rules) => {
		const api = await boot({ mode, runtime }, { rules });
		const target = { k: 1 };
		const px = new Proxy(target, {});
		(await nodeAt(api, "store.late")).x = px;
		const handed = [];
		for (const own of [false, true, true, false]) {
			await api.slothlet.context.run.self({}, async () => {
				if (own) await api.slothlet.api.add("extra", EXTRA);
				const x = api.store.late.x;
				x.k += 1;
				handed.push(x === px);
			});
		}
		// A run with no tree of its own reads the instance's node, as the host does outside a run.
		expect(handed).toEqual([false, true, true, false]);
		expect(target.k).toBe(5);
	});

	it.each(["store.late.x.**", "store.late.x.s"])("a deny on %s holds in a run with a tree of its own", async (target) => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", target), deny("reader.**", target.replace(".x.", ".fx."))] });
		const late = await nodeAt(api, "store.late");
		late.x = new Proxy(data(), {});
		late.fx = Object.assign(() => 7, data());
		await api.slothlet.context.run.self({}, async () => {
			await api.slothlet.api.add("extra", EXTRA);
			expect(await api.reader.readAt(["store", "late", "x"], "s")).toBe("PERMISSION_DENIED");
			expect(await api.reader.readAt(["store", "late", "fx"], "s")).toBe("PERMISSION_DENIED");
			// A deny on one member leaves the others' calls; a deny beneath the node refuses them.
			const call = target.endsWith(".**") ? "PERMISSION_DENIED" : 1;
			expect(await api.reader.callAt(["store", "late", "x"], "fn")).toBe(call);
			expect(await api.reader.callAt(["store", "late", "fx"], "fn")).toBe(call);
		});
	});

	it("a namespace a module stored on its node reads and is kept from writes as the namespace", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.ns.**")] });
		await api.store.keepNamespace();
		const at = ["store", "late", "ns"];
		expect(await api.reader.typeAt(at, "api")).toBe("object");
		expect(await api.reader.writeAt(at, 1, "metadata", "stored")).toBe("PERMISSION_DENIED");
	});

	it("under a deny on store.late.x.s the JSON holds only what the reader has", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.x.s")] });
		(await nodeAt(api, "store.late")).x = new Proxy(data(), {});
		expect((await api.reader.serializedAt(["store", "late", "x"])).json).toBe('{"obj":{"k":1}}');
	});
});

/** Opens a run in the current one. */
const nested = (api, fn) => api.slothlet.context.run.self({}, fn);

/**
 * What a run with a tree of its own answers where the host changes a Proxy a module put into its data after load, and the
 * Proxy's traps write what they were asked: each row's `inRun`, what it answers, and what the instance holds after.
 */
const TRAP_WRITES = [
	{
		name: "a set",
		inRun: async ({ api }) => ((api.data.prox2.k = 3), [api.data.prox2.k, api.data.cfg.ps ?? null]),
		answers: [3, 1],
		compiled: ["self.data.prox2.k", "self.data.cfg.ps ?? null"],
		compiledAnswers: [3, 1]
	},
	{
		name: "a definition",
		inRun: async ({ api }) => (
			Object.defineProperty(api.data.prox2, "d", { value: 3, configurable: true, enumerable: true, writable: true }),
			[api.data.prox2.d, api.data.cfg.pd ?? null]
		),
		answers: [3, 1],
		compiled: ["self.data.prox2.d", "self.data.cfg.pd ?? null"],
		compiledAnswers: [3, 1]
	},
	{
		name: "a Proxy handed to module code",
		inRun: async ({ api }) => [
			await api.calls.sameAsSelf(api.data.prox2, "prox2"),
			await api.calls.writeVia(api.data.prox2, "k", 9),
			api.data.prox2.k ?? null,
			api.data.cfg.ps ?? null
		],
		answers: [[false, false], 9, 9, 1],
		compiled: ["self.data.prox2.k ?? null", "self.data.cfg.ps ?? null"],
		compiledAnswers: [9, 1]
	},
	{
		name: "a trap writing through a node the module captured",
		inRun: async ({ api }) => ((api.data.prox5.pz = 3), [api.data.prox5.pz ?? null, api.data.obj2.pz ?? null, await api.calls.getBumps()]),
		answers: [3, 3, 1],
		compiled: ["self.data.obj2.pz ?? null", "cap.obj2.pz ?? null"],
		compiledAnswers: [3, 3]
	},
	{
		name: "a trap counting in a node",
		inRun: async ({ api }) => ((api.data.prox2.k = 4), [api.data.prox2.k ?? null, api.data.cfg.ps ?? null]),
		answers: [4, 1],
		compiled: ["self.data.cfg.ps ?? null"],
		compiledAnswers: [1]
	},
	{
		name: "a setter and a Proxy three runs deep",
		inRun: ({ api, view }) =>
			nested(api, () =>
				nested(api, async (inner) => {
					api.data.acc2.put2 = 1;
					api.data.prox2.k = 4;
					return [
						inner.data.cfg.cnt ?? null,
						view.data.cfg.cnt ?? null,
						await api.calls.getNoted(),
						api.data.cfg.ps ?? null,
						view.data.prox2.k ?? null
					];
				})
			),
		answers: [null, null, 1, 1, 4]
	},
	{
		name: "a trap writing through self",
		inRun: async ({ api, view }) => ((api.data.proxV.k = 68), [api.data.cfg.sv ?? null, view.data.cfg.sv ?? null]),
		answers: [68, 68],
		compiled: ["self.data.cfg.sv ?? null", "cap.data.cfg.sv ?? null"],
		compiledAnswers: [68, 68],
		after: (api) => api.data.cfg.sv ?? null,
		held: null
	}
];

describe.each(CONFIGS)("code compiled from a string runs as no module (#2300) > $mode / $runtime", ({ mode, runtime }) => {
	it("is refused a member of an assigned Proxy, as it is a member of a plain object beside it", async () => {
		const api = await slothlet({
			base: COUNTING,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "calls.**", target: "capability:code", effect: "allow" }] }
		});
		instances.push(api);
		await api.calls.capture();
		await api.calls.captureMore();
		api.data.prox2.k = 3;
		const compiled = async (source) => {
			try {
				return await api.calls.evalCold(source);
			} catch (error) {
				return error.code;
			}
		};
		expect(await compiled("self.data.cfg.ps")).toBe("PERMISSION_DENIED");
		expect(await compiled("self.data.prox2.k")).toBe("PERMISSION_DENIED");
	});
});

/**
 * An instance of the modules whose Proxies count their traps' writes, its own runs' trees mounted by {@link ownTree}.
 * @param {object} config - The mode, the runtime and whether the permission system is on.
 * @returns {Promise<object>} The api.
 */
async function counting({ mode, runtime, permissions }) {
	const api = await slothlet({
		base: COUNTING,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {})
	});
	instances.push(api);
	await api.calls.capture();
	await api.calls.captureMore();
	await api.calls.captureRound4();
	return api;
}

/** Open a run with a tree of its own and run `fn` in it, with the run's view. */
const ownTree = (api, fn) =>
	api.slothlet.context.run.self({}, async (view) => {
		await api.slothlet.api.add("extra", COUNTING_EXTRA);
		return fn(view);
	});

describe.each(CONFIGS.flatMap((config) => [false, true].map((permissions) => ({ ...config, permissions }))))(
	"the host's change through a Proxy put into the data takes the traps' writes with it (#2300) > $mode / $runtime, permissions $permissions",
	(config) => {
		it.each(TRAP_WRITES)("$name", async ({ inRun, answers, compiled = [], compiledAnswers = [], after, held }) => {
			const api = await counting(config);
			const [got, seen] = await ownTree(api, async (view) => {
				const host = await inRun({ api, view });
				// Code compiled from a string runs as no module, so it is asked only with the permission system off.
				const read = [];
				if (!config.permissions) for (const source of compiled) read.push(await api.calls.evalCold(source));
				return [host, read];
			});
			expect(got).toEqual(answers);
			expect(seen).toEqual(config.permissions ? [] : compiledAnswers);
			if (after) expect(after(api)).toEqual(held);
		});

		it("a Proxy kept from one run is the one the next run is handed, and its writes count once each", async () => {
			const api = await counting(config);
			let kept;
			const first = await ownTree(api, () => {
				kept = api.data.prox2;
				kept.k = 1;
				return [api.data.cfg.ps ?? null, typeof kept];
			});
			const second = await ownTree(api, () => {
				const next = api.data.prox2;
				const same = next === kept;
				kept.k = 2;
				const afterKept = api.data.cfg.ps ?? null;
				next.k = 3;
				return [same, afterKept, api.data.cfg.ps ?? null];
			});
			expect(first).toEqual([1, "object"]);
			// With the permission system on, a run reads its own copy of the count the kept Proxy's trap writes past it.
			expect(second).toEqual(config.permissions ? [true, 1, 2] : [true, 2, 3]);
		});
	}
);

describe.each(CONFIGS)("the host closes a module's own Proxy (#2398) > $mode / $runtime", ({ mode, runtime }) => {
	it.each(CLOSURES)("%s: the deny on the folder keeps the reads, the calls and the writes gated", async (closure) => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "vault.**")] });
		const px = await nodeAt(api, "vault.px");
		if (closure !== "none") Object[closure](px);
		const at = ["vault", "px"];
		expect(await api.reader.readAt(at, "deep", "pub")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn")).toBe("PERMISSION_DENIED");
		expect(await api.reader.writeAt(at, 1, "deep", "pub")).toBe("PERMISSION_DENIED");
	});
});

describe.each(CONFIGS)("a deny on a member of a plain object export > $mode / $runtime", ({ mode, runtime }) => {
	it("a plain object export under the same rule is refused", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pln.box")] });
		expect(await api.reader.readAt(["pln"], "box", "s")).toBe("PERMISSION_DENIED");
	});
});
