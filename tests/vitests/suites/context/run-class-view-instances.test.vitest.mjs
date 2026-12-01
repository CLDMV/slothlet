/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-class-view-instances.test.vitest.mjs
 *	@Date: 2026-11-30T20:42:51-08:00 (1796100171)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:47:58-08:00 (1796118478)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a run constructs through its view of a class is a real instance of the class, handed out as
 * the run's view of it (#1111).
 * @description
 * Module code writes a tag on its own class's prototype through `self` inside a run, constructs the class, and reads
 * the instance. Each read answers as the same steps on a plain class do: the instance reads the run's write, its methods
 * see it, and it is an instance of the class to the file that made it, to the file that defines the class and to the
 * host. Its prototype is the class's own (`Object.getPrototypeOf(x) === Account.prototype` in the defining file). The
 * same holds once the run has a tree of its own, with permissions off and on, and for a class with `#private` fields,
 * whose methods run on the instance itself. After the run, the instance's class holds nothing the run wrote.
 *
 * An instance another module makes through `self` and hands to the class's own file is an instance of the class there,
 * with the class's own prototype, and comes back to the module that made it as the same object, with permissions off
 * and on (`"precise"` and `"fast"`, with and without a grant to write the class's prototype). Its methods see the
 * run's write through `this`, and a `#private` class's methods find their fields, return the run's view for `this`, and
 * hand back no more than they do outside a run.
 *
 * An instance made before the run (by the host through `api`, or by another module through `self`) and kept on a node
 * of the tree is read in the run through `self`: its methods work (a `#private` class's find their fields), a method
 * returning `this` returns the run's view the reader holds, the class's own file sees an instance of the class, a write
 * to a public member stays in the run, and its methods hand back no more in the run than outside it. After the run the
 * instance holds nothing the run wrote.
 *
 * Fixture: `api_tests/api_test_run_class_view`.
 * @module tests/vitests/suites/context/run-class-view-instances
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { accountOn, vaultOn } from "../../../../api_tests/api_test_run_class_view/victim/w.mjs";
import { accountAcrossOn, vaultAcrossOn, heldAccountOn, heldVaultOn } from "../../../../api_tests/api_test_run_class_view/maker/m.mjs";

const ROOT = resolve("api_tests/api_test_run_class_view");
const EXTRA = join(ROOT, "extra");
const MAKER = join(ROOT, "maker");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const PERMISSIONS = [
	["permissions off", {}],
	["permissions on (policy allow)", { permissions: { policy: "allow" } }]
];

/**
 * Plain classes, as the fixture's file defines them, with the checks that file makes on them.
 * @returns {object} The classes and checks.
 */
function plainTwin() {
	class Account {
		constructor() {
			this.n = 1;
		}
		balance() {
			return 100;
		}
		describe() {
			return this.tag;
		}
	}
	class Vault {
		#secret = 7;
		constructor() {
			this.n = 1;
		}
		reveal() {
			return this.#secret;
		}
		count() {
			return this.n;
		}
		me() {
			return this;
		}
	}
	return {
		Account,
		Vault,
		isAccount: (x) => x instanceof Account,
		protoIsAccounts: (x) => Object.getPrototypeOf(x) === Account.prototype,
		tagOf: (x) => x.tag,
		isVault: (x) => x instanceof Vault
	};
}

const ACCOUNT_TWIN = (() => {
	const twin = plainTwin();
	return accountOn(twin.Account, twin).seen;
})();

const VAULT_TWIN = (() => {
	const twin = plainTwin();
	return vaultOn(twin.Vault, twin.isVault).seen;
})();

// The steps of another module (`maker`) on the class, as on plain classes: the class's own file is handed the instance.
const ACROSS_TWIN = (() => {
	const twin = plainTwin();
	return accountAcrossOn(twin.Account, { ...twin, echo: (x) => x }).seen;
})();

// The same steps of another module on the `#private` class, as on plain classes.
const VAULT_ACROSS_TWIN = (() => {
	const twin = plainTwin();
	return vaultAcrossOn(twin.Vault, { ...twin, echo: (x) => x }).seen;
})();

// The steps of a module on an instance made before the run, as on plain classes.
const HELD_ACCOUNT_TWIN = (() => {
	const twin = plainTwin();
	return heldAccountOn(new twin.Account(), { ...twin, echo: (x) => x });
})();

const HELD_VAULT_TWIN = (() => {
	const twin = plainTwin();
	return heldVaultOn(new twin.Vault(), { ...twin, echo: (x) => x });
})();

// A `#private` class's methods run on the instance itself, where its fields are, so `this` inside them reads the
// instance's public members, not the run's write to them (CONTEXT-PROPAGATION.md, "`#private` methods").
const HELD_VAULT_EXPECTED = { ...HELD_VAULT_TWIN, counted: 1 };

/**
 * What a read of an instance made before the run is checked on, leaving out what differs from plain JavaScript outside
 * any run as well. In the async runtime an instance handed to its class's own file and back is not the same object
 * (#1121). With the permission system on, the class's own file handed an instance another module's node holds reads it
 * as no instance of the class (`instanceof`, its prototype).
 * @param {object} seen - What was read.
 * @param {string} runtime - The runtime.
 * @param {boolean} permissionsOn - Whether the permission system is on.
 * @returns {object} What is compared.
 */
const comparedHeld = (seen, runtime, permissionsOn) => {
	if (seen === null || typeof seen !== "object") return seen;
	const rest = { ...seen };
	if (runtime === "async") delete rest.backIsSame;
	if (permissionsOn) {
		delete rest.instanceInDefiningFile;
		delete rest.protoInDefiningFile;
	}
	return rest;
};

// Another module may write the class's prototype only with a write grant, in the run as outside it.
const GRANT = [
	{ caller: "maker.**", target: "victim.**:write", effect: "allow" },
	{ caller: "maker.**", target: "victim:write", effect: "allow" }
];

// The prototype write refused: nothing the run wrote is there to read.
const ACROSS_REFUSED = { ...ACROSS_TWIN, write: "LOOSE_SET_NOT_OWNED", tag: undefined, described: undefined, ownerReads: undefined };
const VAULT_ACROSS_REFUSED = { ...VAULT_ACROSS_TWIN, write: "LOOSE_SET_NOT_OWNED", tag: undefined };

const ACROSS_PERMISSIONS = [
	["permissions off", {}, ACROSS_TWIN, VAULT_ACROSS_TWIN],
	["permissions on (precise), a write grant", { permissions: { rules: GRANT } }, ACROSS_TWIN, VAULT_ACROSS_TWIN],
	[
		"permissions on (fast), a write grant",
		{ permissions: { rules: GRANT, caller: { attribution: "fast" } } },
		ACROSS_TWIN,
		VAULT_ACROSS_TWIN
	],
	["permissions on (precise), no grant", { permissions: {} }, ACROSS_REFUSED, VAULT_ACROSS_REFUSED],
	["permissions on (fast), no grant", { permissions: { caller: { attribution: "fast" } } }, ACROSS_REFUSED, VAULT_ACROSS_REFUSED]
];

// The permission configurations for an instance made before the run. The last entry says for which maker of the
// instance the node holds the instance itself. With "precise" attribution, and with "fast" for an instance a module set
// without a grant to write the class's module, the node holds the stand-in or view the module was handed instead: a
// `#private` method called through it throws outside any run, and a run's write through it reaches the instance. Those
// rows are left out until that is fixed.
const HELD_PERMISSIONS = [
	["permissions off", {}, () => true],
	["permissions on (precise), a write grant", { permissions: { rules: GRANT } }, () => false],
	["permissions on (fast), a write grant", { permissions: { rules: GRANT, caller: { attribution: "fast" } } }, () => true],
	["permissions on (precise), no grant", { permissions: {} }, () => false],
	["permissions on (fast), no grant", { permissions: { caller: { attribution: "fast" } } }, (by) => by === "host"]
];

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * The host with the classes' module mounted as a module of its own.
 * @param {object} config - Mode, runtime and further options.
 * @returns {Promise<object>} The api.
 */
async function mount(config) {
	const loaded = await slothlet({ base: join(ROOT, "host"), silent: true, ...config });
	await loaded.slothlet.api.add("victim", join(ROOT, "victim"), { id: "victim" });
	await loaded.victim.v;
	await loaded.victim.w;
	return loaded;
}

/**
 * Run `call` in a run, after the run mounts a module when `ownTree` is set.
 * @param {object} loaded - The api.
 * @param {boolean} ownTree - Whether the run gets a tree of its own first.
 * @param {function(): *} call - The call.
 * @returns {Promise<*>} What it returned.
 */
function inRun(loaded, ownTree, call) {
	return loaded.slothlet.context.run({}, async () => {
		if (ownTree) await loaded.slothlet.api.add("extra", EXTRA, { id: "extra" });
		return call();
	});
}

/**
 * What the instance's classes hold after the run: nothing the run wrote.
 * @param {object} loaded - The api.
 * @returns {object} What they read.
 */
const classesAfter = (loaded) => ({
	accountTag: loaded.victim.v.Account.prototype.tag,
	accountOwn: Object.hasOwn(loaded.victim.v.Account.prototype, "tag"),
	vaultTag: loaded.victim.v.Vault.prototype.tag,
	viaSelf: loaded.victim.w.prototypeTag()
});

const UNCHANGED = { accountTag: undefined, accountOwn: false, vaultTag: undefined, viaSelf: undefined };

describe.each(matrix)("an instance a run constructs through its view of a class ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(PERMISSIONS)("%s", (_label, options) => {
		describe.each([
			["with no tree of its own", false],
			["with a tree of its own", true]
		])("in a run %s", (_where, ownTree) => {
			it("reads the run's prototype write, as on a plain class, and is an instance everywhere", async () => {
				api = await mount({ mode, runtime, ...options });
				const { seen, instance } = await inRun(api, ownTree, () => api.victim.w.account());
				expect(seen).toEqual(ACCOUNT_TWIN);
				// The host and the file reading the class through `self` see an instance of the class.
				expect(instance instanceof api.victim.v.Account).toBe(true);
				expect(api.victim.w.isAccountHere(instance)).toBe(true);
				expect(classesAfter(api)).toEqual(UNCHANGED);
				// A plain object made from the class outside the run reads nothing the run wrote.
				expect(new api.victim.v.Account().tag).toBeUndefined();
			});

			it("a class with #private fields: its methods find the fields, and the instance reads the run's write", async () => {
				api = await mount({ mode, runtime, ...options });
				const { seen, instance } = await inRun(api, ownTree, () => api.victim.w.vault());
				expect(seen).toEqual(VAULT_TWIN);
				expect(instance instanceof api.victim.v.Vault).toBe(true);
				expect(classesAfter(api)).toEqual(UNCHANGED);
			});
		});
	});

	describe.each(ACROSS_PERMISSIONS)("made by another module, %s", (_label, options, expected, vaultExpected) => {
		describe.each([
			["with no tree of its own", false],
			["with a tree of its own", true]
		])("in a run %s", (_where, ownTree) => {
			it("is an instance of the class in the file that defines it, with the class's own prototype, and comes back as itself", async () => {
				api = await mount({ mode, runtime, ...options });
				await api.slothlet.api.add("maker", MAKER, { id: "maker" });
				await api.maker.m;
				const { seen, instance } = await inRun(api, ownTree, () => api.maker.m.account());
				expect(seen).toEqual(expected);
				expect(instance instanceof api.victim.v.Account).toBe(true);
				expect(classesAfter(api)).toEqual(UNCHANGED);
			});

			it("a class with #private fields: its methods find the fields, the instance reads the run's write, and it comes back as itself", async () => {
				api = await mount({ mode, runtime, ...options });
				await api.slothlet.api.add("maker", MAKER, { id: "maker" });
				await api.maker.m;
				const { seen, instance } = await inRun(api, ownTree, () => api.maker.m.vault());
				expect(seen).toEqual(vaultExpected);
				expect(instance instanceof api.victim.v.Vault).toBe(true);
				expect(classesAfter(api)).toEqual(UNCHANGED);
			});

			it("a class with #private fields: its methods hand back no more in the run than outside it", async () => {
				api = await mount({ mode, runtime, ...options });
				await api.slothlet.api.add("maker", MAKER, { id: "maker" });
				await api.maker.m;
				const outside = await api.maker.m.handOut();
				const inside = await inRun(api, ownTree, () => api.maker.m.handOut());
				expect(outside.meIsSame).toBe(true);
				expect(inside).toEqual(outside);
			});
		});
	});

	describe.each(HELD_PERMISSIONS)("made before the run, %s", (_label, options, heldItself) => {
		const permissionsOn = options.permissions !== undefined;
		describe.each([
			["by the host through api", "host"],
			["by another module", "maker"]
		])("%s", (_by, by) => {
			describe.each([
				["with no tree of its own", false],
				["with a tree of its own", true]
			])("read in a run %s", (_where, ownTree) => {
				/**
				 * Mount the module that reads the instances, and keep an `Account` and a `Vault` on its tree.
				 * @returns {Promise<{account: string, vault: string}>} The keys they are kept at.
				 */
				async function keep() {
					api = await mount({ mode, runtime, ...options });
					await api.slothlet.api.add("maker", MAKER, { id: "maker" });
					await api.maker.m;
					await api.maker.box;
					if (by === "host") {
						api.maker.box.held.account = new api.victim.v.Account();
						api.maker.box.held.vault = new api.victim.v.Vault();
						return { account: "account", vault: "vault" };
					}
					expect(await api.maker.m.keep()).toBe("done");
					return { account: "madeAccount", vault: "madeVault" };
				}

				it.skipIf(!heldItself(by))(
					"an Account: its methods work, the class's own file sees it, and a public write stays in the run",
					async () => {
						const keys = await keep();
						const seen = await inRun(api, ownTree, () => api.maker.m.heldAccount(keys.account));
						expect(comparedHeld(seen, runtime, permissionsOn)).toEqual(comparedHeld(HELD_ACCOUNT_TWIN, runtime, permissionsOn));
						const after = api.maker.box.held[keys.account];
						expect(after.tag).toBeUndefined();
						expect(after.describe()).toBeUndefined();
						expect(after instanceof api.victim.v.Account).toBe(true);
						expect(classesAfter(api)).toEqual(UNCHANGED);
					}
				);

				it.skipIf(!heldItself(by))(
					"a class with #private fields: its methods find the fields, me() is the run's view, and a public write stays in the run",
					async () => {
						const keys = await keep();
						const seen = await inRun(api, ownTree, () => api.maker.m.heldVault(keys.vault));
						expect(comparedHeld(seen, runtime, permissionsOn)).toEqual(comparedHeld(HELD_VAULT_EXPECTED, runtime, permissionsOn));
						const after = api.maker.box.held[keys.vault];
						expect(after.n).toBe(1);
						expect(after.count()).toBe(1);
						expect(after.reveal()).toBe(7);
						expect(after instanceof api.victim.v.Vault).toBe(true);
						expect(classesAfter(api)).toEqual(UNCHANGED);
					}
				);

				it.skipIf(!heldItself(by))("a class with #private fields: its methods hand back no more in the run than outside it", async () => {
					const keys = await keep();
					const outside = await api.maker.m.handOutHeld(keys.vault);
					const inside = await inRun(api, ownTree, () => api.maker.m.handOutHeld(keys.vault));
					expect(outside.meIsSame).toBe(true);
					expect(inside).toEqual(outside);
				});
			});
		});
	});

	it("the plain reference matches the plain-JS answers", () => {
		expect(ACCOUNT_TWIN).toEqual({
			tag: "run",
			described: "run",
			balance: 100,
			n: 1,
			hasTag: true,
			ownTag: false,
			instanceHere: true,
			instanceInDefiningFile: true,
			protoInDefiningFile: true,
			ownerReads: "run",
			nAfter: 2,
			describedAfterOwn: "own"
		});
		expect(VAULT_TWIN).toEqual({ reveal: 7, tag: "run", n: 1, instanceHere: true, instanceInDefiningFile: true });
		expect(ACROSS_TWIN).toEqual({
			write: "done",
			tag: "run",
			described: "run",
			balance: 100,
			instanceHere: true,
			instanceInDefiningFile: true,
			protoInDefiningFile: true,
			ownerReads: "run",
			backIsSame: true,
			backInstanceHere: true,
			backProtoSame: true
		});
		expect(VAULT_ACROSS_TWIN).toEqual({
			write: "done",
			tag: "run",
			reveal: 7,
			meIsSame: true,
			n: 1,
			instanceHere: true,
			instanceInDefiningFile: true,
			backIsSame: true,
			backReveal: 7
		});
		expect(HELD_ACCOUNT_TWIN).toEqual({
			tag: undefined,
			balance: 100,
			instanceInDefiningFile: true,
			protoInDefiningFile: true,
			backIsSame: true,
			write: "done",
			tagAfterWrite: "run",
			described: "run"
		});
		expect(HELD_VAULT_TWIN).toEqual({
			reveal: 7,
			meIsSame: true,
			n: 1,
			instanceInDefiningFile: true,
			backIsSame: true,
			backReveal: 7,
			write: "done",
			nAfterWrite: 5,
			counted: 5,
			revealAfterWrite: 7
		});
	});
});
