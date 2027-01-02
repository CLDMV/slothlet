/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/pin-host-only.test.vitest.mjs
 *	@Date: 2026-11-28T21:48:22-08:00 (1795931302)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:39-08:00 (1798825599)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview `slothlet.pin`, `slothlet.pin.caller` and `slothlet.bind` are the host's: module code is refused them
 * by default, only the host's own rules grant them, and a rule module code writes cannot.
 *
 * @description
 * Fixture `api_test_pin_host_only`:
 *
 * ```text
 * api/
 * ├── guest/tools.mjs   → pinSelf(), bindSelf(), pinCaller(), addRule(rule), mountWith(allow)
 * ├── target/who.mjs    → me(): the caller's api path
 * ├── hooker/reg.mjs    → register(): a hook on target.who.me and an event listener; taken()
 * └── other/run.mjs     → activate(ctx), callHost(fn), useLeaked(pinner), direct(), makePinner(path)
 * modules/
 * ├── pin-grant/        → manifest: { caller: "plugins.pin-grant.**", target: "slothlet.pin", effect: "allow" }
 * └── broad-grant/      → manifest: { caller: "plugins.broad-grant.**", target: "slothlet.**", effect: "allow" }
 * ```
 *
 * - Module code calling pin / pin.caller / bind is refused (PERMISSION_DENIED); the host calls them freely.
 * - A grant comes from the host: its config rules, its own `rules.add`, or the `permissions` of an `api.add` it makes.
 * - A rule module code writes on one of them (a manifest's, `rules.add` from a module, a module's `api.add`
 *   permissions) is refused with PERMISSION_RULE_HOST_ONLY; a broad module allow (`slothlet.**`) does not grant them.
 * - hook.on / event.on keep pinning the handler to the module that registered it.
 * - They are refused to module code with permissions off too, as control.** and principal.** are; only "disabled"
 *   lifts it.
 * - `pin.as(path)` makes a pinner bound to one module node: host code only, in every mode but "disabled". It pins
 *   host code as that node wherever it is called from; a module's own code still runs as the module that wrote it, so a
 *   leaked pinner never makes that module's code run as the node.
 *
 * @module tests/vitests/suites/permissions/pin-host-only
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_pin_host_only");
const BASE = path.join(FIXTURE, "api");
const MODULES = path.join(FIXTURE, "modules");

/** Lets the guest manage rules beyond its own subtree, so only the host-only check can refuse what it adds. */
const REACH = { caller: "guest.**", target: "slothlet.permissions.rules.add", effect: "allow" };

/** The targets no module-authored rule may name. */
const HOST_ONLY_TARGETS = ["slothlet.pin", "slothlet.pin.caller", "slothlet.bind", "slothlet.pin.**", "slothlet.pin:call"];

/**
 * The code a call throws with, or "ok".
 * @param {() => unknown} fn - The call.
 * @returns {Promise<string>} The code.
 */
async function codeOf(fn) {
	try {
		await fn();
		return "ok";
	} catch (error) {
		return error?.code ?? String(error);
	}
}

describe.each(getMatrixConfigs())("pin, pin.caller and bind are the host's > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build the fixture with the permission system on.
	 * @param {object[]} [rules=[]] - Host rules.
	 * @returns {Promise<object>} The api.
	 */
	const build = (rules = []) =>
		slothlet({ ...config, base: BASE, silent: true, hook: { enabled: true }, permissions: { mode: "on", policy: "allow", rules } });

	describe("by default", () => {
		it("module code is refused pin, pin.caller and bind", async () => {
			api = await build();
			expect(await api.guest.tools.pinSelf()).toEqual({ code: "PERMISSION_DENIED" });
			expect(await api.guest.tools.pinCaller()).toEqual({ code: "PERMISSION_DENIED" });
			expect(await api.guest.tools.bindSelf()).toEqual({ code: "PERMISSION_DENIED" });
		});

		it("the host calls them freely", async () => {
			api = await build();
			expect(await api.slothlet.pin(() => "pinned")()).toBe("pinned");
			expect(await api.slothlet.bind(() => "bound")()).toBe("bound");
			expect(await api.slothlet.pin.caller(() => "caller")()).toBe("caller");
		});
	});

	describe("a host grant", () => {
		it("in the config lets the module pin itself", async () => {
			api = await build([{ caller: "guest.**", target: "slothlet.pin", effect: "allow" }]);
			expect(await api.guest.tools.pinSelf()).toBe("guest.tools.pinSelf");
			// pin alone: bind is still refused.
			expect(await api.guest.tools.bindSelf()).toEqual({ code: "PERMISSION_DENIED" });
		});

		it("added by host code at runtime lets the module bind", async () => {
			api = await build();
			api.slothlet.permissions.rules.add({ caller: "guest.**", target: "slothlet.bind", effect: "allow" });
			expect(await api.guest.tools.bindSelf()).toBe("bound");
		});

		it("in the permissions of an api.add the host makes lets the added module pin itself", async () => {
			api = await build();
			await api.slothlet.api.add("guest2", path.join(BASE, "guest"), { permissions: { allow: ["slothlet.pin"] } });
			expect(await api.guest2.tools.pinSelf()).toBe("guest2.tools.pinSelf");
			expect(await api.guest.tools.pinSelf()).toEqual({ code: "PERMISSION_DENIED" });
		});
	});

	describe("a rule module code writes", () => {
		it.each(HOST_ONLY_TARGETS)("on %s through rules.add is refused with PERMISSION_RULE_HOST_ONLY", async (target) => {
			api = await build([REACH]);
			expect(await api.guest.tools.addRule({ caller: "guest.**", target, effect: "allow" })).toEqual({ code: "PERMISSION_RULE_HOST_ONLY" });
		});

		it("on slothlet.pin is refused with PERMISSION_RULE_HOST_ONLY without the reach grant too", async () => {
			api = await build();
			expect(await api.guest.tools.addRule({ caller: "guest.**", target: "slothlet.pin", effect: "allow" })).toEqual({
				code: "PERMISSION_RULE_HOST_ONLY"
			});
		});

		it("that is broad (slothlet.**) is kept but does not grant pin or bind", async () => {
			api = await build([REACH]);
			const id = await api.guest.tools.addRule({ caller: "guest.**", target: "slothlet.**", effect: "allow" });
			expect(typeof id).toBe("string");
			expect(await api.guest.tools.pinSelf()).toEqual({ code: "PERMISSION_DENIED" });
			expect(await api.guest.tools.bindSelf()).toEqual({ code: "PERMISSION_DENIED" });
		});

		it("in the permissions of an api.add the module makes is refused with PERMISSION_RULE_HOST_ONLY", async () => {
			api = await build();
			expect(await api.guest.tools.mountWith(["slothlet.pin"])).toEqual({ code: "PERMISSION_RULE_HOST_ONLY" });
			expect(api.guest.sub).toBeUndefined();
		});

		it("in a module's manifest refuses the mount with PERMISSION_RULE_HOST_ONLY", async () => {
			api = await build();
			const code = await codeOf(() => api.slothlet.api.modules.add("@local/pin-grant", { discover: { root: MODULES } }));
			expect(code).toBe("PERMISSION_RULE_HOST_ONLY");
			expect(api.plugins?.["pin-grant"]).toBeUndefined();
		});

		it("in a module's manifest that is broad (slothlet.**) mounts but does not grant pin", async () => {
			api = await build();
			await api.slothlet.api.modules.add("@local/broad-grant", { discover: { root: MODULES } });
			expect(await api.plugins["broad-grant"].tools.pinSelf()).toEqual({ code: "PERMISSION_DENIED" });
		});
	});

	describe("hook.on and event.on", () => {
		it("still pin the handler to the module that registered it", async () => {
			api = await build();
			expect(await api.hooker.reg.register()).toBe("ok");
			await api.target.who.me();
			await api.slothlet.event.emit("pin-host-only.ping", {});
			const seen = await api.hooker.reg.taken();
			const kinds = seen.map(([kind]) => kind).sort();
			expect(kinds).toEqual(["event", "hook"]);
			for (const [, who] of seen) expect(String(who)).toMatch(/^hooker\./);
		});
	});
});

describe.each([
	["no permissions config (off)", undefined],
	['mode "off"', "off"]
])("pin, pin.caller and bind with %s", (_name, mode) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("are still refused to module code, as control.** and principal.** are", async () => {
		api = await slothlet({ base: BASE, silent: true, ...(mode ? { permissions: { mode } } : {}) });
		expect(await api.guest.tools.pinSelf()).toEqual({ code: "PERMISSION_DENIED" });
		expect(await api.guest.tools.pinCaller()).toEqual({ code: "PERMISSION_DENIED" });
		expect(await api.guest.tools.bindSelf()).toEqual({ code: "PERMISSION_DENIED" });
		expect(await api.other.run.makePinner("guest")).toEqual({ code: "PERMISSION_DENIED" });
	});

	it("are the host's to call", async () => {
		api = await slothlet({ base: BASE, silent: true, ...(mode ? { permissions: { mode } } : {}) });
		expect(await api.slothlet.pin(() => "pinned")()).toBe("pinned");
		expect(await api.slothlet.bind(() => "bound")()).toBe("bound");
	});

	it("are granted by a host rule", async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			permissions: { mode: mode ?? "off", rules: [{ caller: "guest.**", target: "slothlet.pin", effect: "allow" }] }
		});
		expect(await api.guest.tools.pinSelf()).toBe("guest.tools.pinSelf");
	});
});

describe('pin, pin.caller, bind and pin.as with mode "disabled"', () => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("are open to module code: disabled turns the permission system off entirely", async () => {
		api = await slothlet({ base: BASE, silent: true, permissions: { mode: "disabled" } });
		expect(await api.guest.tools.pinSelf()).toBe("guest.tools.pinSelf");
		expect(await api.guest.tools.bindSelf()).toBe("bound");
		expect(await api.other.run.makePinner("guest")).toBe("made");
	});
});

describe.each(getMatrixConfigs())("pin.as(path): a host-made pinner bound to one node > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build the fixture with the permission system on.
	 * @returns {Promise<object>} The api.
	 */
	const build = () => slothlet({ ...config, base: BASE, silent: true, permissions: { mode: "on", policy: "allow" } });

	it("pins a callback as the node it was made for", async () => {
		api = await build();
		const pinX = api.slothlet.pin.as("guest");
		expect(typeof pinX).toBe("function");
		const pinned = pinX(() => api.target.who.me());
		expect(await pinned()).toBe("guest");
	});

	it("used from a host function while another module's leaf runs, pins host code as its node, never as that module", async () => {
		api = await build();
		const pinX = api.slothlet.pin.as("guest");
		expect(await api.other.run.direct()).toBe("other.run.direct");
		const pinned = await api.other.run.callHost(() => pinX(() => api.target.who.me()));
		expect(await pinned()).toBe("guest");
	});

	it("never makes a module's own code run as its node: that code still runs as the module that wrote it", async () => {
		api = await build();
		const pinX = api.slothlet.pin.as("guest");
		// A callback the other module wrote, pinned with the host's pinner from inside that module's leaf, runs as its definer.
		expect(await api.other.run.activate({ register: (fn) => pinX(fn) })).toBe("other.run.activate");
	});

	it("leaked to another module never makes that module's code run as its node: the host's responsibility is what it pins", async () => {
		api = await build();
		const pinX = api.slothlet.pin.as("guest");
		expect(await api.other.run.useLeaked(pinX)).toBe("other.run.useLeaked");
	});

	it("is refused to module code with PERMISSION_DENIED, whatever the rules say", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target: "slothlet.pin.as", effect: "allow" }] }
		});
		expect(await api.other.run.makePinner("guest")).toEqual({ code: "PERMISSION_DENIED" });
	});

	it("can't be granted by a rule module code writes (PERMISSION_RULE_HOST_ONLY)", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true, permissions: { mode: "on", policy: "allow", rules: [REACH] } });
		expect(await api.guest.tools.addRule({ caller: "guest.**", target: "slothlet.pin.as", effect: "allow" })).toEqual({
			code: "PERMISSION_RULE_HOST_ONLY"
		});
	});

	it("binds to a leaf once that leaf is in the tree (a lazy leaf after it has loaded)", async () => {
		api = await build();
		await api.guest.tools.pinSelf;
		const pinLeaf = api.slothlet.pin.as("guest.tools.pinSelf");
		expect(await pinLeaf(() => api.target.who.me())()).toBe("guest.tools.pinSelf");
	});

	it.each([["slothlet.pin"], ["slothlet"], ["shutdown"], ["nope.missing"], [""], [42]])(
		"refuses a path that names no module node (%s) with INVALID_ARGUMENT",
		async (path) => {
			api = await build();
			expect(await codeOf(() => api.slothlet.pin.as(path))).toBe("INVALID_ARGUMENT");
		}
	);

	it("refuses a pinner call without a function with INVALID_ARGUMENT", async () => {
		api = await build();
		const pinX = api.slothlet.pin.as("guest");
		expect(await codeOf(() => pinX("not a function"))).toBe("INVALID_ARGUMENT");
	});
});
