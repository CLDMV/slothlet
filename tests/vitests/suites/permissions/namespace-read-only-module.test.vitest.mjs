/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/namespace-read-only-module.test.vitest.mjs
 *	@Date: 2026-12-12T15:49:10-08:00 (1797119350)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:49:10-08:00 (1797119350)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `api.slothlet` is read-only for module code. A module file, the root module's or one mounted with
 * `api.add`, that assigns, defines, deletes or sets the prototype of the namespace or anything below it through `self`
 * (with the language's own calls and with `Reflect`) is refused with `SLOTHLET_NAMESPACE_READ_ONLY`, with the permission
 * system off and on, whichever way the code runs: straight in the call, after an `await`, from a timer, from a getter
 * the host reads, from a hook, through a namespace the host hands the module, and through one the module kept. Nothing
 * changes when it is refused. With `permissions: "disabled"` the namespace stays open, as it was.
 *
 * Every case runs eager and lazy, on the async and the live runtime.
 *
 * Fixture: `api_tests/api_test_namespace_read_only` (`_guest` is mounted beside it).
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, apiPart, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { OPERATION_NAMES } from "../../../../api_tests/api_test_namespace_read_only/lib/ops.mjs";

const FIXTURE = TEST_DIRS.API_TEST_NAMESPACE_READ_ONLY;
const REFUSED = "SLOTHLET_NAMESPACE_READ_ONLY";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

// A module that registers a hook needs the host's allow on the hook functions while the permission system is on.
const HOOK_ALLOW = { caller: "**", target: "slothlet.hook.**", effect: "allow" };
const PERMISSIONS = [
	{ label: "permissions off", options: {} },
	{ label: "permissions on", options: { permissions: { mode: "on", rules: [HOOK_ALLOW] } } }
];

/** A change tried in each context: a place in the namespace and the member changed there. */
const PLACES = [
	{ label: "a new member of the root", path: [], key: "planted" },
	{ label: "a member of the root", path: [], key: "pin" },
	{ label: "a member of a folder", path: ["permissions", "rules"], key: "add" },
	{ label: "a member of a function", path: ["pin"], key: "planted" }
];

const MODULES = [
	{ label: "the root module", at: (api) => api.probe, hookPattern: "probe.noop:before", noop: (api) => api.probe.noop() },
	{ label: "a module mounted with api.add", at: (api) => api.guest.probe, hookPattern: "guest.probe.noop:before", noop: (api) => api.guest.probe.noop() }
];

let api = null;

afterEach(async () => {
	if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
	api = null;
});

/**
 * Load the root module and mount the guest module beside it.
 * @param {object} config - Mode and runtime.
 * @param {object} options - More options.
 * @returns {Promise<object>} The api.
 */
async function load(config, options = {}) {
	api = await slothlet({ base: apiPart(FIXTURE), mode: config.mode, runtime: config.runtime, silent: true, hook: true, ...options });
	await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
	return api;
}

/**
 * What the namespace holds, to compare before and after the refusals.
 * @param {object} namespace - `api.slothlet`.
 * @returns {object} Keys and member identities.
 */
function fingerprint(namespace) {
	return {
		keys: Object.keys(namespace).sort(),
		pin: namespace.pin,
		add: namespace.api.add,
		rulesAdd: namespace.permissions.rules.add,
		proto: Object.getPrototypeOf(namespace),
		planted: ["planted" in namespace, "planted" in namespace.permissions, "planted" in namespace.pin]
	};
}

const EVERY_OPERATION_REFUSED = Object.fromEntries(OPERATION_NAMES.map((operation) => [operation, REFUSED]));

/**
 * Run `attempt` for every place and every change and collect the outcomes by place.
 * @param {function(object, string[], string, string): Promise<string>|string} attempt - Makes one change, reports the outcome.
 * @returns {Promise<Record<string, Record<string, string>>>} Outcomes by place and change.
 */
async function everyChange(attempt) {
	const report = {};
	for (const { label, path, key } of PLACES) {
		report[label] = {};
		for (const operation of OPERATION_NAMES) report[label][operation] = await attempt(path, key, operation);
	}
	return report;
}

const EXPECTED = Object.fromEntries(PLACES.map(({ label }) => [label, EVERY_OPERATION_REFUSED]));

describe.each(CONFIGS)("a module and api.slothlet ($mode, $runtime)", (config) => {
	describe.each(PERMISSIONS)("$label", ({ options }) => {
		describe.each(MODULES)("$label", ({ at, hookPattern, noop }) => {
			it("refuses every change made straight in the call", async () => {
				await load(config, options);
				const before = fingerprint(api.slothlet);
				const report = await withSuppressedSlothletErrorOutput(() => everyChange((path, key, operation) => at(api).now(path, key, operation)));
				expect(report).toEqual(EXPECTED);
				expect(fingerprint(api.slothlet)).toEqual(before);
			});

			it("refuses every change in one call and reports the same outcomes", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(async () => ({
					root: await at(api).nowAll([], "planted"),
					existing: await at(api).nowAll([], "pin"),
					folder: await at(api).nowAll(["permissions"], "planted")
				}));
				expect(report).toEqual({ root: EVERY_OPERATION_REFUSED, existing: EVERY_OPERATION_REFUSED, folder: EVERY_OPERATION_REFUSED });
			});

			it("refuses every change made after an await", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() => everyChange((path, key, operation) => at(api).afterAwait(path, key, operation)));
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change made from a timer once the call has returned", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() => everyChange((path, key, operation) => at(api).inTimer(path, key, operation)));
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change made from a getter the host reads", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					everyChange(async (path, key, operation) => (await at(api).armGetter(path, key, operation)).outcome)
				);
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change made from a hook the module registered", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					everyChange(async (path, key, operation) => {
						expect(await at(api).armHook(hookPattern, path, key, operation)).toBe("done");
						await noop(api);
						const outcome = await at(api).hookResult();
						api.slothlet.hook.off("namespace-read-only-hook");
						return outcome;
					})
				);
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change made through the namespace the host hands the module", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					everyChange((path, key, operation) => at(api).changeHeld(api.slothlet, path, key, operation))
				);
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change made through a namespace the module kept, also after a full reload", async () => {
				await load(config, options);
				const kept = await at(api).keep();
				const attempts = () =>
					withSuppressedSlothletErrorOutput(() => everyChange((path, key, operation) => at(api).changeHeld(kept, path, key, operation)));
				expect(await attempts()).toEqual(EXPECTED);
				await api.slothlet.reload();
				expect(await attempts()).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("keeps slothlet's own functions working for the module after the refusals", async () => {
				await load(config, options);
				await withSuppressedSlothletErrorOutput(() => at(api).nowAll([], "pin"));
				expect(await at(api).look()).toMatchObject({ planted: false, pin: "function" });
				expect((await at(api).metadataSelf()).at(-1)).toBe("metadataSelf");
			});
		});
	});
});

describe.each(CONFIGS)("a module and api.slothlet with permissions disabled ($mode, $runtime)", (config) => {
	it.each(MODULES)("leaves the namespace open to $label, as before", async ({ at }) => {
		await load(config, { permissions: { mode: "disabled" } });
		expect(await at(api).now([], "planted", "assign")).toBe("done");
		expect(api.slothlet.planted).toBe("changed");
		expect(await at(api).now([], "planted", "remove")).toBe("done");
		expect("planted" in api.slothlet).toBe(false);
		expect(await at(api).now(["permissions"], "planted", "reflectDefine")).toBe("done");
		expect(await at(api).now(["permissions"], "planted", "reflectRemove")).toBe("done");
	});
});
