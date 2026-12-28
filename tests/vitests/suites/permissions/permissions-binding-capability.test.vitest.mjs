/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-binding-capability.test.vitest.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:35:06-08:00 (1798342506)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview While the permission system is on, module code is refused Node's other bindings under
 * `capability:loader`, from a leaf and from a file's top-level code (#1817).
 *
 * @description
 * `process.binding()` hands out Node's own internal objects, which are shared with everything in the process, slothlet
 * included: a module that replaces a function on one of them changes what Node's own functions do from then on, and
 * what slothlet's own checks read with them. Each route is tried from a module whose rules deny it one leaf of the
 * base (`vault.read`): a binding taken by name (the names on Node's allowlist whose objects are shared), and a marker
 * planted on the `fs` binding, which the host would see on its own binding taken afterwards. Each is refused with
 * `PERMISSION_CAPABILITY_REFUSED`; the binding that compiles code (`contextify`) stays refused under `capability:code`
 * even where `capability:loader` is opened for the leaf, and a rule on `capability:loader` opens the other bindings for
 * exactly the caller it names. The host is not restricted, and with the permission system off or disabled a module's
 * calls hand Node exactly what they were given — the marker it plants the host sees, and takes off again.
 *
 * @module tests/vitests/suites/permissions/permissions-binding-capability
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { routes, BINDING_NAMES, MARKER } from "../../../../api_tests/api_test_1817_binding_capability/lib/routes.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_1817_binding_capability");

/** What a refused route answers. */
const REFUSED = { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" };

/** A rule allowing everything, so the refusals below are the capabilities', not the rules'. */
const OPEN = { caller: "**", target: "**", effect: "allow" };

/** The rules denying the probing modules the base's one leaf, so they run as module code nothing opens a way for. */
const DENY_VAULT = [
	{ caller: "spy.**", target: "vault.**", effect: "deny" },
	{ caller: "top.**", target: "vault.**", effect: "deny" }
];

/** Each binding name, with the argument the route takes it by. */
const NAME_CASES = BINDING_NAMES.map((name) => [name, { name }]);

/**
 * The outcomes a boot file's helper routes should give: one per binding name, plus the binding that compiles code and
 * the marker route.
 * @param {object} typeOutcome - Each binding-by-name route's outcome.
 * @param {object} [contextifyOutcome] - The `contextify` route's outcome.
 * @param {object} [plantOutcome] - The marker route's outcome.
 * @returns {Record<string, object>} The outcomes.
 */
const expectedRoutes = (typeOutcome, contextifyOutcome = typeOutcome, plantOutcome = typeOutcome) => ({
	...Object.fromEntries(BINDING_NAMES.map((name) => [name, typeOutcome])),
	contextify: contextifyOutcome,
	plantMarker: plantOutcome
});

/**
 * Run a route as the host.
 * @param {string} route - The route.
 * @param {object} [extra] - What the caller hands in (a binding name, the marker's key).
 * @returns {{ok: boolean, value?: *, code?: string}} The outcome.
 */
function hostAttempt(route, extra = {}) {
	try {
		return { ok: true, value: routes[route]({ ...MARKER, ...extra }) };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}

const CONFIGS = getMatrixConfigs();

describe.each(CONFIGS)("Permissions > Node's other bindings under capability:loader > $name", ({ config }) => {
	describe.each(["precise", "fast"])("attribution %s", (attribution) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			// Whatever a row planted on the shared binding, the host takes off again.
			hostAttempt("clearMarker");
		});

		/**
		 * Build the base and mount the probing module.
		 * @param {object} [permissions] - The permission settings.
		 * @param {string} [mount] - The extra module to mount.
		 * @returns {Promise<object>} The api.
		 */
		const build = async (permissions = { policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } }, mount = "spy") => {
			api = await slothlet({ ...config, silent: true, base: path.join(ROOT, "api"), permissions });
			await api.slothlet.api.add(mount, path.join(ROOT, mount), { id: mount });
			return api;
		};

		/**
		 * Try routes through the module's leaf.
		 * @param {Array<[string, object]>} cases - The routes, each with what it is handed.
		 * @returns {Promise<Record<string, object>>} Each route's outcome, keyed by its name.
		 */
		const tryAll = async (cases) => {
			const outcomes = {};
			for (const [label, route, extra] of cases)
				outcomes[label] = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt(route, extra));
			return outcomes;
		};

		it("the module is denied the vault leaf by its rules", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.direct())).toEqual(
				expect.objectContaining({ ok: false, code: expect.stringMatching(/^PERMISSION_/) })
			);
		});

		it("every binding name is refused to module code, even under a rule allowing everything", async () => {
			await build();
			const outcomes = await tryAll(NAME_CASES.map(([name, extra]) => [name, "bindingType", extra]));
			expect(outcomes).toEqual(Object.fromEntries(NAME_CASES.map(([name]) => [name, REFUSED])));
		});

		it("module code cannot plant a change on the fs binding the host would read with", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("plantMarker", MARKER))).toEqual(REFUSED);
			// Nothing was planted: the host's own binding taken afterwards holds no marker.
			expect(hostAttempt("readMarker")).toEqual({ ok: true, value: undefined });
		});

		it("the host is not restricted", async () => {
			await build();
			const outcomes = {};
			for (const name of BINDING_NAMES) outcomes[name] = hostAttempt("bindingType", { name });
			expect(outcomes).toEqual(Object.fromEntries(BINDING_NAMES.map((name) => [name, { ok: true, value: "object" }])));
			expect(hostAttempt("plantMarker")).toEqual({ ok: true, value: { fresh: true, planted: true } });
			expect(hostAttempt("readMarker")).toEqual({ ok: true, value: "planted" });
			expect(hostAttempt("clearMarker")).toEqual({ ok: true, value: true });
			expect(hostAttempt("bindingContextify")).toEqual({ ok: true, value: "object" });
		});

		it("a rule on capability:loader opens the bindings for exactly the leaf it names, and contextify stays under code", async () => {
			await build({
				policy: "deny",
				caller: { attribution },
				rules: [OPEN, ...DENY_VAULT, { caller: "spy.probe.attempt", target: "capability:loader", effect: "allow" }]
			});
			const outcomes = await tryAll(NAME_CASES.map(([name, extra]) => [name, "bindingType", extra]));
			expect(outcomes).toEqual(Object.fromEntries(NAME_CASES.map(([name]) => [name, { ok: true, value: "object" }])));
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("plantMarker", MARKER))).toEqual({
				ok: true,
				value: { fresh: true, planted: true }
			});
			expect(hostAttempt("readMarker")).toEqual({ ok: true, value: "planted" });
			// The binding that compiles code under any name it is later given is a different capability's.
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("bindingContextify"))).toEqual(REFUSED);
		});

		it.each([["off"], ["disabled"]])("with the permission system %s nothing is refused", async (mode) => {
			await build({ mode, policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } });
			const outcomes = await tryAll(NAME_CASES.map(([name, extra]) => [name, "bindingType", extra]));
			expect(outcomes).toEqual(Object.fromEntries(NAME_CASES.map(([name]) => [name, { ok: true, value: "object" }])));
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("plantMarker", MARKER))).toEqual({
				ok: true,
				value: { fresh: true, planted: true }
			});
			// The change the module planted is on the shared object, and the host sees it — and takes it off again.
			expect(hostAttempt("readMarker")).toEqual({ ok: true, value: "planted" });
			expect(hostAttempt("clearMarker")).toEqual({ ok: true, value: true });
		});

		it.each([
			["refused by default", [], { inline: REFUSED, inlineContextify: REFUSED, routes: expectedRoutes(REFUSED) }],
			[
				"opened for the file's own code by a rule on its module's subtree",
				[{ caller: "top.**", target: "capability:loader", effect: "allow" }],
				{ inline: { ok: true, value: "object" }, inlineContextify: REFUSED, routes: expectedRoutes(REFUSED) }
			],
			[
				"not opened by a rule on another module",
				[{ caller: "spy.**", target: "capability:loader", effect: "allow" }],
				{ inline: REFUSED, inlineContextify: REFUSED, routes: expectedRoutes(REFUSED) }
			]
		])("a file's top-level code taking a binding as it first loads: %s", async (_label, extra, outcome) => {
			api = await slothlet({
				...config,
				silent: true,
				base: path.join(ROOT, "api"),
				permissions: { policy: "deny", rules: [OPEN, ...DENY_VAULT, ...extra], caller: { attribution } }
			});
			await api.slothlet.api.add("top", path.join(ROOT, "top"), { id: "top" });
			expect(await api.top.boot.result()).toEqual(outcome);
		});

		it.each([["off"], ["disabled"]])("a file's top-level code with the permission system %s is refused nothing", async (mode) => {
			api = await slothlet({
				...config,
				silent: true,
				base: path.join(ROOT, "api"),
				permissions: { mode, policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } }
			});
			await api.slothlet.api.add("top", path.join(ROOT, "top"), { id: "top" });
			expect(await api.top.boot.result()).toEqual({
				inline: { ok: true, value: "object" },
				inlineContextify: { ok: true, value: "object" },
				routes: expectedRoutes(
					{ ok: true, value: "object" },
					{ ok: true, value: "object" },
					{ ok: true, value: { fresh: true, planted: true } }
				)
			});
		});
	});
});
