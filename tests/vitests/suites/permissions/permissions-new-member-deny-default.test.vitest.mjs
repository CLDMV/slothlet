/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-new-member-deny-default.test.vitest.mjs
 *	@Date: 2026-12-19T10:46:22-08:00 (1797705982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:15:53-08:00 (1797718553)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Under a deny default with no rules, a module creates new members only where its module owns the place
 * they land (#1552).
 *
 * With `permissions: { mode: "on", policy: "deny" }` and no rules, writing an existing member of another module's node
 * is refused with `PERMISSION_DENIED`. Creating a member that is not there yet on another module's node, or at the api
 * root from a module mounted at the root itself, is refused the same way; a module mounted below the root is refused by
 * ownership first (`LOOSE_SET_NOT_OWNED`). Nothing changes. A module still creates freely in its own subtree, and the
 * root module, which owns the api root, creates root members. The owner grant reaches no further: it covers creating
 * only under the writer's own paths. An allow rule for the writer at the path lets the create through.
 *
 * Modules mounted at one point share it. Two modules whose files merge into one node each create on that node, and a
 * module mounted at several points creates on each of them, while a module mounted elsewhere is still refused there.
 *
 * Fixture: `api_tests/api_test_1552_new_member` — the root module is `api/` (`act.mjs` → `self.act.*`), and the host
 * mounts `other/` at `data` (`box.mjs` → `self.data.box`, holding `a`; `writer.mjs` → `self.data.writer.*`). For the
 * shared mounts, `merged/a/` and `merged/b/` each ship a `store.mjs` (`makeA`, `makeB`; `merged/a/writer.mjs` creates on
 * `m.store` from outside it), and `twice/maker.mjs` creates on the node at a dotted path of `self`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput, withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";

// Resolved directly, as the suites that keep a fixture of their own do (see reload-leaf-file-registry).
const FIXTURE = path.resolve(__dirname, "../../../../api_tests/api_test_1552_new_member");
const BASE = path.join(FIXTURE, "api");
const OTHER = path.join(FIXTURE, "other");
const MERGED_A = path.join(FIXTURE, "merged", "a");
const MERGED_B = path.join(FIXTURE, "merged", "b");
const TWICE = path.join(FIXTURE, "twice");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** Every route the fixture writes by. */
const ROUTES = ["assign", "define", "reflectSet", "reflectDefine", "assignAll"];

/** The values a new member is created with: a primitive and an object. */
const VALUES = [
	["primitive", 1],
	["object", { v: 1 }]
];

/** Every default denied and no rules, without and with the owner grant. */
const POLICIES = [
	{ label: "no rules", permissions: { policy: "deny", rules: [] } },
	{ label: "no rules, owner grant", permissions: { policy: "deny", owner: true, rules: [] } }
];

describe.each(CONFIGS)("new members under a deny default — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the root module and mount the second module at `data`.
	 * @param {object} permissions - The permissions config.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
		await api.slothlet.api.add("data", OTHER, { id: "other" });
		return api;
	}

	/**
	 * Create a member by every route and value from one leaf on one target, and report each outcome with whether the
	 * member is there afterwards, as the host reads it.
	 * @param {object} leaf - The writing leaf's node (`api.act` or `api.data.writer`).
	 * @param {string} target - The target name the leaf takes.
	 * @param {function(): object} holder - The host's read of the target.
	 * @param {string} prefix - A prefix keeping each key apart.
	 * @returns {Array<{route: string, kind: string, outcome: *, present: boolean}>} One entry per route and value.
	 */
	function createAll(leaf, target, holder, prefix) {
		const out = [];
		for (const route of ROUTES) {
			for (const [kind, value] of VALUES) {
				const key = `${prefix}_${route}_${kind}`;
				const outcome = withSuppressedSlothletErrorOutputSync(() => leaf.create(target, route, key, value));
				out.push({ route, kind, outcome, present: Object.hasOwn(holder(), key) });
			}
		}
		return out;
	}

	/**
	 * What every route and value answers when each gives `outcome`.
	 * @param {*} outcome - The outcome expected of each.
	 * @param {boolean} present - Whether each member is there afterwards.
	 * @returns {Array<{route: string, kind: string, outcome: *, present: boolean}>} One entry per route and value.
	 */
	function every(outcome, present) {
		return ROUTES.flatMap((route) => VALUES.map(([kind]) => ({ route, kind, outcome, present })));
	}

	describe.each(POLICIES)("$label", ({ permissions }) => {
		it("refuses writing an existing member of the second module's node", async () => {
			await load(permissions);
			expect(withSuppressedSlothletErrorOutputSync(() => api.act.create("box", "reflectSet", "a", 2))).toBe("PERMISSION_DENIED");
			expect(api.data.box.a).toBe(1);
		});

		it("refuses the root module creating a member on the second module's node by every route, and the node stays as it was", async () => {
			await load(permissions);
			expect(createAll(api.act, "box", () => api.data.box, "n")).toEqual(every("PERMISSION_DENIED", false));
			expect(api.data.box.a).toBe(1);
		});

		it("refuses the second module creating a member at the top of self by every route, and the api stays as it was", async () => {
			await load(permissions);
			// Its module owns nothing at the root, so the ownership rule refuses it before the permission rules are asked.
			expect(createAll(api.data.writer, "root", () => api, "w")).toEqual(every("LOOSE_SET_NOT_OWNED", false));
		});

		it("refuses the second module creating a member on the root module's node by every route", async () => {
			await load(permissions);
			expect(createAll(api.data.writer, "base", () => api.act, "b")).toEqual(every("LOOSE_SET_NOT_OWNED", false));
		});

		it("lets the root module create members at the top of self, which it owns, by every route", async () => {
			await load(permissions);
			expect(createAll(api.act, "root", () => api, "r")).toEqual(every("done", true));
		});

		it("lets the root module create members on its own node by every route", async () => {
			await load(permissions);
			expect(createAll(api.act, "own", () => api.act, "o")).toEqual(every("done", true));
		});

		it("lets the second module create members on its own nodes by every route", async () => {
			await load(permissions);
			expect(createAll(api.data.writer, "own", () => api.data.writer, "s")).toEqual(every("done", true));
			expect(createAll(api.data.writer, "box", () => api.data.box, "t")).toEqual(every("done", true));
		});

		it("answers the same inside a run the host opens on the leaf", async () => {
			await load(permissions);
			for (const route of ROUTES) {
				const run = (leaf, target, key) =>
					withSuppressedSlothletErrorOutput(() => api.slothlet.context.run({}, leaf.create, target, route, key));
				expect({
					route,
					box: await run(api.act, "box", `rb_${route}`),
					writerRoot: await run(api.data.writer, "root", `rw_${route}`),
					root: await run(api.act, "root", `rr_${route}`),
					own: await run(api.data.writer, "own", `ro_${route}`)
				}).toEqual({ route, box: "PERMISSION_DENIED", writerRoot: "LOOSE_SET_NOT_OWNED", root: "done", own: "done" });
				expect(Object.hasOwn(api.data.box, `rb_${route}`)).toBe(false);
				expect(Object.hasOwn(api, `rw_${route}`)).toBe(false);
			}
		});
	});

	describe.each(POLICIES)("modules sharing a mount point, $label", ({ permissions }) => {
		/**
		 * Load the root module, then mount `merged/a` as `A2` and `merged/b` as `B2` at `m`, so their `store.mjs` files
		 * merge into one node, `m.store`, and mount `twice/` as `C` at `n`.
		 * @returns {Promise<object>} The composed api.
		 */
		async function loadMerged() {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("m", MERGED_A, { id: "A2" });
			await api.slothlet.api.add("m", MERGED_B, { id: "B2" });
			await api.slothlet.api.add("n", TWICE, { id: "C" });
			return api;
		}

		/**
		 * Load the root module, then mount `twice/` as `B` at `p`, `merged/a` as `A` at `p` after it, and `B` again at `r`.
		 * @returns {Promise<object>} The composed api.
		 */
		async function loadTwice() {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("p", TWICE, { id: "B" });
			await api.slothlet.api.add("p", MERGED_A, { id: "A" });
			await api.slothlet.api.add("r", TWICE, { id: "B" });
			return api;
		}

		/**
		 * Create a member by every route and value through one call, and report each outcome with whether the member is
		 * there afterwards, as the host reads it.
		 * @param {function(string, string, *): *} make - Creates `key` by a route with a value.
		 * @param {function(): object} holder - The host's read of the node.
		 * @param {string} prefix - A prefix keeping each key apart.
		 * @returns {Array<{route: string, kind: string, outcome: *, present: boolean}>} One entry per route and value.
		 */
		function makeAll(make, holder, prefix) {
			const out = [];
			for (const route of ROUTES) {
				for (const [kind, value] of VALUES) {
					const key = `${prefix}_${route}_${kind}`;
					const outcome = withSuppressedSlothletErrorOutputSync(() => make(route, key, value));
					out.push({ route, kind, outcome, present: Object.hasOwn(holder(), key) });
				}
			}
			return out;
		}

		it("lets each module whose file merged into a node create members on that node by every route, from that file or another", async () => {
			await loadMerged();
			expect(
				makeAll(
					(route, key, value) => api.m.store.makeA(route, key, value),
					() => api.m.store,
					"a"
				)
			).toEqual(every("done", true));
			expect(
				makeAll(
					(route, key, value) => api.m.store.makeB(route, key, value),
					() => api.m.store,
					"b"
				)
			).toEqual(every("done", true));
			expect(
				makeAll(
					(route, key, value) => api.m.writer.onStore(route, key, value),
					() => api.m.store,
					"w"
				)
			).toEqual(every("done", true));
		});

		it("refuses a module mounted elsewhere creating a member on the merged node, and the node stays as it was", async () => {
			await loadMerged();
			expect(
				makeAll(
					(route, key, value) => api.n.maker.create("m.store", route, key, value),
					() => api.m.store,
					"c"
				)
			).toEqual(every("LOOSE_SET_NOT_OWNED", false));
		});

		it("lets a module mounted at two points create members on each mount point by every route", async () => {
			await loadTwice();
			expect(
				makeAll(
					(route, key, value) => api.p.maker.create("p", route, key, value),
					() => api.p,
					"p"
				)
			).toEqual(every("done", true));
			expect(
				makeAll(
					(route, key, value) => api.r.maker.create("r", route, key, value),
					() => api.r,
					"r"
				)
			).toEqual(every("done", true));
		});

		it("refuses a module mounted at two points creating a member on a node of the module it shares only one point with", async () => {
			await loadTwice();
			expect(
				makeAll(
					(route, key, value) => api.r.maker.create("p.store", route, key, value),
					() => api.p.store,
					"s"
				)
			).toEqual(every("PERMISSION_DENIED", false));
		});

		it("refuses a module mounted at the api root creating a root member, which the root module owns, by every route", async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("", TWICE, { id: "X" });
			expect(
				makeAll(
					(route, key, value) => api.maker.create("", route, key, value),
					() => api,
					"x"
				)
			).toEqual(every("PERMISSION_DENIED", false));
		});
	});

	it("lets an allow rule for the writer at the path create the member", async () => {
		await load({
			policy: "deny",
			rules: [{ caller: "act.**", target: "data.box.made", effect: "allow" }]
		});
		expect(withSuppressedSlothletErrorOutputSync(() => api.act.create("box", "assign", "made", 5))).toBe("done");
		expect(api.data.box.made).toBe(5);
		// The rule names only that path: a neighbour is still refused.
		expect(withSuppressedSlothletErrorOutputSync(() => api.act.create("box", "assign", "other", 5))).toBe("PERMISSION_DENIED");
		expect(Object.hasOwn(api.data.box, "other")).toBe(false);
	});

	it("creates by every route on every target under policy allow", async () => {
		await load({ policy: "allow", rules: [] });
		expect(createAll(api.act, "box", () => api.data.box, "n")).toEqual(every("done", true));
		expect(createAll(api.act, "root", () => api, "r")).toEqual(every("done", true));
	});
});
