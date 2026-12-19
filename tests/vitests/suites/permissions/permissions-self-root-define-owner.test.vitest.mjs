/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-self-root-define-owner.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:58:09-08:00 (1797713889)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member module code defines at the top of `self` is owned, with no ownership warning (#1632).
 *
 * A member module code defines at the api root with a value descriptor is held by a node built for it, as one it
 * assigns is. That node carried no module, so the `impl:changed` its value lands with reached the ownership
 * subscriber with `moduleID: null` — a registration it refuses with `OWNERSHIP_MODULE_ID_INVALID`, reported as a
 * `WARNING_LIFECYCLE_HANDLER_ERROR`. The member itself was owned all the same (the definition records its creator,
 * as a top-level assignment does), so the warning was the defect: it fired for the module's define, for the host's
 * own define and assign at the api root, and inside a full-isolation run, where the node is built before the run's
 * own record takes the write.
 *
 * Expected: no warning, and the member owned by the defining module like a `self.xb = …` write; a member the host
 * writes at the root is owned by the root module, as the members it loads are.
 *
 * Fixture: `api_tests/api_test_1632_root_define` — the base module is `api_test_1632_root_define/api`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";

// Resolved directly, as the suites that keep a fixture of their own do (see reload-leaf-file-registry).
const BASE = path.resolve(__dirname, "../../../../api_tests/api_test_1632_root_define/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The owner grant on, every default denied, no rules. */
const DENY_OWNER = { policy: "deny", owner: true, rules: [] };

describe.each(CONFIGS)("members a module defines at the top of self — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module with the permissions config given.
	 * @param {object} [permissions] - The permissions config; omitted with the system off.
	 * @param {object} [extra={}] - Further instance options (diagnostics, and the like).
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions, extra = {}) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}), ...extra });
		return api;
	}

	/**
	 * The codes of the warnings the instance recorded.
	 * @returns {string[]} The warning codes, in the order they were recorded.
	 */
	function warningCodes() {
		return api.slothlet.warnings.get().map((warning) => warning.code);
	}

	it("defines a function and an object at the top of self with no ownership warning", async () => {
		await load({ policy: "allow", rules: [] }, { diagnostics: true });
		expect(api.act.defineFn()).toBe("done");
		expect(api.act.defineObj()).toBe("done");
		expect(warningCodes().filter((code) => code === "WARNING_LIFECYCLE_HANDLER_ERROR")).toEqual([]);
	});

	it("records the member it defines as its own, like an assignment does", async () => {
		await load({ policy: "allow", rules: [] }, { diagnostics: true });
		expect(api.act.defineFn()).toBe("done");
		expect([...(api.slothlet.diag.owner.get("xb") ?? [])]).toContain("base_slothlet");
	});

	it("lets its creator read what it defined under the owner grant", async () => {
		await load(DENY_OWNER, { diagnostics: true });
		expect(api.act.defineFn()).toBe("done");
		expect(api.act.defineObj()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.act.read("xb"))).toBe(1);
		expect(withSuppressedSlothletErrorOutputSync(() => api.act.read("xo"))).toBe(3);
	});

	it("defines with no ownership warning under the default policy alone", async () => {
		await load({ policy: "deny", rules: [] }, { diagnostics: true });
		expect(api.act.defineFn()).toBe("done");
		expect(warningCodes().filter((code) => code === "WARNING_LIFECYCLE_HANDLER_ERROR")).toEqual([]);
	});

	it("defines inside a full-isolation run with no ownership warning", async () => {
		await load({ policy: "allow", rules: [] }, { diagnostics: true });
		expect(await api.slothlet.context.run({}, api.act.runDefine)).toBe("done");
		expect(warningCodes().filter((code) => code === "WARNING_LIFECYCLE_HANDLER_ERROR")).toEqual([]);
	});

	it("answers the same when the host defines and assigns at the api root", async () => {
		await load({ policy: "allow", rules: [] }, { diagnostics: true });
		api.hostFn = () => 7;
		Object.defineProperty(api, "hostObj", { value: { v: 8 }, writable: true, enumerable: true, configurable: true });
		expect(warningCodes().filter((code) => code === "WARNING_LIFECYCLE_HANDLER_ERROR")).toEqual([]);
		// A member the host writes at the root is the root module's, as the members it loads are.
		expect([...(api.slothlet.diag.owner.get("hostFn") ?? [])]).toContain("base_slothlet");
		expect([...(api.slothlet.diag.owner.get("hostObj") ?? [])]).toContain("base_slothlet");
	});
});
