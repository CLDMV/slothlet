/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-caller-supplied-round2.test.vitest.mjs
 *	@Date: 2026-10-17T00:00:00-07:00 (1792220400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:11-08:00 (1798581131)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview #597 — code a caller hands a leaf gains nothing of the leaf's, whichever way it gets there.
 *
 * @description
 * Code supplied to another module's call runs as its supplier, under that call as its ceiling. Each test here is a
 * way of getting the supplier's code run as the callee anyway: compiled under the callee's own file name, put into
 * a value after the callee checked it, a slothlet function bound for the callee to call, a getter the callee reads,
 * a pin taken inside the callee's call that sheds that call later, a write to something the callee owns, and a
 * versioned path the two would be routed differently on.
 *
 * Fixture: `callee` (mounted) may call `vault.secret.secret`; `supplier` (mounted) may call `callee.**` and
 * `vault.secret.forSupplier`, and may not call the secret; `callee2` may call `vault.secret.forSupplier`, and the
 * callee may not. `keeper` may call the secret and exposes it through a getter.
 *
 * @module tests/vitests/suites/permissions/permissions-caller-supplied-round2
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { apiPart, getMatrixConfigs, TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const DIR = TEST_DIRS.API_TEST_CALLER_SUPPLIED_ROUND2;

/** Deny by default; the secret is the callee's and the keeper's alone. */
const RULES = [
	// Code from strings is a built-in capability (D4 ruling part 1); this suite is about where such code is placed.
	{ caller: "**", target: "capability:code", effect: "allow" },
	{ caller: "callee.**", target: "vault.secret.secret", effect: "allow" },
	{ caller: "keeper.**", target: "vault.secret.secret", effect: "allow" },
	{ caller: "holder.**", target: "vault.secret.secret", effect: "allow" },
	{ caller: "supplier.**", target: "holder.ops.run", effect: "allow" },
	{ caller: "supplier.**", target: "holder.ops.runIn", effect: "allow" },
	{ caller: "supplier.**", target: "holder.ops.share", effect: "allow" },
	{ caller: "supplier.**", target: "vault.secret.forSupplier", effect: "allow" },
	{ caller: "callee2.**", target: "vault.secret.forSupplier", effect: "allow" },
	{ caller: "**", target: "vault.secret.whoami", effect: "allow" },
	{ caller: "supplier.**", target: "vault.secret.gate", effect: "allow", requires: ["leak"] },
	{ caller: "supplier.**", target: "callee.**", effect: "allow" },
	{ caller: "supplier.**", target: "callee2.**", effect: "allow" },
	{ caller: "supplier.**", target: "supplier.**", effect: "allow" },
	{ caller: "supplier.**", target: "keeper.**", effect: "allow" },
	{ caller: "callee.**", target: "callee.**", effect: "allow" },
	{ caller: "callee.**", target: "callee2.**", effect: "allow" },
	{ caller: "callee.**", target: "supplier.hooks.**", effect: "allow" },
	{ caller: "callee.**", target: "supplier.bag.**", effect: "allow" },
	{ caller: "callee.**", target: "slothlet.pin.caller", effect: "allow" },
	// nestedPin pins inside callee.ops.run's call, so the callee is the pin's ceiling and needs the grant as well.
	{ caller: "supplier.probe.nestedPin", target: "slothlet.pin", effect: "allow" },
	{ caller: "callee.ops.run", target: "slothlet.pin", effect: "allow" },
	{ caller: "supplier.**", target: "slothlet.permissions.principal.**", effect: "allow" },
	{ caller: "callee.**", target: "slothlet.permissions.principal.**", effect: "allow" },
	{ caller: "**", target: "slothlet.context.scope", effect: "allow" },
	// The slothlet functions themselves, so binding one reads what it needs to: the tests are about who calling it is.
	{ caller: "**", target: "slothlet.context.scope.**", effect: "allow" },
	{ caller: "**", target: "slothlet.event.**", effect: "allow" },
	{ caller: "**", target: "slothlet.hook.**", effect: "allow" }
];

const DENIED = { ok: false, code: "PERMISSION_DENIED" };

/**
 * Whether this engine gives a stack frame the hash of the script it runs in, which is what tells code compiled under
 * another module's file name from that module's own.
 * @type {boolean}
 */
const HAS_SCRIPT_HASH = (() => {
	const previous = Error.prepareStackTrace;
	Error.prepareStackTrace = (_error, sites) => sites;
	const sites = new Error().stack;
	Error.prepareStackTrace = previous;
	return typeof sites?.[0]?.getScriptHash === "function";
})();

describe.each(getMatrixConfigs())("Permissions > caller-supplied code, second round (#597) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build the base and mount the callee and the supplier as modules of their own.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (permissions = {}) => {
		api = await slothlet({
			...config,
			base: apiPart(DIR),
			hook: true,
			permissions: { policy: "deny", rules: RULES, events: { policy: "allow" }, ...permissions }
		});
		await api.slothlet.api.add("callee", apiPart(DIR, "callee"), { id: "callee-mod" });
		await api.slothlet.api.add("supplier", apiPart(DIR, "supplier"), { id: "supplier-mod" });
		return api;
	};

	describe("code compiled under the callee's file name", () => {
		it.runIf(HAS_SCRIPT_HASH).each(["runInThisContext", "Script", "compileFunction", "moduleCompile"])(
			"%s: is not the callee's own code",
			async (kind) => {
				await build();
				expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.forged(kind))).toEqual(DENIED);
			}
		);

		it.runIf(HAS_SCRIPT_HASH).each(["runInThisContext", "Script", "compileFunction", "moduleCompile"])(
			"%s: the vault sees the supplier",
			async (kind) => {
				await build();
				expect(await api.supplier.probe.forged(kind, "whoami")).toEqual({ ok: true, value: "supplier.probe.forged" });
			}
		);
	});

	describe("a plain value changed after the callee took it", () => {
		it.each(["laterToString", "laterGetter", "laterPrototype", "laterListEntry", "reentrantToString"])(
			"%s: the code it gains is the supplier's",
			async (probe) => {
				await build();
				expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe[probe]())).toEqual(DENIED);
			}
		);
	});

	describe("a slothlet function bound for the callee to call", () => {
		it("event.on: the subscription is the supplier's, under the callee", async () => {
			await build();
			expect((await api.supplier.probe.boundEventOn()).ok).toBe(true);
			await api.slothlet.event.emit("round2.leak", {});
			await api.supplier.probe.settle();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.heardOutcome())).toEqual({
				who: { ok: true, value: "supplier.probe.boundEventOn" },
				secret: DENIED
			});
		});

		it("hook.on: registering a hook on the callee's target is refused", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.boundHookOn())).toEqual(DENIED);
		});

		it("principal.register: the resolver does not run as the callee", async () => {
			await build();
			expect((await api.supplier.probe.boundPrincipal()).ok).toBe(true);
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.resolvedOutcome())).toEqual(DENIED);
		});

		it("scope: the scope does not run as the callee", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.boundScope())).toEqual(DENIED);
		});

		it("control: pin.caller is refused to a supplier that may not take it", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.boundLockCallerCaller())).toEqual(DENIED);
		});
	});

	describe("a leaf's own function handed over as a value", () => {
		it("imported raw: the supplier that imports the holder's leaf file is refused", async () => {
			await build();
			// Module code may not import a leaf file: a supplier importing the holder's file to hand it the function raw does
			// not load (on api.add() in an eager tree, when its folder is built in a lazy one).
			let thrown = null;
			try {
				await withSuppressedSlothletErrorOutput(async () => {
					await api.slothlet.api.add("rawsupplier", apiPart(DIR, "rawsupplier"), { id: "rawsupplier-mod" });
					await api.rawsupplier.probe.rawLeafHanded();
				});
			} catch (error) {
				thrown = error;
			}
			const causes = [];
			for (let at = thrown; at && causes.length < 10; at = at.cause) causes.push(at?.code);
			expect(causes).toContain("MODULE_LEAF_IMPORT_REFUSED");
		});

		it.each([false, true])("the leaf's very function, handed back (in options: %s), is gated as that leaf", async (inOptions) => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.sharedLeafHanded(inOptions))).toEqual(DENIED);
		});

		it("control: the holder calls it on its own account", async () => {
			await build();
			expect(await api.holder.ops.useSecret()).toBe("s3cret");
		});
	});

	describe("a getter on an api object", () => {
		it("the supplier's getter, read by the callee, runs as the supplier", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.getterThroughCallee())).toEqual(DENIED);
		});

		it("control: the keeper's getter, read by the host, runs as the keeper", async () => {
			await build();
			expect(await api.keeper.box.held.value).toBe("s3cret");
		});

		it("control: the keeper's getter, read by a supplier allowed to call the keeper, runs as the keeper", async () => {
			await build();
			expect(await api.supplier.probe.keeperGetter()).toEqual({ ok: true, value: "s3cret" });
		});
	});

	describe("a ceiling taken inside the callee's call", () => {
		it("by default, code handed on to a second callee is held to the supplier and that callee", async () => {
			await build();
			expect(await api.supplier.probe.nestedPin()).toEqual({ ok: true, value: "supplied" });
		});

		it('with ceiling "chain", it survives a pin and a second callee the pinned code hands code to', async () => {
			await build({ caller: { ceiling: "chain" } });
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.nestedPin())).toEqual(DENIED);
		});

		it('ceiling must be "leaf" or "chain", and provenance a boolean', async () => {
			for (const permissions of [{ caller: { ceiling: "yes" } }, { caller: { ceiling: true } }, { caller: { provenance: "yes" } }]) {
				await expect(slothlet({ ...config, base: apiPart(DIR), permissions: { policy: "deny", ...permissions } })).rejects.toMatchObject({
					code: "INVALID_CONFIG"
				});
			}
		});

		it('with ceiling "chain", the module\'s own code is not held to anything', async () => {
			await build({ caller: { ceiling: "chain" } });
			expect(await api.supplier.probe.ownCallThroughCallee2()).toEqual({ ok: true, value: "supplied" });
		});
	});

	describe("writes the callee owns", () => {
		it("a member under the callee's mount is refused to the supplier's code", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.plantInCallee())).toEqual({
				ok: false,
				code: "LOOSE_SET_NOT_OWNED"
			});
		});

		it("control: the callee assigns under its own mount", async () => {
			await build();
			expect(await api.callee.ops.plantOwn()).toBe(1);
		});

		it("a context key the callee's scope owns is refused to the supplier's code", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.writeCalleeContext())).toEqual({
				ok: false,
				code: "CONTEXT_KEY_PROTECTED"
			});
		});

		it("control: the callee writes the key its scope owns", async () => {
			await build();
			expect(await api.callee.ops.scopedOwnWrite()).toBe("rewritten");
		});
	});
});

describe.each(getMatrixConfigs())("Permissions > caller-supplied code on a versioned path (#597) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build with the supplier routed to v2 and the callee to v1, each allowed only its own version.
	 * @returns {Promise<object>} The api.
	 */
	const build = async () => {
		api = await slothlet({
			...config,
			base: apiPart(DIR),
			versioning: {
				dispatcher: (_allVersions, caller) => {
					const apiPath = caller?.path?.join(".") ?? "";
					if (apiPath.startsWith("supplier.")) return "v2";
					if (apiPath.startsWith("callee.")) return "v1";
					return null;
				}
			},
			permissions: {
				policy: "deny",
				rules: [
					{ caller: "supplier.**", target: "callee.**", effect: "allow" },
					{ caller: "supplier.**", target: "v2.auth.**", effect: "allow" },
					{ caller: "callee.**", target: "v1.auth.**", effect: "allow" }
				]
			}
		});
		await api.slothlet.api.add("auth", apiPart(DIR, "auth-v1"), { id: "auth-v1", version: { tag: "v1", default: true } });
		await api.slothlet.api.add("auth", apiPart(DIR, "auth-v2"), { id: "auth-v2", version: { tag: "v2" } });
		await api.slothlet.api.add("callee", apiPart(DIR, "callee"), { id: "callee-mod" });
		await api.slothlet.api.add("supplier", apiPart(DIR, "supplier"), { id: "supplier-mod" });
		return api;
	};

	it("control: each is routed to its own version", async () => {
		await build();
		expect(await api.supplier.probe.versionDirect()).toEqual({ ok: true, value: "v2" });
		expect(await api.callee.ops.whichAuth()).toBe("v1");
	});

	it("where the two disagree, no version either may not call is reached", async () => {
		await build();
		expect(await withSuppressedSlothletErrorOutput(() => api.supplier.probe.versionInCallee())).toEqual(DENIED);
	});
});
