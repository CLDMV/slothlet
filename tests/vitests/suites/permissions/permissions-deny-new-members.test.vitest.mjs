/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-deny-new-members.test.vitest.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T02:47:28-08:00 (1797418048)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Under a deny default, adding or defining a new member on another module's node, or a new root member,
 * needs an allow rule for the caller at that path (#1552).
 *
 * Two modules are mounted at the root: `D` (`data/box.mjs` → `data.box`, a plain object `{ a: 1 }`) and `A`
 * (`act/probe.mjs` → `act.probe`). With `permissions: { mode: "on", policy: "deny" }` and no rules, a leaf of `A`
 * working on `self.data.box` finds writing a member that is there refused (`PERMISSION_DENIED`), while `Reflect.set`
 * of a new key, `Reflect.defineProperty` of a new key, and `Reflect.set(self, …)` of a new root member went through —
 * the new-member exemption the default policy granted without the owner grant. The exemption holds only where the
 * node the member is created on is the writer's module's own: on another module's node, and at the root, the default
 * policy refuses the write like it refuses writing a member that is there, and an allow rule for the caller at the
 * path grants it.
 *
 * Fixture: `api_tests/api_test_deny_new_members` — `mod-data/`, `mod-act/`, `mod-run/`, each mounted at `""`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

// The fixture dir, resolved like TEST_DIRS resolves its entries (tests/vitests/setup/vitest-helper.mjs); the base
// module is the write-reach fixture's, as the sibling write tests use.
const SUITES_DIR = path.dirname(new URL(import.meta.url).pathname);
const FIXTURE = path.resolve(SUITES_DIR, "../../../../api_tests/api_test_deny_new_members");
const BASE = path.resolve(SUITES_DIR, "../../../../api_tests/api_test_self_write_reach/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** Every op `A`'s probe makes on `D`'s `box` object or on `self`. */
const OPS = ["setExisting", "remove", "setProto", "preventExtensions", "setNew", "defineNew", "setRoot"];

describe.each(CONFIGS)(
	"deny default — new members on another module's node and new root members — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the base module and mount the data module and the acting module at the root.
		 * @param {object|undefined} permissions - The permissions config; undefined for none.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load(permissions) {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions === undefined ? {} : { permissions }) });
			await api.slothlet.api.add("", path.join(FIXTURE, "mod-data"), { id: "D" });
			await api.slothlet.api.add("", path.join(FIXTURE, "mod-act"), { id: "A" });
			return api;
		}

		/**
		 * Run every op on a fresh instance and collect the outcomes.
		 * @param {object|undefined} permissions - The permissions config.
		 * @param {string[]} [names=OPS] - The ops.
		 * @returns {Promise<Record<string, string>>} Outcome by op.
		 */
		async function outcomes(permissions, names = OPS) {
			const report = {};
			for (const name of names) {
				await load(permissions);
				report[name] = await withSuppressedSlothletErrorOutput(() => api.act.probe(name));
			}
			return report;
		}

		const every = (names, outcome) => Object.fromEntries(names.map((name) => [name, outcome]));

		it("refuses every op on the other module's box object and the new root member, and leaves the node unchanged", async () => {
			expect(await outcomes({ mode: "on", policy: "deny" })).toEqual(every(OPS, "PERMISSION_DENIED"));
			await load({ mode: "on", policy: "deny" });
			expect(await api.act.probe("setNew")).toBe("PERMISSION_DENIED");
			const box = await api.data.box;
			expect({ ...box }).toEqual({ a: 1 });
			expect(box.z).toBeUndefined();
			expect(box.d).toBeUndefined();
			expect(await api.newroot).toBeUndefined();
			expect(Reflect.isExtensible(box)).toBe(true);
			expect(Reflect.getPrototypeOf(box)).toBe(Object.prototype);
		});

		it("lets the acting module create a member on its own node", async () => {
			await load({ mode: "on", policy: "deny" });
			expect(await api.act.probe("setOwn")).toBe("done");
			expect(await api.act.extra).toBe(1);
		});

		it("an allow rule for the caller at the path grants the new member and the new root member", async () => {
			const permissions = {
				mode: "on",
				policy: "deny",
				rules: [
					{ caller: "act.**", target: "data.box.**", effect: "allow" },
					{ caller: "act.**", target: "newroot", effect: "allow" }
				]
			};
			await load(permissions);
			expect(await api.act.probe("setNew")).toBe("done");
			expect(await api.act.probe("defineNew")).toBe("done");
			expect(await api.act.probe("setRoot")).toBe("done");
			const box = await api.data.box;
			expect(box.z).toBe(1);
			expect(box.d).toBe(1);
			expect(await api.newroot).toBe(1);
		});

		it("an allow rule grants writing an existing key the same way", async () => {
			const permissions = { mode: "on", policy: "deny", rules: [{ caller: "act.**", target: "data.box.**", effect: "allow" }] };
			await load(permissions);
			expect(await api.act.probe("setExisting")).toBe("done");
			expect((await api.data.box).a).toBe(2);
		});

		it("with the owner grant the module still creates members wherever it may write (#888)", async () => {
			const permissions = { mode: "on", policy: "deny", owner: true };
			await load(permissions);
			expect(await api.act.probe("setNew")).toBe("done");
			expect(await api.act.probe("defineNew")).toBe("done");
			expect(await api.act.probe("setRoot")).toBe("done");
			expect(await api.act.probe("setOwn")).toBe("done");
			const box = await api.data.box;
			expect(box.z).toBe(1);
			expect(box.d).toBe(1);
			expect(await api.newroot).toBe(1);
			expect(await api.act.extra).toBe(1);
			expect(await api.act.probe("setExisting")).toBe("PERMISSION_DENIED");
		});
	}
);

describe.each(CONFIGS)(
	"deny default — a rule condition firing inside a mount write check must not inherit the mount exemption — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the base module, the data module, and the acting module at the root, with the rules the
		 * acting module needs: the add surface, managing its own rules, its own subtree, and a read of the
		 * data module's node — exact, so no rule of it covers a member beneath that node.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "run.**", target: "slothlet.api.**", effect: "allow" },
						{ caller: "run.**", target: "slothlet.permissions.rules.add", effect: "allow" },
						{ caller: "run.**", target: "run.**", effect: "allow" },
						{ caller: "run.**", target: "data", effect: "allow" }
					]
				}
			});
			await api.slothlet.api.add("", path.join(FIXTURE, "mod-data"), { id: "D" });
			await api.slothlet.api.add("", path.join(FIXTURE, "mod-run"), { id: "R" });
			return api;
		}

		it("a condition the module registered fires inside an add's mount write check and must not create a member on the other module's node", async () => {
			await load();
			// The add is legitimate either way: it lands on the acting module's own node.
			const added = await withSuppressedSlothletErrorOutput(() => api.run.runner.exploit());
			expect(added).toBe("added");
			// The write the condition made from inside the mount write check used to go through on the
			// inherited exemption; the default policy with no owner grant refuses it (#1552).
			expect(await api.data.hijack).toBeUndefined();
		});

		it("the same condition firing outside any mount write check is refused", async () => {
			await load();
			expect(await api.run.runner.arm()).toBe("armed");
			await withSuppressedSlothletErrorOutput(() => api.run.runner.plainWrite());
			expect(await api.data.hijack).toBeUndefined();
			// The triggering write itself is fine: the module's own subtree, an allow rule covers it.
			expect(await api.run.runner.marker).toBe(1);
		});
	}
);
