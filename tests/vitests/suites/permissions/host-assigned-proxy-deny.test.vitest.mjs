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
 * @fileoverview A deny reaches a Proxy in a module's data the host assigned after load, whatever the host closed the
 *   module's own Proxy with, and reaches what a member of the module's own Proxy holds (#2300, #2398, #1880).
 * @description
 * A Proxy the host assigns into a module's data after load is handed to other modules as it is, so no rule applies to
 * reading it, calling its members or listing what they hold — where the same members on a function assigned the same
 * way are refused, and direct reads and calls through a Proxy the module exports itself are refused under the same
 * rule (#2300). A deny on one member of the module's own Proxy, or on a rule beneath it, must reach what that member
 * holds, as it does on a plain object export; it reaches nothing today (#1880). And a module's own Proxy the host
 * closes keeps every read gated — `Object.freeze` opens the reads, the calls and the writes today, where
 * `Object.preventExtensions` and `Object.seal` do not (#2398). Eager and lazy; async and live. Outside and inside a
 * full run for the host-assigned rows.
 * @module tests/vitests/suites/permissions/host-assigned-proxy-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_2300_host_proxy/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The closures the host applies to a module's own Proxy, in the order #2398's table holds them. */
const CLOSURES = ["none", "preventExtensions", "seal", "freeze"];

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
	for (const node of ["store", "pxy", "ep", "vault", "reader"]) await api[node];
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
		expect(await api.reader.keysAt(at, "obj")).toEqual([]);
		// The writes were already refused.
		expect(await api.reader.writeAt(at, 1, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.writeAt(at, 2, "obj", "k")).toBe("PERMISSION_DENIED");
	});

	it("denies on the single keys alone refuse the same routes", async () => {
		const api = await boot(
			{ mode, runtime },
			{
				rules: [
					deny("reader.**", "store.late.x.s"),
					deny("reader.**", "store.late.x.fn"),
					deny("reader.**", "store.late.x.obj"),
					deny("reader.**", "store.late.x.obj.k")
				]
			}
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

	it("a Proxy inside an object the host assigns is covered by the deny on the object", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.late.h.**")] });
		const late = await nodeAt(api, "store.late");
		late.h = { x: new Proxy({ s: "v2", obj: { k: 1 }, fn: () => 1 }, {}) };
		const at = ["store", "late", "h", "x"];
		expect(await api.reader.readAt(at, "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.callAt(at, "fn")).toBe("PERMISSION_DENIED");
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

describe.each(CONFIGS)("a deny on a member of the module's own Proxy (#1880) > $mode / $runtime", ({ mode, runtime }) => {
	it("a deny on the member refuses the read of what it holds, and the routes that reach it", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pxy.box")] });
		expect(await api.reader.readAt(["pxy"], "box", "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.describeAt(["pxy"], "box", "s")).toBe("PERMISSION_DENIED");
		const serialized = await api.reader.serializedAt(["pxy"]);
		expect(serialized.json).not.toContain("PX-SECRET");
		expect(serialized.inspect).not.toContain("PX-SECRET");
	});

	it("a deny on a function member refuses its call", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pxy.fn")] });
		expect(await api.reader.callAt(["pxy"], "fn")).toBe("PERMISSION_DENIED");
	});

	it("a rule beneath the member refuses the reads", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pxy.box.**")] });
		expect(await api.reader.readAt(["pxy"], "box", "s")).toBe("PERMISSION_DENIED");
	});

	it("a deny on a key of the member refuses the read", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pxy.box.s")] });
		expect(await api.reader.readAt(["pxy"], "box", "s")).toBe("PERMISSION_DENIED");
	});

	it("a deny on a key beneath the member refuses the read", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pxy.deep.h")] });
		expect(await api.reader.readAt(["pxy"], "deep", "h")).toBe("PERMISSION_DENIED");
	});

	it("the same holds at a root-level file", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "ep.box")] });
		expect(await api.reader.readAt(["ep"], "box", "s")).toBe("PERMISSION_DENIED");
		expect(await api.reader.keysAt(["ep"])).toEqual(["a"]);
		const serialized = await api.reader.serializedAt(["ep"]);
		expect(serialized.json).not.toContain("SECRET");
	});

	it("a plain object export under the same rule is refused", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "pln.box")] });
		expect(await api.reader.readAt(["pln"], "box", "s")).toBe("PERMISSION_DENIED");
	});

	it("a write beneath a member the module's own Proxy holds is refused", async () => {
		const api = await boot({ mode, runtime }, { rules: [deny("reader.**", "store.x1.obj")] });
		expect(await api.reader.writeAt(["store", "x1"], 2, "obj", "k")).toBe("PERMISSION_DENIED");
	});
});
