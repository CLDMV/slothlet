/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-result-twin.test.vitest.mjs
 *	@Date: 2026-12-12T14:19:11-08:00 (1797113951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:19:11-08:00 (1797113951)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a getter returns is held to a rule as the same object exported directly is.
 *
 * @description
 * Fixture `api_test_getter_twin`: `store` holds getters (`g`, `gf`, `gl`, `gn`, `gd`) and, beside each, a plain member
 * holding the same shape (`t`, `tf`, `tl`, `tn`, `td`), the getter's twin: the object a getter returns is the object
 * the twin member holds, as a module could have exported it directly. `guest` reads, lists, describes, spreads,
 * serializes, iterates and calls members by path and reports every outcome as plain data, so each row states the
 * getter's answer and the twin's answer side by side and compares them under the same rule set written once for each
 * path. No row takes its expectation from what the code answers today: the twin is the reference for every rule below
 * the getter. Rules on the getter's own member are held by their own rows: a read or a call of it is enough to run
 * the getter, a deny of both refuses it before it runs, and the plain value it answers is checked for the read.
 *
 * @module tests/vitests/suites/permissions/getter-result-twin
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_getter_twin");

/** The refusal a denied read, call or listing is answered with. */
const DENIED = "PERMISSION_DENIED";

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const CONFIGS = MODES.flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));

/** The members of the object shape compared one by one, and the functions called. */
const NAMES = ["s", "n", "fn", "sub", "sub.x", "sub.deep", "sub.deep.y", "sub.fn2"];
const CALLS = ["fn", "sub.fn2"];

/** The members of the shape with a getter of its own. */
const NESTED_NAMES = ["s", "inner", "inner.k", "inner.fn", "inner.sub", "inner.sub.z"];
const NESTED_CALLS = ["inner.fn"];

const deny = (target, extra = {}) => ({ caller: "guest.**", target, effect: "deny", ...extra });
const allow = (target, extra = {}) => ({ caller: "guest.**", target, effect: "allow", ...extra });

/** Rule sets for the object shape, each written for the path `p` of the getter or of its twin. */
const OBJECT_SETS = {
	"deny a data member": { rules: (p) => [deny(`${p}.s`)] },
	"deny a function member": { rules: (p) => [deny(`${p}.fn`)] },
	"deny a function member's read": { rules: (p) => [deny(`${p}.fn:read`)] },
	"deny a function member's call": { rules: (p) => [deny(`${p}.fn:call`)] },
	"deny an object member": { rules: (p) => [deny(`${p}.sub`)] },
	"deny the subtree of an object member": { rules: (p) => [deny(`${p}.sub.**`)] },
	"deny a member two levels down": { rules: (p) => [deny(`${p}.sub.deep.y`)] },
	"deny a number and a nested function's call": { rules: (p) => [deny(`${p}.n`), deny(`${p}.sub.fn2:call`)] },
	"policy deny, the object and one function's call allowed": {
		policy: "deny",
		rules: (p) => [allow(p), allow(`${p}.fn:call`)]
	},
	"policy deny, everything below allowed but one member": {
		policy: "deny",
		rules: (p) => [allow(`${p}.**`), deny(`${p}.sub.x`)]
	}
};

const FROZEN_SETS = ["deny a data member", "deny a function member", "deny an object member", "deny the subtree of an object member"];

const LIST_SETS = {
	"deny an element": { rules: (p) => [deny(`${p}.1`)] },
	"deny an element's member": { rules: (p) => [deny(`${p}.1.name`)] },
	"deny an element's function call": { rules: (p) => [deny(`${p}.1.fn:call`)] }
};

const NESTED_SETS = {
	"deny a member of the nested answer": { rules: (p) => [deny(`${p}.inner.k`)] },
	"deny a call of the nested answer": { rules: (p) => [deny(`${p}.inner.fn:call`)] },
	"deny below the nested answer": { rules: (p) => [deny(`${p}.inner.sub.**`)] },
	"deny the nested getter": { rules: (p) => [deny(`${p}.inner`)] }
};

describe("a getter's answer is held to the rules as the same object exported directly is", () => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base, mount the guest and the peer, and wait for the folder.
	 * @param {object} config - `mode` and `runtime`, and `context` for the instance.
	 * @param {object} permissions - The permission settings.
	 * @returns {Promise<object>} The api.
	 */
	async function open({ mode, runtime, context }, permissions) {
		api = await slothlet({
			base: path.join(FIXTURE, "base"),
			mode,
			runtime,
			silent: true,
			...(context === undefined ? {} : { context }),
			permissions
		});
		await api.slothlet.api.add("guest", path.join(FIXTURE, "guest"), { id: "guest" });
		await api.slothlet.api.add("peer", path.join(FIXTURE, "peer"), { id: "peer" });
		await api.store;
		return api;
	}

	/**
	 * Where the reads run: outside any run, in a full-isolation run, or in a partial one.
	 * @type {Record<string, function(object, function(): Promise<*>): Promise<*>>}
	 */
	const PLACES = {
		plain: (_, fn) => fn(),
		"a full run": (instance, fn) => instance.slothlet.context.run({}, fn),
		"a partial run": (instance, fn) => instance.slothlet.context.scope({ context: {}, isolation: "partial", fn })
	};

	/**
	 * Read the same battery at the getter and at its twin under one rule set and return both answers.
	 * @param {object} config - The load's `mode` and `runtime`.
	 * @param {object} set - The rule set.
	 * @param {Array<string>} pair - The getter's member and its twin's.
	 * @param {object} [options] - `permissions` to add, `place` to read in, `names` and `calls` to read.
	 * @returns {Promise<{left: object, right: object}>} The getter's outcomes and the twin's.
	 */
	async function both(config, set, pair, options = {}) {
		const paths = pair.map((member) => `store.${member}`);
		await open(config, {
			mode: "on",
			policy: set.policy ?? "allow",
			rules: paths.flatMap((p) => set.rules(p)),
			...options.permissions
		});
		return measure(paths, options);
	}

	/**
	 * Read the battery at two paths.
	 * @param {Array<string>} paths - The getter's path and its twin's.
	 * @param {object} options - `place`, `names`, `calls`, `list`, `handOn`.
	 * @returns {Promise<{left: *, right: *}>} Both outcomes.
	 */
	async function measure(paths, options = {}) {
		const place = PLACES[options.place ?? "plain"];
		const names = options.names ?? NAMES;
		const calls = options.calls ?? CALLS;
		const take = (p) =>
			options.list ? api.guest.probe.listBattery(p) : options.handOn ? api.guest.probe.handOn(`${p}.fn`) : api.guest.probe.battery(p, names, calls);
		return place(api, async () => ({ left: await take(paths[0]), right: await take(paths[1]) }));
	}

	describe.each(CONFIGS)("$mode / $runtime", (config) => {
		describe.each(Object.entries(PLACES).map(([place]) => place))("read in %s", (place) => {
			it.each(Object.entries(OBJECT_SETS))("%s: the getter answers as its twin", async (_, set) => {
				const { left, right } = await both(config, set, ["g", "t"], { place });
				expect(left).toEqual(right);
				// The rule set refuses something on the twin, so the comparison is not between two open answers.
				expect(JSON.stringify(right)).toContain(DENIED);
			});
		});

		it("with no rules at all the getter answers as its twin, and nothing is refused", async () => {
			const { left, right } = await both(config, { rules: () => [] }, ["g", "t"]);
			expect(left).toEqual(right);
			expect(JSON.stringify(left)).not.toContain(DENIED);
		});

		it.each(FROZEN_SETS)("a frozen answer, %s: the getter answers as its twin", async (name) => {
			const { left, right } = await both(config, OBJECT_SETS[name], ["gf", "tf"]);
			expect(left).toEqual(right);
		});

		it.each(Object.entries(LIST_SETS))("a list the getter returns, %s: every route answers as its twin", async (_, set) => {
			const { left, right } = await both(config, set, ["gl", "tl"], { list: true });
			expect(left).toEqual(right);
			expect(JSON.stringify(right)).toContain(DENIED);
		});

		it("a list the getter returns with no rules reads as its twin", async () => {
			const { left, right } = await both(config, { rules: () => [] }, ["gl", "tl"], { list: true });
			expect(left).toEqual(right);
			expect(left.map).toEqual(["a", "b", "c"]);
			expect(left.filter).toEqual(["a", "c"]);
			expect(left.slice).toEqual(["a", "b"]);
			expect(left.forEach).toEqual(["a", "b", "c"]);
		});

		it.each(Object.entries(NESTED_SETS))("a getter inside the answer, %s: it answers as its twin", async (_, set) => {
			const { left, right } = await both(config, set, ["gn", "tn"], { names: NESTED_NAMES, calls: NESTED_CALLS });
			expect(left).toEqual(right);
			expect(JSON.stringify(right)).toContain(DENIED);
		});

		it("a function read through the getter and handed to another module is run as its twin's is", async () => {
			for (const [name, set] of [
				["none", { rules: () => [] }],
				["fn", OBJECT_SETS["deny a function member"]],
				["fn:call", OBJECT_SETS["deny a function member's call"]],
				["fn:read", OBJECT_SETS["deny a function member's read"]]
			]) {
				const { left, right } = await both(config, set, ["g", "t"], { handOn: true });
				expect(left, name).toBe(right);
				await api.shutdown();
				api = null;
			}
		});

		it("an object another module kept from an allowed read and handed on is read under the rules as its twin is", async () => {
			for (const name of ["deny a data member", "deny a function member's call", "deny the subtree of an object member"]) {
				const set = OBJECT_SETS[name];
				await open(config, { mode: "on", policy: "allow", rules: ["store.g", "store.t"].flatMap((p) => set.rules(p)) });
				const answers = [];
				for (const member of ["g", "t"]) {
					expect(await api.peer.stash.keep(`store.${member}`)).toBe("kept");
					expect(await api.guest.probe.keepFromPeer()).toBe("kept");
					answers.push(await api.guest.probe.keptBattery(NAMES, CALLS));
				}
				expect(answers[0], name).toEqual(answers[1]);
				expect(JSON.stringify(answers[1]), name).toContain(DENIED);
				await api.shutdown();
				api = null;
			}
		});

		it("in a full run a write into the answer stays in the run, as it does into its twin", async () => {
			await open(config, { mode: "on", policy: "allow", rules: [] });
			const inside = await api.slothlet.context.run({}, async () => ({
				g: await api.guest.probe.put("store.g", "s", "w"),
				t: await api.guest.probe.put("store.t", "s", "w")
			}));
			expect(inside).toEqual({ g: "w", t: "w" });
			expect(api.store.g.s).toBe("s");
			expect(api.store.t.s).toBe("s");
		});

		it("a rule with gating.read off: the getter answers as its twin", async () => {
			for (const name of ["deny a data member", "deny a function member's call", "deny an object member"]) {
				const { left, right } = await both(config, OBJECT_SETS[name], ["g", "t"], { permissions: { gating: { read: false } } });
				expect(left, name).toEqual(right);
				await api.shutdown();
				api = null;
			}
		});

		it.each([
			["attribution precise", { caller: { attribution: "precise" } }],
			["attribution fast", { caller: { attribution: "fast" } }],
			["capture off", { caller: { capture: false } }]
		])("under %s the getter answers as its twin", async (_, permissions) => {
			for (const name of [
				"deny a data member",
				"deny a function member's call",
				"deny the subtree of an object member",
				"policy deny, the object and one function's call allowed"
			]) {
				const { left, right } = await both(config, OBJECT_SETS[name], ["g", "t"], { permissions });
				expect(left, name).toEqual(right);
				await api.shutdown();
				api = null;
			}
		});

		it("a rule with a condition holds for the getter's answer when it matches, and lets it through when it does not", async () => {
			const set = { rules: (p) => [deny(`${p}.fn`, { condition: { tag: "x" } }), deny(`${p}.sub.**`, { condition: { tag: "x" } })] };
			for (const tag of ["x", "y"]) {
				await open({ ...config, context: { tag } }, { mode: "on", policy: "allow", rules: ["store.g", "store.t"].flatMap((p) => set.rules(p)) });
				const { left, right } = await measure(["store.g", "store.t"]);
				expect(left, tag).toEqual(right);
				expect(JSON.stringify(right).includes(DENIED), tag).toBe(tag === "x");
				await api.shutdown();
				api = null;
			}
		});

		it("after a reload the getter's answer is held as its twin is", async () => {
			for (const name of ["deny a function member", "deny the subtree of an object member", "deny a data member"]) {
				const { left, right } = await both(config, OBJECT_SETS[name], ["g", "t"]);
				expect(left, name).toEqual(right);
				await api.slothlet.reload();
				await api.store;
				const again = await measure(["store.g", "store.t"]);
				expect(again.left, name).toEqual(again.right);
				expect(again.left, name).toEqual(left);
				await api.shutdown();
				api = null;
			}
		});
	});

	describe.each(CONFIGS)("an accessor an exported list holds: $mode / $runtime", (config) => {
		it("a deny at the element refuses it before the getter runs, and every route answers as the plain list", async () => {
			const set = { rules: (p) => [deny(`${p}.0`)] };
			await open(config, { mode: "on", policy: "allow", rules: ["store.arrg", "store.arrt"].flatMap((p) => set.rules(p)) });
			const before = api.store.runs.arrg;
			const { left, right } = await measure(["store.arrg", "store.arrt"], { list: true });
			expect(left).toEqual(right);
			expect(JSON.stringify(right)).toContain(DENIED);
			expect(api.store.runs.arrg).toBe(before);
		});

		it("a deny of the element's member answers as the plain list, and the getter ran", async () => {
			const set = { rules: (p) => [deny(`${p}.0.name`)] };
			await open(config, { mode: "on", policy: "allow", rules: ["store.arrg", "store.arrt"].flatMap((p) => set.rules(p)) });
			const { left, right } = await measure(["store.arrg", "store.arrt"], { list: true });
			expect(left).toEqual(right);
			expect(api.store.runs.arrg).toBeGreaterThan(0);
		});

		it("with no rules the list reads as the plain one", async () => {
			await open(config, { mode: "on", policy: "allow", rules: [] });
			const { left, right } = await measure(["store.arrg", "store.arrt"], { list: true });
			expect(left).toEqual(right);
			expect(left.map).toEqual(["zero", "one", "two"]);
		});
	});

	describe.each(CONFIGS)("a rule on the getter's own member: $mode / $runtime", (config) => {
		const rows = (rules, policy = "allow") => open(config, { mode: "on", policy, rules });

		it("a read deny alone lets the getter run, as a call of it is enough", async () => {
			await rows([deny("store.g:read")]);
			const before = api.store.runs.g;
			expect(await api.guest.probe.read("store.g")).toEqual({ s: "s", n: 1, fn: "[fn]", sub: { x: "x", deep: { y: "y" }, fn2: "[fn]" } });
			expect(api.store.runs.g).toBeGreaterThan(before);
		});

		it("a call deny alone lets the getter run, as a read of it is enough", async () => {
			await rows([deny("store.g:call")]);
			const before = api.store.runs.g;
			expect((await api.guest.probe.read("store.g")).s).toBe("s");
			expect(api.store.runs.g).toBeGreaterThan(before);
		});

		it("a deny of both the read and the call refuses the getter before it runs", async () => {
			await rows([deny("store.g:read"), deny("store.g:call")]);
			const before = api.store.runs.g;
			expect(await api.guest.probe.read("store.g")).toBe(DENIED);
			expect(await api.guest.probe.read("store.g.s")).toBe(DENIED);
			expect(api.store.runs.g).toBe(before);
		});

		it("a deny with no level refuses the getter before it runs", async () => {
			await rows([deny("store.g")]);
			const before = api.store.runs.g;
			expect(await api.guest.probe.read("store.g")).toBe(DENIED);
			expect(await api.guest.probe.read("store.g.s")).toBe(DENIED);
			expect(api.store.runs.g).toBe(before);
		});

		it("under a policy deny, an allow of the call alone runs the getter and the members below stay denied as the twin's are", async () => {
			await rows([allow("store.g:call"), allow("store.t:call")], "deny");
			const left = await api.guest.probe.battery("store.g", NAMES, CALLS);
			const right = await api.guest.probe.battery("store.t", NAMES, CALLS);
			expect(left.names).toEqual(right.names);
			expect(left.calls).toEqual(right.calls);
		});

		it("a plain value the getter answers is checked for the read after it ran, as its twin is", async () => {
			await rows([deny("store.gd:read"), deny("store.td:read")]);
			const before = api.store.runs.gd;
			expect(await api.guest.probe.read("store.td")).toBe(DENIED);
			expect(await api.guest.probe.read("store.gd")).toBe(DENIED);
			expect(api.store.runs.gd).toBeGreaterThan(before);
		});

		it("a call deny alone leaves the plain value readable, as its twin is", async () => {
			await rows([deny("store.gd:call"), deny("store.td:call")]);
			expect(await api.guest.probe.read("store.td")).toBe(7);
			expect(await api.guest.probe.read("store.gd")).toBe(7);
		});

		it("a deny with no level refuses a plain value getter before it runs", async () => {
			await rows([deny("store.gd")]);
			const before = api.store.runs.gd;
			expect(await api.guest.probe.read("store.gd")).toBe(DENIED);
			expect(api.store.runs.gd).toBe(before);
		});
	});

	describe("the rest stays as it was", () => {
		it.each(CONFIGS)("without permissions the getter and its twin read the same ($mode / $runtime)", async (config) => {
			await open(config, undefined);
			const left = await api.guest.probe.battery("store.g", NAMES, CALLS);
			const right = await api.guest.probe.battery("store.t", NAMES, CALLS);
			expect(left).toEqual(right);
			expect(JSON.stringify(left)).not.toContain(DENIED);
		});

		it.each(CONFIGS)("the host reads the getter's answer as it is ($mode / $runtime)", async (config) => {
			await open(config, { mode: "on", policy: "allow", rules: [deny("store.g.**"), deny("store.t.**")] });
			expect(api.store.g.s).toBe("s");
			expect(api.store.g.fn()).toBe("fn");
			expect(api.store.g).toBe(api.store.g);
		});
	});
});
