/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/namespace-read-only-host.test.vitest.mjs
 *	@Date: 2026-12-12T15:48:30-08:00 (1797119310)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:48:30-08:00 (1797119310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `api.slothlet` is read-only for the host. Assigning, defining, deleting and setting the prototype of
 * the namespace or anything below it, with the language's own calls and with `Reflect`, is refused with
 * `SLOTHLET_NAMESPACE_READ_ONLY` with the permission system off and on, also with a rule that allows every write.
 * Nothing changes when it is refused, and slothlet's own functions (hooks, metadata, context, add, remove, reload,
 * restart) work as before. Only `permissions: "disabled"` leaves the namespace open.
 *
 * Every case runs eager and lazy, on the async and the live runtime. The changes are tried at the root of the
 * namespace, at a folder in it, at a function in it, at a member of a function and at a data member, on members that
 * are there and on ones that are not, through a reference the host kept (also across a full reload), and while a
 * module is mounting and while the whole api reloads.
 *
 * Fixture: `api_tests/api_test_namespace_read_only` (`_guest` mounted beside it, `_late` loads slowly).
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, apiPart, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { OPERATION_NAMES, change, changeAll } from "../../../../api_tests/api_test_namespace_read_only/lib/ops.mjs";

const FIXTURE = TEST_DIRS.API_TEST_NAMESPACE_READ_ONLY;
const REFUSED = "SLOTHLET_NAMESPACE_READ_ONLY";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const PERMISSIONS = [
	{ label: "permissions off", options: {} },
	{ label: "permissions on", options: { permissions: { mode: "on" } } },
	{ label: "permissions on with a rule allowing every write", options: { permissions: { mode: "on", rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } }
];

/** Where the changes are tried: a place in the namespace and the members changed there. */
const TARGETS = [
	{ label: "the root of the namespace", path: [], keys: ["pin", "planted"] },
	{ label: "a folder in it", path: ["permissions"], keys: ["rules", "planted"] },
	{ label: "a folder below that", path: ["permissions", "rules"], keys: ["add", "planted"] },
	{ label: "a function in it", path: ["pin"], keys: ["planted"] },
	{ label: "a member of a function", path: ["pin"], keys: ["as"] },
	{ label: "a function of a folder", path: ["api"], keys: ["add", "planted"] },
	{ label: "a member of a function of a folder", path: ["api", "add"], keys: ["planted"] },
	{ label: "a data member", path: ["env"], keys: ["planted"] }
];

const EVERY_OPERATION_REFUSED = Object.fromEntries(OPERATION_NAMES.map((operation) => [operation, REFUSED]));

let api = null;

afterEach(async () => {
	if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
	api = null;
});

/**
 * Load the root module with hooks on.
 * @param {object} config - Mode and runtime.
 * @param {object} options - More options.
 * @returns {Promise<object>} The api.
 */
async function load(config, options = {}) {
	api = await slothlet({ base: apiPart(FIXTURE), mode: config.mode, runtime: config.runtime, silent: true, hook: true, ...options });
	return api;
}

/**
 * What the namespace holds, to compare before and after a refusal.
 * @param {object} namespace - `api.slothlet`.
 * @returns {object} Keys, member identities, prototype and extensibility.
 */
function fingerprint(namespace) {
	return {
		keys: Object.keys(namespace).sort(),
		permissionsKeys: Object.keys(namespace.permissions).sort(),
		pin: namespace.pin,
		pinKeys: Object.keys(namespace.pin).sort(),
		add: namespace.api.add,
		rulesAdd: namespace.permissions.rules.add,
		proto: Object.getPrototypeOf(namespace),
		extensible: Object.isExtensible(namespace),
		planted: ["planted" in namespace, "planted" in namespace.permissions, "planted" in namespace.pin, "planted" in namespace.api.add]
	};
}

/**
 * Use slothlet's own functions: hooks, metadata, context, add, remove, reload and restart.
 * @param {object} instance - The api.
 * @returns {Promise<void>}
 */
async function usesOwnFunctions(instance) {
	let hooked = 0;
	instance.slothlet.hook.on("probe.noop:before", () => {
		hooked++;
	}, { id: "own-functions" });
	expect(await instance.probe.noop()).toBe("noop");
	expect(hooked).toBe(1);
	instance.slothlet.hook.off("own-functions");
	await instance.slothlet.metadata.set("probe", { tag: "kept" });
	expect(await instance.slothlet.metadata.get("probe")).toMatchObject({ tag: "kept" });
	expect((await instance.probe.metadataSelf()).at(-1)).toBe("metadataSelf");
	expect(await instance.slothlet.context.run({ who: "run" }, async () => "ran")).toBe("ran");
	await instance.slothlet.api.add("mounted", apiPart(FIXTURE, "guest"), { id: "mounted" });
	expect(await instance.mounted.probe.look()).toMatchObject({ planted: false, pin: "function" });
	await instance.slothlet.api.reload("mounted");
	await instance.slothlet.api.remove("mounted");
	expect(instance.mounted).toBeUndefined();
	await instance.slothlet.api.reload();
	expect(await instance.probe.look()).toMatchObject({ planted: false, pin: "function" });
}

describe.each(CONFIGS)("the host and api.slothlet ($mode, $runtime)", (config) => {
	describe.each(PERMISSIONS)("$label", ({ options }) => {
		it.each(TARGETS)("refuses every change at $label, and nothing changes", async ({ path, keys }) => {
			await load(config, options);
			const before = fingerprint(api.slothlet);
			const reports = {};
			for (const key of keys) {
				reports[key] = await withSuppressedSlothletErrorOutput(() => changeAll(api.slothlet, path, key));
			}
			expect(reports).toEqual(Object.fromEntries(keys.map((key) => [key, EVERY_OPERATION_REFUSED])));
			expect(fingerprint(api.slothlet)).toEqual(before);
		});

		it("refuses replacing, defining and deleting api.slothlet on the api root, and nothing changes", async () => {
			await load(config, options);
			const namespace = api.slothlet;
			const report = await withSuppressedSlothletErrorOutput(() => ({
				assign: change(api, [], "slothlet", "assign"),
				define: change(api, [], "slothlet", "define"),
				remove: change(api, [], "slothlet", "remove"),
				reflectAssign: change(api, [], "slothlet", "reflectAssign"),
				reflectDefine: change(api, [], "slothlet", "reflectDefine"),
				reflectRemove: change(api, [], "slothlet", "reflectRemove")
			}));
			expect(report).toEqual({
				assign: REFUSED,
				define: REFUSED,
				remove: REFUSED,
				reflectAssign: REFUSED,
				reflectDefine: REFUSED,
				reflectRemove: REFUSED
			});
			expect(api.slothlet).toBe(namespace);
		});

		it("keeps working after the refusals: hooks, metadata, context, add, remove, reload, restart", async () => {
			await load(config, options);
			await withSuppressedSlothletErrorOutput(() => changeAll(api.slothlet, [], "planted"));
			await withSuppressedSlothletErrorOutput(() => changeAll(api.slothlet, ["permissions", "rules"], "add"));
			await usesOwnFunctions(api);
			await api.slothlet.restart();
			expect(await api.probe.look()).toMatchObject({ planted: false, pin: "function" });
			await usesOwnFunctions(api);
		});

		it("refuses a change through a reference the host kept, before and after a full reload", async () => {
			await load(config, options);
			const kept = {
				namespace: api.slothlet,
				folder: api.slothlet.permissions,
				fn: api.slothlet.pin,
				member: api.slothlet.api.add
			};
			const attempts = () =>
				withSuppressedSlothletErrorOutput(() => ({
					namespace: changeAll(kept.namespace, [], "planted"),
					existing: changeAll(kept.namespace, [], "pin"),
					folder: changeAll(kept.folder, [], "planted"),
					fn: changeAll(kept.fn, [], "planted"),
					member: changeAll(kept.member, [], "planted")
				}));
			const expected = Object.fromEntries(["namespace", "existing", "folder", "fn", "member"].map((name) => [name, EVERY_OPERATION_REFUSED]));
			expect(await attempts()).toEqual(expected);
			await api.slothlet.reload();
			expect(await attempts()).toEqual(expected);
			expect("planted" in api.slothlet).toBe(false);
			expect(typeof api.slothlet.pin).toBe("function");
		});

		it("refuses a change while a module is mounting, and the mount completes", async () => {
			await load(config, options);
			const mounting = api.slothlet.api.add("late", apiPart(FIXTURE, "late"), { id: "late" });
			const during = await withSuppressedSlothletErrorOutput(() => ({
				planted: changeAll(api.slothlet, [], "planted"),
				existing: changeAll(api.slothlet, ["permissions"], "rules")
			}));
			await mounting;
			expect(during).toEqual({ planted: EVERY_OPERATION_REFUSED, existing: EVERY_OPERATION_REFUSED });
			// In lazy mode the file loads on its first use: the changes are tried while that load is in flight too.
			const loading = api.late.slow.loaded();
			const whileLoading = await withSuppressedSlothletErrorOutput(() => changeAll(api.slothlet, [], "planted"));
			expect(await loading).toBe(true);
			expect(whileLoading).toEqual(EVERY_OPERATION_REFUSED);
			// The file's own changes at load time are refused too.
			expect(api.late.slow.loadOutcomes).toEqual(EVERY_OPERATION_REFUSED);
			expect(api.late.slow.loadOutcomesExisting).toEqual(EVERY_OPERATION_REFUSED);
			expect("planted" in api.slothlet).toBe(false);
		});

		it("refuses a change while the whole api reloads, and the reload completes", async () => {
			await load(config, options);
			const namespace = api.slothlet;
			const reloading = api.slothlet.reload();
			const during = await withSuppressedSlothletErrorOutput(() => ({
				planted: changeAll(namespace, [], "planted"),
				existing: changeAll(namespace, [], "pin")
			}));
			await reloading;
			expect(during).toEqual({ planted: EVERY_OPERATION_REFUSED, existing: EVERY_OPERATION_REFUSED });
			expect("planted" in api.slothlet).toBe(false);
			await usesOwnFunctions(api);
		});
	});
});

describe.each(CONFIGS)("the host and api.slothlet with permissions disabled ($mode, $runtime)", (config) => {
	it("leaves a member the host adds to the namespace open, as before", async () => {
		await load(config, { permissions: { mode: "disabled" } });
		expect(change(api.slothlet, [], "planted", "assign")).toBe("done");
		expect(api.slothlet.planted).toBe("changed");
		expect(change(api.slothlet, [], "planted", "remove")).toBe("done");
		expect("planted" in api.slothlet).toBe(false);
		expect(change(api.slothlet, ["permissions"], "planted", "reflectDefine")).toBe("done");
		expect(change(api.slothlet, ["permissions"], "planted", "reflectRemove")).toBe("done");
		await usesOwnFunctions(api);
	});
});
