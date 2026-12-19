/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-self-root-new-member.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:44:25-08:00 (1797673465)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every form of creating a new member at the top of `self` gets one answer (#1631).
 *
 * PERMISSIONS.md's write contract promises that the default policy on its own does not refuse creating a new member:
 * "a member that does not exist yet takes over nothing … and the default policy alone does not" refuse the write. A
 * `:write` deny rule on the path refuses every form of the creation, as it refuses any write.
 *
 * The forms of creating the same new member at the api root are the assignment (`self.xa = fn`), the definition
 * (`Object.defineProperty(self, "xb", …)`), the primitive assignment and definition, and the same assignment inside a
 * full-isolation run. They answered differently under `policy: "deny"` with no rules: the assignment of a function was
 * refused with `PERMISSION_DENIED` while the definition, the primitives and the run all went through. The write was
 * judged twice — once by `ApiManager#setOwnedProperty`, whose checks passed, and once again by the root set trap the
 * stored write lands in, by which time the node built for the value had already recorded the member as the writer's
 * own, so the second check judged it as taking an existing member over instead of creating one.
 *
 * Fixture: `api_tests/api_test_1631_root_new_member` — the base module is `api_test_1631_root_new_member/api`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";

// Resolved directly, as the suites that keep a fixture of their own do (see reload-leaf-file-registry).
const BASE = path.resolve(__dirname, "../../../../api_tests/api_test_1631_root_new_member/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The write rules that refuse the member each form creates, as the issue's `:write` deny does. */
const WRITE_DENIES = ["xa", "xb", "xc", "xd", "xe"].map((name) => ({ caller: "act.**", target: `${name}:write`, effect: "deny" }));

describe.each(CONFIGS)("new members created at the top of self — $mode / $runtime", ({ mode, runtime }) => {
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

	it("answers one way for every form of creating a new member under the default policy alone", async () => {
		await load({ policy: "deny", rules: [] });
		// The assignment of a function was the form the second check refused; the definition, the primitives and the
		// run went through. One answer: the default policy on its own refuses no creation of a new member.
		expect(api.act.assignFn()).toBe("done");
		expect(api.act.defineFn()).toBe("done");
		expect(api.act.assignPrim()).toBe("done");
		expect(api.act.definePrim()).toBe("done");
	});

	it("answers the same for the assignment inside a full-isolation run", async () => {
		await load({ policy: "deny", rules: [] });
		expect(await api.slothlet.context.run({}, api.act.runAssign)).toBe("done");
	});

	it("refuses every form when a :write deny rule names the path", async () => {
		await load({ policy: "deny", rules: WRITE_DENIES });
		const forms = [
			["assignFn", () => api.act.assignFn()],
			["defineFn", () => api.act.defineFn()],
			["assignPrim", () => api.act.assignPrim()],
			["definePrim", () => api.act.definePrim()]
		];
		for (const [name, form] of forms) {
			expect(withSuppressedSlothletErrorOutputSync(form), name).toBe("PERMISSION_DENIED");
		}
		// The run's write meets the same rule: the leaf reports the refusal, so the run answers with it.
		expect(await api.slothlet.context.run({}, api.act.runAssign)).toBe("PERMISSION_DENIED");
	});

	it("records the member the assignment creates as its creator's under the owner grant", async () => {
		await load({ policy: "deny", owner: true, rules: [] });
		expect(api.act.assignFn()).toBe("done");
		// Created, it is the writer's own: the owner grant reaches it as it reaches a member defined the same way.
		expect(withSuppressedSlothletErrorOutputSync(() => api.act.read("xa"))).toBe(1);
	});

	it("answers the same with the permission system off", async () => {
		await load();
		expect(api.act.assignFn()).toBe("done");
		expect(api.act.defineFn()).toBe("done");
		expect(api.act.assignPrim()).toBe("done");
		expect(api.act.definePrim()).toBe("done");
	});
});
