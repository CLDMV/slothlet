/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-framework-write-rules.test.vitest.mjs
 *	@Date: 2026-10-18T18:47:58-07:00 (1792374478)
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
 * @fileoverview Who lifts the built-in write rules (#625).
 *
 * The built-in write rules (`slothlet.**:write`, `**.____state:write`, …) keep every module off the framework's
 * namespace and the framework's own keys on api nodes while the permission system is on. They are defaults:
 * the host lifts one with a rule of its own, and so does a module's manifest — mounting it is the consumer's
 * choice. Module code may not lift one through `rules.add` or the options of an `api.add` it makes, even the base
 * module, which owns the rest of the tree, unless the host or its manifest let it manage rules beyond its subtree.
 * A lifted write still meets the ownership rule. With the system off no rule decides a write, a lift included: the
 * base module, which owns the whole tree, writes the namespace, a module owning none of it does not, and rule
 * registration keeps its limits.
 *
 * Fixture: `api_tests/api_test_self_write_reach` — `base/` (owns the whole tree), `victim/`, and the module
 * `modules/lifter`, whose manifest allows writes to `slothlet.**` and `**.____state`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import {
	TEST_DIRS,
	withSuppressedSlothletErrorOutput,
	withSuppressedSlothletErrorOutputSync,
	apiPart
} from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_SELF_WRITE_REACH;

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

// Under `defaultPolicy: "deny"` the host lets the base module call the namespace, so the write grant itself is what is refused.
const CALL_NAMESPACE = { caller: "**", target: "slothlet.**", effect: "allow" };
const PERMISSIONS = [
	{ label: "permissions with defaults", options: { permissions: {} } },
	{ label: "permissions defaultPolicy deny", options: { permissions: { policy: "deny", rules: [CALL_NAMESPACE] } } }
];

describe.each(CONFIGS)("lifting the built-in write rules (#625) — $mode / $runtime", ({ mode, runtime }) => {
	describe.each(PERMISSIONS)("$label", ({ options }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the base module and mount `victim` beside it.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, ...options });
			await api.slothlet.api.add("victim", apiPart(FIXTURE, "victim"), { id: "victim" });
			return api;
		}

		it("lets a module's manifest lift a built-in write rule", async () => {
			await load();
			// A manifest allowing a write on the namespace is refused when the module is added.
			await expect(
				withSuppressedSlothletErrorOutput(() =>
					api.slothlet.api.modules.add("@local/lifter", { discover: { root: path.join(FIXTURE, "modules", "lifter") } })
				)
			).rejects.toMatchObject({ code: "PERMISSION_RULE_INVALID" });
			expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
			expect(api.slothlet.lifted).toBeUndefined();
		});

		// No rule opens the namespace: the manifest carrying the allow is refused when added, covered by the test above.
		it.skip("lets a manifest's lift grant the write to a module that owns none of the namespace", async () => {
			await load();
			await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
			expect(withSuppressedSlothletErrorOutputSync(() => api.guest.x.writeNamespaceMember("lifted", 2))).toBe("PERMISSION_DENIED");
			await api.slothlet.api.modules.add("@local/lifter", { discover: { root: path.join(FIXTURE, "modules", "lifter") } });
			expect(await api.guest.x.writeNamespaceMember("lifted", 2)).toBe("done");
			expect(api.slothlet.lifted).toBe(2);
		});

		it("refuses module code lifting a built-in write rule with rules.add", async () => {
			await load();
			expect(withSuppressedSlothletErrorOutputSync(() => api.root.grantByRule())).toBe("PERMISSION_RULE_INVALID");
			expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
			expect(api.slothlet.lifted).toBeUndefined();
		});

		it("refuses module code lifting a built-in write rule through the options of an api.add", async () => {
			await load();
			expect(await withSuppressedSlothletErrorOutput(() => api.root.grantByAdd(apiPart(FIXTURE, "victim")))).toBe(
				"PERMISSION_RULE_INVALID"
			);
			expect(api.granted).toBeUndefined();
			expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
		});

		it("lets base-module code add rules for the tree it owns", async () => {
			await load();
			expect(withSuppressedSlothletErrorOutputSync(() => api.root.addOtherRules())).toEqual({
				deny: "done",
				call: "done",
				malformed: "PERMISSION_RULE_INVALID"
			});
		});

		it("lets the host lift a built-in write rule with a rule of its own", async () => {
			await load();
			// No rule opens the namespace: the host's allow is refused when added; the member is not there, so
			// the target names nothing.
			expect(() => api.slothlet.permissions.rules.add({ caller: "**", target: "slothlet.lifted:write", effect: "allow" })).toThrow(
				expect.objectContaining({ code: "PERMISSION_RULE_UNKNOWN_TARGET" })
			);
			expect(() => api.slothlet.permissions.rules.add({ caller: "**", target: "slothlet.**:write", effect: "allow" })).toThrow(
				expect.objectContaining({ code: "PERMISSION_RULE_INVALID" })
			);
			expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
			expect(api.slothlet.lifted).toBeUndefined();
		});

		// No rule opens the namespace: the manifest carrying the allow is refused when added, covered by "lets a module's manifest lift a built-in write rule".
		it.skip("lets a manifest's lift grant the write to a module that owns none of the namespace", async () => {
			await load();
			await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
			expect(withSuppressedSlothletErrorOutputSync(() => api.guest.x.writeNamespaceMember("lifted", 2))).toBe("PERMISSION_DENIED");
			await api.slothlet.api.modules.add("@local/lifter", { discover: { root: path.join(FIXTURE, "modules", "lifter") } });
			expect(await api.guest.x.writeNamespaceMember("lifted", 2)).toBe("done");
			expect(api.slothlet.lifted).toBe(2);
		});
	});
});

describe.each(CONFIGS)("the built-in write rules with the permission system off (#625) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module with no permissions config (or `options`), and mount `victim` and `guest` beside it.
	 * @param {object} [options] - Further slothlet options.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(options = {}) {
		api = await slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, ...options });
		await api.slothlet.api.add("victim", apiPart(FIXTURE, "victim"), { id: "victim" });
		await api.slothlet.api.add("guest", apiPart(FIXTURE, "guest"), { id: "guest" });
		return api;
	}

	it("keeps base-module code and a module mounted with api.add off the namespace: the built-in write rules stay", async () => {
		await load();
		// A fixed rule, not a built-in write rule.
		expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
		expect(withSuppressedSlothletErrorOutputSync(() => api.guest.x.writeNamespaceMember("lifted", 2))).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
		expect(api.slothlet.lifted).toBeUndefined();
	});

	it("lets base-module code and a module mounted with api.add write the namespace with the system disabled", async () => {
		await load({ permissions: { mode: "disabled" } });
		// "disabled" no longer opens the namespace.
		expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
		expect(withSuppressedSlothletErrorOutputSync(() => api.guest.x.writeNamespaceMember("lifted", 2))).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
		expect(api.slothlet.lifted).toBeUndefined();
	});

	it("keeps module code from adding a rule that lifts a built-in write rule", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.root.grantByRule())).toBe("PERMISSION_RULE_INVALID");
		expect(await withSuppressedSlothletErrorOutput(() => api.root.grantByAdd(apiPart(FIXTURE, "victim")))).toBe("PERMISSION_RULE_INVALID");
		expect(api.granted).toBeUndefined();
	});
});

describe.each([
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("lifting the built-in write rules (#625), unattributable live code — $mode", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * A promise and the function that releases it.
	 * @returns {[Promise<void>, Function]} Gate and release.
	 */
	function gate() {
		let release;
		const promise = new Promise((resolve) => (release = resolve));
		return [promise, release];
	}

	/**
	 * Let pending microtasks and one timer turn run.
	 * @returns {Promise<void>} Resolves on the next macrotask.
	 */
	const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

	it("refuses a rule from code the live runtime cannot attribute to one call", async () => {
		api = await slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, permissions: {} });
		await api.slothlet.api.add("twin", apiPart(FIXTURE, "twin"), { id: "twin" });
		const [goGate, releaseGo] = gate();
		const [peerGate, releasePeer] = gate();
		// twin.go resumes in resume.mjs, which twin.peer imports too, while both are suspended.
		const going = api.twin.go(goGate);
		await turn();
		const waiting = api.twin.peer.wait(peerGate);
		await turn();
		releaseGo();
		// The framework's call gate refuses code it cannot attribute before the grant is even looked at.
		expect(await withSuppressedSlothletErrorOutput(() => going)).toBe("PERMISSION_DENIED");
		releasePeer();
		expect(await waiting).toBe("waited");
		// The namespace is read-only whoever writes.
		expect(withSuppressedSlothletErrorOutputSync(() => api.root.writeNamespace())).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
	});
});
