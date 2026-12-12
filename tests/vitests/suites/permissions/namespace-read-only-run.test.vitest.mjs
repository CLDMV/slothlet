/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/namespace-read-only-run.test.vitest.mjs
 *	@Date: 2026-12-12T15:49:35-08:00 (1797119375)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:49:35-08:00 (1797119375)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `api.slothlet` is read-only in a run too. Module code called inside `run()` / `scope()`, the host's view
 * of a run (`run.self()`, `scope({ self: true })`), a view the host kept after its run ended, and the view of a run that
 * has a tree of its own (it mounted a module) refuse assigning, defining, deleting and setting the prototype of the
 * namespace or anything below it with `SLOTHLET_NAMESPACE_READ_ONLY`, under full and under partial isolation, with the
 * permission system off and on. Nothing changes in the run or in the instance when it is refused.
 *
 * Every case runs eager and lazy, on the async and the live runtime.
 *
 * Fixture: `api_tests/api_test_namespace_read_only` (`_guest` is mounted beside it and again inside a run).
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, apiPart, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { OPERATION_NAMES, changeAll } from "../../../../api_tests/api_test_namespace_read_only/lib/ops.mjs";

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
	{ label: "permissions on", options: { permissions: { mode: "on" } } }
];

const ISOLATIONS = ["full", "partial"];

/** Where the changes are tried in the view: a place in the namespace and the members changed there. */
const PLACES = [
	{ label: "a new member of the root", path: [], key: "planted" },
	{ label: "a member of the root", path: [], key: "pin" },
	{ label: "a folder", path: ["permissions"], key: "planted" },
	{ label: "a member of a function of a folder", path: ["api", "add"], key: "planted" }
];

const EVERY_OPERATION_REFUSED = Object.fromEntries(OPERATION_NAMES.map((operation) => [operation, REFUSED]));
const EXPECTED = Object.fromEntries(PLACES.map(({ label }) => [label, EVERY_OPERATION_REFUSED]));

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
	api = await slothlet({ base: apiPart(FIXTURE), mode: config.mode, runtime: config.runtime, silent: true, ...options });
	await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
	return api;
}

/**
 * Try every change at every place of a namespace a view holds.
 * @param {object} namespace - The view's `slothlet`.
 * @returns {Record<string, Record<string, string>>} Outcomes by place and change.
 */
function everyPlace(namespace) {
	return Object.fromEntries(PLACES.map(({ label, path, key }) => [label, changeAll(namespace, path, key)]));
}

/**
 * Open a run in the isolation given and hand the callback the run's view.
 * @param {string} isolation - `"full"` or `"partial"`.
 * @param {function(object): *} fn - Called with the view.
 * @returns {Promise<*>} What `fn` returned.
 */
function withView(isolation, fn) {
	return api.slothlet.context.scope({ context: {}, isolation, self: true, fn });
}

describe.each(CONFIGS)("a run and api.slothlet ($mode, $runtime)", (config) => {
	describe.each(PERMISSIONS)("$label", ({ options }) => {
		describe.each(ISOLATIONS)("%s isolation", (isolation) => {
			it("refuses every change made through the host's view of the run", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() => withView(isolation, (view) => everyPlace(view.slothlet)));
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
				expect(typeof api.slothlet.pin).toBe("function");
			});

			it("refuses every change module code makes inside the run", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					api.slothlet.context.scope({
						context: {},
						isolation,
						fn: async () => ({
							root: await api.probe.nowAll([], "planted"),
							existing: await api.guest.probe.nowAll([], "pin"),
							afterAwait: await api.probe.afterAwait(["permissions"], "planted", "assign")
						})
					})
				);
				expect(report).toEqual({ root: EVERY_OPERATION_REFUSED, existing: EVERY_OPERATION_REFUSED, afterAwait: REFUSED });
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change made through the host's api inside the run", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					api.slothlet.context.scope({ context: {}, isolation, fn: () => everyPlace(api.slothlet) })
				);
				expect(report).toEqual(EXPECTED);
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change once the run has a tree of its own", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					withView(isolation, async (view) => {
						await api.slothlet.api.add("inrun", apiPart(FIXTURE, "guest"), { id: "inrun" });
						return {
							view: everyPlace(view.slothlet),
							module: await api.inrun.probe.nowAll([], "planted"),
							instance: everyPlace(api.slothlet)
						};
					})
				);
				expect(report).toEqual({ view: EXPECTED, module: EVERY_OPERATION_REFUSED, instance: EXPECTED });
				expect("planted" in api.slothlet).toBe(false);
				expect(api.inrun).toBeUndefined();
			});

			it("refuses every change through a view the host kept after the run ended", async () => {
				await load(config, options);
				const kept = await withView(isolation, (view) => ({ namespace: view.slothlet, folder: view.slothlet.permissions }));
				const report = await withSuppressedSlothletErrorOutput(() => ({
					namespace: everyPlace(kept.namespace),
					folder: changeAll(kept.folder, [], "planted")
				}));
				expect(report).toEqual({ namespace: EXPECTED, folder: EVERY_OPERATION_REFUSED });
				expect("planted" in api.slothlet).toBe(false);
			});

			it("refuses every change through a view kept inside the run and used after the run mounted a module", async () => {
				await load(config, options);
				const report = await withSuppressedSlothletErrorOutput(() =>
					withView(isolation, async (view) => {
						const held = view.slothlet;
						const before = everyPlace(held);
						await api.slothlet.api.add("inrun", apiPart(FIXTURE, "guest"), { id: "inrun" });
						return { before, after: everyPlace(held) };
					})
				);
				expect(report).toEqual({ before: EXPECTED, after: EXPECTED });
			});

			it("keeps slothlet's own functions working in the run after the refusals", async () => {
				await load(config, options);
				const result = await withView(isolation, async (view) => {
					everyPlace(view.slothlet);
					await api.slothlet.api.add("inrun", apiPart(FIXTURE, "guest"), { id: "inrun" });
					const look = await api.inrun.probe.look();
					await api.slothlet.api.remove("inrun");
					return { look, runs: await api.slothlet.context.run({}, async () => "ran") };
				});
				expect(result.look).toMatchObject({ planted: false, pin: "function" });
				expect(result.runs).toBe("ran");
			});
		});
	});
});
