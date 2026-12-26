/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/stand-in-class-instances.test.vitest.mjs
 *	@Date: 2026-12-01T01:56:29-08:00 (1796118989)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T02:04:32-08:00 (1796119472)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance kept on a node of a module's tree reads as the plain class instance it is, with the
 * permission system off and on (#1122).
 * @description
 * The host (through `api`) or another module (`maker`, through `self`) makes an `Account` and a `#private` `Vault` of
 * the `victim` module and keeps them on a node of `maker`'s tree. `maker` then reads each one back through `self`,
 * calls its methods, hands it to the class's own file and writes a public member on it, outside any run. Each answer
 * is the one the same steps give on plain classes: a `#private` method finds its fields, a method returning `this`
 * returns the object `maker` holds, and the class's own file sees an instance of the class with the class's own
 * prototype. For an instance `maker` made, its methods hand back what they hand back for one it has just made.
 *
 * In the async runtime, an instance handed to its class's own file and back is not the same object (#1121); that
 * answer is left out of the comparison.
 *
 * Fixture: `api_tests/api_test_run_class_view`.
 * @module tests/vitests/suites/permissions/stand-in-class-instances
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { heldAccountOn, heldVaultOn } from "../../../../api_tests/api_test_run_class_view/maker/m.mjs";

const ROOT = resolve("api_tests/api_test_run_class_view");
const MAKER = join(ROOT, "maker");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

// Another module may write the class's module only with a write grant.
const GRANT = [
	{ caller: "maker.**", target: "victim.**:write", effect: "allow" },
	{ caller: "maker.**", target: "victim:write", effect: "allow" }
];

const CONFIGS = [
	["permissions off", {}],
	["permissions on (precise), a write grant", { permissions: { rules: GRANT } }],
	["permissions on (precise), no grant", { permissions: {} }],
	["permissions on (fast), a write grant", { permissions: { rules: GRANT, caller: { attribution: "fast" } } }],
	["permissions on (fast), no grant", { permissions: { caller: { attribution: "fast" } } }]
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
		isVault: (x) => x instanceof Vault,
		echo: (x) => x
	};
}

const ACCOUNT_TWIN = (() => {
	const twin = plainTwin();
	return heldAccountOn(new twin.Account(), twin);
})();

const VAULT_TWIN = (() => {
	const twin = plainTwin();
	return heldVaultOn(new twin.Vault(), twin);
})();

/**
 * What is compared: in the async runtime the answer to handing the instance to its class's own file and back is left
 * out (#1121).
 * @param {object} seen - What was read.
 * @param {string} runtime - The runtime.
 * @returns {object} What is compared.
 */
const compared = (seen, runtime) => {
	if (seen === null || typeof seen !== "object") return seen;
	const rest = { ...seen };
	if (runtime === "async") delete rest.backIsSame;
	return rest;
};

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Mount the classes' module and the module keeping the instances, and keep an `Account` and a `Vault` on its tree.
 * @param {object} config - Mode, runtime and further options.
 * @param {"host"|"maker"} by - Who makes the instances.
 * @returns {Promise<{account: string, vault: string}>} The keys they are kept at.
 */
async function keep(config, by) {
	api = await slothlet({ base: join(ROOT, "host"), silent: true, ...config });
	await api.slothlet.api.add("victim", join(ROOT, "victim"), { id: "victim" });
	await api.slothlet.api.add("maker", MAKER, { id: "maker" });
	await api.victim.v;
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

/**
 * Run `call`, reporting a throw as its message.
 * @param {function(): *} call - The call.
 * @returns {Promise<*>} What it returned, or the message it threw.
 */
async function settle(call) {
	try {
		return await call();
	} catch (error) {
		return `threw: ${error?.message ?? error}`;
	}
}

describe.each(matrix)("an instance kept on a node of another module's tree ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(CONFIGS)("%s", (_label, options) => {
		describe.each([
			["made by the host through api", "host"],
			["made by another module", "maker"]
		])("%s", (_by, by) => {
			it("an Account: its methods work, the class's own file sees an instance with the class's prototype", async () => {
				const keys = await keep({ mode, runtime, ...options }, by);
				const seen = await settle(() => api.maker.m.heldAccount(keys.account));
				expect(compared(seen, runtime)).toEqual(compared(ACCOUNT_TWIN, runtime));
				const after = api.maker.box.held[keys.account];
				expect(after.tag).toBe("run");
				expect(after instanceof api.victim.v.Account).toBe(true);
			});

			it("a class with #private fields: its methods find the fields, and me() returns the object held", async () => {
				const keys = await keep({ mode, runtime, ...options }, by);
				const seen = await settle(() => api.maker.m.heldVault(keys.vault));
				expect(compared(seen, runtime)).toEqual(compared(VAULT_TWIN, runtime));
				const after = api.maker.box.held[keys.vault];
				expect(after.n).toBe(5);
				expect(after.reveal()).toBe(7);
				expect(after instanceof api.victim.v.Vault).toBe(true);
			});

			// An instance the host made is the host's value, kept on the node as the host handed it; one this module made is
			// compared with one it has just made.
			it("a class with #private fields: its methods hand back what they do for an instance just made", async () => {
				const keys = await keep({ mode, runtime, ...options }, by);
				const made = await settle(() => api.maker.m.handOut());
				const held = await settle(() => api.maker.m.handOutHeld(keys.vault));
				expect(made.meIsSame).toBe(true);
				if (by === "maker") expect(held).toEqual(made);
				else expect(held.meIsSame).toBe(true);
			});
		});
	});

	it("the plain reference matches the plain-JS answers", () => {
		expect(ACCOUNT_TWIN).toEqual({
			tag: undefined,
			balance: 100,
			instanceInDefiningFile: true,
			protoInDefiningFile: true,
			backIsSame: true,
			write: "done",
			tagAfterWrite: "run",
			described: "run"
		});
		expect(VAULT_TWIN).toEqual({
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
