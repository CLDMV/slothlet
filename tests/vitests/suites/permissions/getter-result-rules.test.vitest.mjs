/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-result-rules.test.vitest.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A rule on a getter covers what the getter returns, not only what it answers as plain data.
 *
 * @description
 * Fixture `api_test_getter_result_rules`: `store` holds getters whose results cover the kinds a rule on a getter has
 * to protect — an object it shares between two getters, a nested object, a list, a class instance, a function, a
 * promise of an object, another module's api node and a number — a plain member `direct` holding the same shape as
 * `nested` (the data twin, which becomes a node of its own), a getter handing a fresh object every read (`writable`,
 * so write rows never see an earlier row's write), and run counters showing whether a getter ran at all; `guest`
 * reads, calls, writes, describes, spreads and lists members by path — including members of what a getter returned —
 * and keeps what a call handed back; `peer` keeps what one of its own reads gave it and hands it on.
 *
 * A rule on the getter's own member protects what it returns, for reads, calls and writes, also when only the member
 * is named: the getter does not run at all when the rules refuse it, whatever it would return, and nothing of what it
 * returns is answered to a caller the rules refuse it to. For rules that name only what is below the getter, the view
 * a module reads the result through answers as the data twin's node answers: a member the rules deny is refused as a
 * read, a call of it is refused as a call, and it is left out of the listing, the descriptor and everything built on
 * them, while the members the rules allow come through as they are. What a module keeps from a read the rules allow
 * and hands on is data it chose to share, and reads it as it is.
 *
 * @module tests/vitests/suites/permissions/getter-result-rules
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_result_rules");

/** The refusal a denied read, call, write or listing is answered with. */
const DENIED = "PERMISSION_DENIED";

/** The refusal a write into what another module owns is answered with. */
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

/** The getters whose results the rules have to cover, by the member that holds them. */
const KINDS = ["obj", "again", "plain", "nested", "list", "instance", "fn", "promised", "node", "data"];

/** The targets a rule can name for the getter's own member, from the member up to the holder. */
const TARGETS = ["store.plain", "store.plain.**", "store.**", "store"];

/** The suffixes that take the read away, so the getter does not run. */
const READ_TAKING = ["store.plain", "store.plain:read", "store.plain:call"];

describe.each(getMatrixConfigs({}))("getter result rules > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base with `store` and `cache`, and mount `guest` and `peer`.
	 * @param {object} [permissions] - The permission settings.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions
		});
		await api.slothlet.api.add("guest", path.join(FIXTURE, "guest"), { id: "guest" });
		await api.slothlet.api.add("peer", path.join(FIXTURE, "peer"), { id: "peer" });
		// The lazy configs materialize on first touch; the counters are read from the module's own object.
		void api.store;
		return api;
	}

	/**
	 * The run counters before a row's reads.
	 * @returns {Record<string, number>} The counters.
	 */
	const counters = () => ({ ...api.store.runs });

	/**
	 * How often a getter ran since `before`.
	 * @param {Record<string, number>} before - The counters taken before.
	 * @param {string} key - The getter's member.
	 * @returns {number} The runs since `before`.
	 */
	const ran = (before, key) => api.store.runs[key] - before[key];

	describe("a rule on the getter's own member refuses the getter before it runs", () => {
		it.each(TARGETS)("a deny at %s refuses the object getter and everything through what it returns", async (target) => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target, effect: "deny" }] });
			const before = counters();
			expect(await api.guest.probe.read("store.plain")).toBe(DENIED);
			expect(await api.guest.probe.read("store.plain.s")).toBe(DENIED);
			expect(await api.guest.probe.call("store.plain.fn")).toBe(DENIED);
			expect(await api.guest.probe.describe("store.plain.s")).toBe(DENIED);
			expect(await api.guest.probe.spread("store.plain")).toBe(DENIED);
			expect(await api.guest.probe.values("store.plain")).toBe(DENIED);
			expect(await api.guest.probe.json("store.plain")).toBe(DENIED);
			expect(await api.guest.probe.keys("store.plain")).toBe(DENIED);
			expect(await api.guest.probe.write("store.plain.s", 5)).toBe(DENIED);
			// The getter itself never ran, and a member the rule does not name answers as before.
			expect(ran(before, "plain")).toBe(0);
			expect(await api.guest.probe.call("cache.fn")).toBe("cache");
		});

		it.each(KINDS)("a deny at the getter's own member refuses the %s getter whatever it would return", async (kind) => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: `store.${kind}`, effect: "deny" }] });
			const before = counters();
			expect(await api.guest.probe.read(`store.${kind}`)).toBe(DENIED);
			expect(ran(before, kind)).toBe(0);
		});

		it.each(READ_TAKING)("a deny at %s refuses the getter as a read, and it does not run", async (target) => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target, effect: "deny" }] });
			const before = counters();
			expect(await api.guest.probe.read("store.plain")).toBe(DENIED);
			expect(ran(before, "plain")).toBe(0);
		});

		it("a :write deny on the getter takes the write away and leaves the read", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.plain:write", effect: "deny" }] });
			const before = counters();
			expect(await api.guest.probe.read("store.plain")).toEqual({ s: "value", fn: expect.any(Function) });
			expect(await api.guest.probe.spread("store.plain")).toEqual({ s: "value", fn: expect.any(Function) });
			expect(await api.guest.probe.call("store.plain.fn")).toBe("called");
			expect(await api.guest.probe.write("store.plain.s", 5)).toBe(NOT_OWNED);
			expect(ran(before, "plain")).toBeGreaterThan(0);
		});

		it("a getter returning plain data does not run when the rules refuse it, and answers as before", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.data", effect: "deny" }] });
			const before = counters();
			expect(await api.guest.probe.read("store.data")).toBe(DENIED);
			expect(ran(before, "data")).toBe(0);
		});
	});

	describe("a rule on what is below the getter protects what it returns", () => {
		it("a deny below the getter refuses the denied member and lets the rest through, as the data twin answers", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.nested.inner.deep", effect: "deny" }] });
			const before = counters();
			// The getter itself is not named, so it runs, and the result is answered as the view it is.
			expect(await api.guest.probe.read("store.nested")).toEqual({ inner: { open: "open", fn: expect.any(Function) } });
			expect(await api.guest.probe.read("store.nested.inner")).toEqual({ open: "open", fn: expect.any(Function) });
			// The denied member is refused as a read, and left out of the listing and the descriptor, as the twin's node
			// leaves it out.
			expect(await api.guest.probe.read("store.nested.inner.deep")).toBe(DENIED);
			expect(await api.guest.probe.read("store.nested.inner.open")).toBe("open");
			expect(await api.guest.probe.call("store.nested.inner.fn")).toBe("called");
			expect(await api.guest.probe.keys("store.nested.inner")).toEqual(["fn", "open"]);
			expect(await api.guest.probe.spread("store.nested.inner")).toEqual({ open: "open", fn: expect.any(Function) });
			expect(await api.guest.probe.values("store.nested.inner")).toEqual(["open", null]);
			expect(await api.guest.probe.json("store.nested.inner")).toBe('{"open":"open"}');
			expect(await api.guest.probe.describe("store.nested.inner.deep")).toBeUndefined();
			expect(await api.guest.probe.write("store.nested.inner.deep", 5)).toBe(NOT_OWNED);
			expect(ran(before, "nested")).toBeGreaterThan(0);
			// The rule names the getter's subtree alone: the twin answers as it did before it.
			expect(await api.guest.probe.read("store.direct.inner.deep")).toBe("deep");
			expect(await api.guest.probe.keys("store.direct.inner")).toEqual(["deep", "fn", "open"]);
			expect(await api.guest.probe.read("store.direct.inner")).toEqual({
				deep: "deep",
				open: "open",
				fn: expect.any(Function)
			});
		});

		it("a deny on the subtree below the getter refuses everything it names, as the data twin answers", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.nested.inner.**", effect: "deny" }] });
			expect(await api.guest.probe.read("store.nested")).toEqual({});
			expect(await api.guest.probe.read("store.nested.inner")).toBe(DENIED);
			expect(await api.guest.probe.read("store.nested.inner.deep")).toBe(DENIED);
			expect(await api.guest.probe.read("store.nested.inner.open")).toBe(DENIED);
			expect(await api.guest.probe.call("store.nested.inner.fn")).toBe(DENIED);
			expect(await api.guest.probe.keys("store.nested.inner")).toBe(DENIED);
			expect(await api.guest.probe.spread("store.nested.inner")).toBe(DENIED);
			// The rule names the getter's subtree alone: the twin answers as it did before it.
			expect(await api.guest.probe.read("store.direct.inner")).toEqual({
				deep: "deep",
				open: "open",
				fn: expect.any(Function)
			});
			expect(await api.guest.probe.read("store.direct.inner.deep")).toBe("deep");
		});

		it("a deny below the getter refuses the function member a rule names, as a call is", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.nested.inner.fn:call", effect: "deny" }] });
			expect(await api.guest.probe.read("store.nested.inner.deep")).toBe("deep");
			expect(await api.guest.probe.call("store.nested.inner.fn")).toBe(DENIED);
		});
	});

	describe("the getter's result is not a node of its own", () => {
		it("the host gets the real object, and two getters returning one object give the same object", async () => {
			await load({ mode: "on", policy: "allow", rules: [] });
			expect(api.store.obj).toBe(api.store.again);
			expect(api.store.plain).toBe(api.store.obj);
		});

		it("a getter returning plain data hands the value as it holds it", async () => {
			await load({ mode: "on", policy: "allow", rules: [] });
			expect(await api.guest.probe.read("store.data")).toBe(7);
			expect(await api.guest.probe.read("store.list")).toEqual([1, 2, 3]);
			expect(await api.guest.probe.read("store.promised")).toEqual({ s: "promised" });
			expect(await api.guest.probe.call("store.fn")).toBe("given");
			expect(await api.guest.probe.read("store.instance.mark")).toBe("boxed");
		});

		it("another api node returned answers by its own path's rules, not the getter's", async () => {
			await load({
				mode: "on",
				policy: "allow",
				rules: [{ caller: "guest.**", target: "cache.key", effect: "deny" }]
			});
			const before = counters();
			// The rule on the subtree below the getter does not name the getter, so it runs; the node it returns answers
			// by the paths it stands for, which the rules deny.
			expect(await api.guest.probe.read("store.node")).toBe(DENIED);
			expect(await api.guest.probe.read("store.node.key")).toBe(DENIED);
			expect(await api.guest.probe.call("store.node.fn")).toBe("cache");
			expect(ran(before, "node")).toBeGreaterThan(0);
			// A rule on the getter's own member refuses it before it runs, the node included.
			await api.slothlet.permissions.rules.add({ caller: "guest.**", target: "store.node", effect: "deny" });
			expect(await api.guest.probe.call("store.node.fn")).toBe(DENIED);
			const after = counters();
			expect(await api.guest.probe.read("store.node")).toBe(DENIED);
			expect(ran(after, "node")).toBe(0);
		});

		it("a narrower allow below a denied getter does not resurrect it", async () => {
			await load({
				mode: "on",
				policy: "deny",
				rules: [
					{ caller: "guest.**", target: "store.nested", effect: "deny" },
					{ caller: "guest.**", target: "store.nested.inner.open", effect: "allow" }
				]
			});
			const before = counters();
			expect(await api.guest.probe.read("store.nested")).toBe(DENIED);
			expect(await api.guest.probe.read("store.nested.inner.open")).toBe(DENIED);
			// The narrower allow names the getter's subtree alone: the twin's member answers by the policy, which allows
			// nothing of it. A getter refuses the getter itself, so nothing below it is reached either.
			expect(await api.guest.probe.read("store.direct.inner.open")).toBe(DENIED);
			expect(ran(before, "nested")).toBe(0);
		});
	});

	describe("an object kept from an allowed read is data the module chose to share", () => {
		it("a module that kept a getter's object hands it on, and its reader reads it as it is", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.plain", effect: "deny" }] });
			expect(await api.peer.stash.keep("store.plain")).toBe("kept");
			expect(await api.guest.probe.keepFromCall("peer.stash.hand")).toBe("kept");
			expect(await api.guest.probe.readKept("s")).toBe("value");
		});
	});

	describe("the rest of the system stays as it is", () => {
		it("without permissions the guest reads everything as plain JS answers it", async () => {
			await load();
			expect(await api.guest.probe.read("store.plain.s")).toBe("value");
			expect(await api.guest.probe.call("store.plain.fn")).toBe("called");
			expect(await api.guest.probe.spread("store.plain")).toEqual({ s: "value", fn: expect.any(Function) });
			expect(await api.guest.probe.json("store.nested")).toBe('{"inner":{"deep":"deep","open":"open"}}');
			expect(await api.guest.probe.read("store.instance.mark")).toBe("boxed");
			expect(await api.guest.probe.call("store.node.fn")).toBe("cache");
		});

		it("permissions disabled answers as plain JS does", async () => {
			await load({ mode: "disabled", rules: [] });
			expect(await api.guest.probe.read("store.plain.s")).toBe("value");
			expect(await api.guest.probe.write("store.writable.s", 5)).toBe("done");
			expect(await api.guest.probe.read("store.data")).toBe(7);
		});

		it("a module the policy grants everything gets everything through the getter", async () => {
			await load({ mode: "on", policy: "deny", rules: [{ caller: "guest.**", target: "store.**:full", effect: "allow" }] });
			expect(await api.guest.probe.read("store.plain.s")).toBe("value");
			expect(await api.guest.probe.call("store.plain.fn")).toBe("called");
			expect(await api.guest.probe.spread("store.plain")).toEqual({ s: "value", fn: expect.any(Function) });
			expect(await api.guest.probe.keys("store.plain")).toEqual(["fn", "s"]);
			expect(await api.guest.probe.json("store.nested")).toBe('{"inner":{"deep":"deep","open":"open"}}');
			// The node the node getter returns answers by its own paths, which the grant at store.** does not cover.
			expect(await api.guest.probe.call("store.node.fn")).toBe(DENIED);
			expect(await api.guest.probe.read("store.data")).toBe(7);
		});

		it("a fresh object every read is written as the rules allow, and no row sees an earlier row's write", async () => {
			await load({ mode: "on", policy: "deny", rules: [{ caller: "guest.**", target: "store.**:full", effect: "allow" }] });
			expect(await api.guest.probe.write("store.writable.s", 5)).toBe("done");
			// The getter hands a fresh object every read: the write landed on the object this row's write reached, and a
			// later read is answered from a new one, so nothing of it is seen again.
			expect(await api.guest.probe.read("store.writable.s")).toBe("start");
			expect(api.store.writable).not.toBe(api.store.writable);
		});

		it("the peer module keeps and hands on what its own reads gave it", async () => {
			await load({ mode: "on", policy: "allow", rules: [] });
			expect(await api.peer.stash.keep("store.plain")).toBe("kept");
			expect(await api.guest.probe.keepFromCall("peer.stash.hand")).toBe("kept");
			expect(await api.guest.probe.readKept("s")).toBe("value");
		});
	});
});
