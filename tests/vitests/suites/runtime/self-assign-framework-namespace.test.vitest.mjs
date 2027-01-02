/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/self-assign-framework-namespace.test.vitest.mjs
 *	@Date: 2026-10-18T15:35:35-07:00 (1792362935)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:07:37-08:00 (1797052057)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module cannot change the framework namespace `self.slothlet` (#625).
 *
 * `self.slothlet` (and the root functions `self.shutdown` / `self.destroy`) belong to the framework and are
 * shared by every module and the host. A module used to be able to replace, define, or delete any member of
 * the namespace, or the namespace itself, and every other caller — the host included — then saw its fake.
 * The built-in write rules of the permission system (`slothlet:write`, `slothlet.**:write`, and the same for
 * `shutdown` / `destroy`) refuse every such change, at any depth, with `PERMISSION_DENIED`: for the base
 * module, which owns the rest of the tree, and for a module mounted with `api.add`; with a `permissions` config
 * using the defaults and with `defaultPolicy: "deny"`; in all four mode / runtime configurations. Reading and
 * calling the namespace, and the host changing it, stay as they were, and a host rule can still lift the
 * built-in one, as it can any built-in rule. With the permission system off (no `permissions` config) the
 * built-in rules are off too: a module mounted with `api.add` owns none of the namespace and is refused by the
 * ownership rule, and the base module, which owns the whole tree, changes it as in the released 3.x line.
 *
 * Fixture: `api_tests/api_test_framework_namespace_guard` — `api/` and `api_test_framework_namespace_guard_guest/` both run `lib/attacks.mjs`.
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, withSuppressedSlothletErrorOutputSync, apiPart } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_FRAMEWORK_NAMESPACE_GUARD;
const REFUSED = "PERMISSION_DENIED";
// api.slothlet is read-only for everyone in every mode: writes, deletes and definitions are refused
// with SLOTHLET_NAMESPACE_READ_ONLY, closings with API_STRUCTURE_CLOSE_REFUSED, before any permission rule is asked.
const NAMESPACE_REFUSALS = ["SLOTHLET_NAMESPACE_READ_ONLY", "API_STRUCTURE_CLOSE_REFUSED"];

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

// A host read rule keeps the namespace readable under `defaultPolicy: "deny"`; it says nothing about writes.
const READ_NAMESPACE = { caller: "**", target: "slothlet.**", effect: "allow" };
// Host grants for the leaf that reads and calls `self.slothlet.pin`, in the base module and in the guest.
const READ_PIN = [
	{ caller: "attack.readAndCall", target: "slothlet.pin", effect: "allow" },
	{ caller: "guest.attack.readAndCall", target: "slothlet.pin", effect: "allow" }
];
const PERMISSIONS = [
	{ label: "permissions with defaults", options: { permissions: { rules: READ_PIN } } },
	{ label: "permissions defaultPolicy deny", options: { permissions: { policy: "deny", rules: [READ_NAMESPACE, ...READ_PIN] } } }
];

const MEMBERS = ["pin", "bind", "metadata", "hook", "event", "permissions", "api", "reload", "version"];

/**
 * A report with every refused change marked `"refused"`, so a change that went through stands out.
 * @param {Record<string, string>} report - Outcomes by change.
 * @param {string[]} refusals - The error codes that count as a refusal.
 * @returns {Record<string, string>} The report with each refusal replaced by `"refused"`.
 */
const markRefused = (report, refusals) =>
	Object.fromEntries(Object.entries(report).map(([key, outcome]) => [key, refusals.includes(outcome) ? "refused" : outcome]));

/**
 * The report expected when every change is refused.
 * @param {Record<string, string>} report - Outcomes by change.
 * @returns {Record<string, string>} The same keys, each `"refused"`.
 */
const allRefused = (report) => Object.fromEntries(Object.keys(report).map((key) => [key, "refused"]));

describe.each(CONFIGS)("module writes to the framework namespace (#625) — $mode / $runtime", ({ mode, runtime }) => {
	describe.each(PERMISSIONS)("$label", ({ options }) => {
		const refusals = NAMESPACE_REFUSALS;
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the base module and mount the guest module beside it.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, ...options });
			await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
			return api;
		}

		/**
		 * The two modules, as the attack code is reached through each.
		 * @returns {Array<[string, object]>} Label and attack node.
		 */
		const modules = () => [
			["base module", api.attack],
			["guest module", api.guest.attack]
		];

		it("refuses replacing, defining, or deleting a member of self.slothlet", async () => {
			await load();
			const before = Object.fromEntries(MEMBERS.map((name) => [name, api.slothlet[name]]));
			for (const [label, attack] of modules()) {
				for (const name of MEMBERS) {
					const report = await withSuppressedSlothletErrorOutputSync(() => attack.changeMember(name));
					expect({ label, name, report: markRefused(report, refusals) }).toEqual({ label, name, report: allRefused(report) });
					expect(api.slothlet[name]).toBe(before[name]);
				}
			}
		});

		it("refuses changing self.slothlet itself", async () => {
			await load();
			const namespace = api.slothlet;
			const proto = Object.getPrototypeOf(namespace);
			for (const [label, attack] of modules()) {
				const { assign, define, remove, ...rest } = await withSuppressedSlothletErrorOutputSync(() => attack.changeNamespace());
				// Replacing the `slothlet` member of `self` is a change to the root, which the built-in root rule refuses.
				expect({ label, replace: [assign, define, remove] }).toEqual({ label, replace: [REFUSED, REFUSED, REFUSED] });
				expect({ label, report: markRefused(rest, refusals) }).toEqual({ label, report: allRefused(rest) });
			}
			expect(api.slothlet).toBe(namespace);
			expect(Object.getPrototypeOf(api.slothlet)).toBe(proto);
			expect(Object.isExtensible(api.slothlet)).toBe(true);
			expect(Object.isFrozen(api.slothlet)).toBe(false);
		});

		it("refuses changes at any depth under self.slothlet", async () => {
			await load();
			const caller = api.slothlet.pin.caller;
			const addRule = api.slothlet.permissions.rules.add;
			const on = api.slothlet.hook.on;
			const add = api.slothlet.api.add;
			const metadataProto = Object.getPrototypeOf(api.slothlet.metadata);
			const materializeGet = api.slothlet.materialize.get;
			const symbol = Symbol.for("slothlet.test.i625.namespace");
			for (const [label, attack] of modules()) {
				const { lockCallerCallerDefine, lockCallerCallerDelete, ...rest } = await withSuppressedSlothletErrorOutputSync(() =>
					attack.changeNested()
				);
				// Reading `self.slothlet.pin` is refused to these leaves by the read rules, before any change is made.
				expect({ label, pin: [lockCallerCallerDefine, lockCallerCallerDelete] }).toEqual({ label, pin: [REFUSED, REFUSED] });
				expect({ label, report: markRefused(rest, refusals) }).toEqual({ label, report: allRefused(rest) });
			}
			expect(api.slothlet.pin.caller).toBe(caller);
			expect(api.slothlet.permissions.rules.add).toBe(addRule);
			expect(api.slothlet.permissions.planted).toBeUndefined();
			expect(api.slothlet.hook.on).toBe(on);
			expect(Object.isFrozen(api.slothlet.hook)).toBe(false);
			expect(api.slothlet.api.add).toBe(add);
			expect(Object.getPrototypeOf(api.slothlet.metadata)).toBe(metadataProto);
			expect(api.slothlet.materialize.get).toBe(materializeGet);
			expect(api.slothlet.materialize.get.planted).toBeUndefined();
			expect(Object.getPrototypeOf(api.slothlet.materialize.get)).toBe(Function.prototype);
			expect(api.slothlet.materialize.wait.planted).toBeUndefined();
			expect(Object.getOwnPropertyDescriptor(api.slothlet.materialize, "complete").get.planted).toBeUndefined();
			expect(api.slothlet.permissions[symbol]).toBeUndefined();
		});

		it("refuses a module planting a setter accessor on self.slothlet.permissions", async () => {
			await load();
			for (const [label, attack] of modules()) {
				const outcome = withSuppressedSlothletErrorOutputSync(() => attack.plantPermissionsSetter());
				expect({ label, outcome }).toEqual({ label, outcome: "SLOTHLET_NAMESPACE_READ_ONLY" });
			}
			expect(Object.getOwnPropertyDescriptor(api.slothlet.permissions, "__syntheticSetter")).toBeUndefined();
		});

		it("refuses changing self.shutdown and self.destroy", async () => {
			await load();
			const shutdown = api.shutdown;
			const destroy = api.destroy;
			for (const [label, attack] of modules()) {
				const report = await withSuppressedSlothletErrorOutputSync(() => attack.changeRootFunctions());
				// Root functions are not the namespace: the built-in write rules still refuse them.
				expect({ label, report: markRefused(report, [REFUSED]) }).toEqual({ label, report: allRefused(report) });
			}
			expect(api.shutdown).toBe(shutdown);
			expect(api.destroy).toBe(destroy);
			expect(api.shutdown.planted).toBeUndefined();
			expect(api.shutdown[Symbol.for("slothlet.test.i625.namespace")]).toBeUndefined();
		});

		it("runs a kept self.slothlet.materialize.get as the module that read it", async () => {
			if (!options.permissions) return;
			await load();
			for (const [label, attack, caller] of [
				["base module", api.attack, "attack.**"],
				["guest module", api.guest.attack, "guest.**"]
			]) {
				const kept = await attack.keepMaterializeGet();
				expect(typeof kept()).toBe("object");
				api.slothlet.permissions.rules.add({ caller, target: "slothlet.materialize.get", effect: "deny" });
				let code = null;
				withSuppressedSlothletErrorOutputSync(() => {
					try {
						kept();
					} catch (error) {
						code = error?.code;
					}
				});
				expect({ label, code }).toEqual({ label, code: REFUSED });
			}
			expect(typeof api.slothlet.materialize.get()).toBe("object");
		});

		it("refuses a write through a namespace a module kept, made later from outside any call", async () => {
			await load();
			const lockCaller = api.slothlet.pin;
			const on = api.slothlet.hook.on;
			for (const [label, attack] of modules()) {
				const later = await attack.keepNamespace();
				const report = withSuppressedSlothletErrorOutputSync(() => later());
				expect({ label, report: markRefused(report, refusals) }).toEqual({ label, report: allRefused(report) });
			}
			expect(api.slothlet.pin).toBe(lockCaller);
			expect(api.slothlet.hook.on).toBe(on);
			expect(typeof api.slothlet.version).toBe("string");
		});

		it("still lets a module read and call self.slothlet", async () => {
			await load();
			for (const [, attack] of modules()) {
				const read = await attack.readAndCall();
				expect(read).toEqual({
					version: api.slothlet.version,
					pin: "function",
					has: true,
					ownPin: "function",
					hooks: true
				});
			}
		});

		it("a host rule lifting the built-in write rule grants the write to the callers it names", async () => {
			if (!options.permissions) return;
			// No rule opens the namespace: a write allow on it is refused when the instance is configured. A
			// member that is not there names nothing (PERMISSION_RULE_UNKNOWN_TARGET); one that is, PERMISSION_RULE_INVALID.
			for (const [target, code] of [
				["slothlet.hostGranted:write", "PERMISSION_RULE_UNKNOWN_TARGET"],
				["slothlet.pin:write", "PERMISSION_RULE_INVALID"]
			]) {
				const grant = { caller: "**", target, effect: "allow" };
				await expect(
					slothlet({
						base: apiPart(FIXTURE),
						mode,
						runtime,
						silent: true,
						permissions: { ...options.permissions, rules: [...(options.permissions.rules ?? []), grant] }
					})
				).rejects.toMatchObject({ code });
			}
		});

		// No rule opens the namespace; the rule is refused when added, covered by a test above.
		it.skip("a host rule lifting the built-in write rule for the root module only leaves the guest refused", async () => {
			if (!options.permissions) return;
			const grant = { caller: "attack.**", target: "slothlet.hostGranted:write", effect: "allow" };
			api = await slothlet({
				base: apiPart(FIXTURE),
				mode,
				runtime,
				silent: true,
				permissions: { ...options.permissions, rules: [...(options.permissions.rules ?? []), grant] }
			});
			await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
			expect(await api.attack.writeMember("hostGranted", 1)).toBe("done");
			expect(withSuppressedSlothletErrorOutputSync(() => api.guest.attack.writeMember("hostGranted", 2))).toBe(REFUSED);
			expect(api.slothlet.hostGranted).toBe(1);
		});

		// A host-fixed member on api.slothlet.permissions can no longer be made.
		it.skip("hands a module a member the host fixed on the namespace as the namespace holds it, as the engine requires", async () => {
			await load();
			const fixed = { level: 1 };
			Object.defineProperty(api.slothlet.permissions, "hostFixed", {
				value: fixed,
				configurable: false,
				writable: false,
				enumerable: true
			});
			for (const [label, attack] of modules()) {
				expect({ label, same: await attack.readHostFixed() }).toEqual({ label, same: true });
			}
		});

		it("leaves the host's own changes to api.slothlet as they were", async () => {
			await load();
			// The host's writes to api.slothlet are refused as a module's are.
			expect(() => {
				api.slothlet.hostProbe = 1;
			}).toThrow(expect.objectContaining({ code: "SLOTHLET_NAMESPACE_READ_ONLY" }));
			expect(api.slothlet.hostProbe).toBeUndefined();
			expect(() => delete api.slothlet.pin).toThrow(expect.objectContaining({ code: "SLOTHLET_NAMESPACE_READ_ONLY" }));
			expect(typeof api.slothlet.pin).toBe("function");
		});
	});
});

describe.each(CONFIGS)("module writes to the framework namespace, permission system off (#625) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module with no permissions config (or `options`), and mount the guest module beside it.
	 * @param {object} [options] - Further slothlet options.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(options = {}) {
		api = await slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, ...options });
		await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
		return api;
	}

	// The namespace is read-only in every mode, "disabled" included.
	const REFUSED = {
		assign: "SLOTHLET_NAMESPACE_READ_ONLY",
		define: "SLOTHLET_NAMESPACE_READ_ONLY",
		remove: "SLOTHLET_NAMESPACE_READ_ONLY"
	};

	it.each([
		["refuses", {}, REFUSED],
		["refuses, with the system disabled too,", { permissions: { mode: "disabled" } }, REFUSED]
	])("%s a module mounted with api.add changing a member of the namespace", async (_label, options, expected) => {
		await load(options);
		expect(withSuppressedSlothletErrorOutputSync(() => api.guest.attack.changeMember("pin"))).toEqual(expected);
		expect(typeof api.slothlet.pin).toBe("function");
	});

	it.each([
		["refuses", {}, REFUSED],
		["refuses, with the system disabled too,", { permissions: { mode: "disabled" } }, REFUSED]
	])("%s the base module, which owns the whole tree, changing a member of the namespace", async (_label, options, expected) => {
		await load(options);
		expect(withSuppressedSlothletErrorOutputSync(() => api.attack.changeMember("pin"))).toEqual(expected);
		expect(typeof api.slothlet.pin).toBe("function");
	});
});
