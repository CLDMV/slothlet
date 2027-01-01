/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/self-json-snapshot.test.vitest.mjs
 *	@Date: 2026-11-30T09:08:47-08:00 (1796058527)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T13:08:37-08:00 (1798146517)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify(self)` from module code: errors JSON would throw, and members the reader is refused.
 * @description
 * A member whose `toJSON`, `toJSON` lookup or array element throws makes `JSON.stringify(self)` throw that error, as
 * `JSON.stringify` does on the plain values. A member the reader is refused is left out, never thrown for (#803). Non-enumerable members and the values JSON leaves out are left out as JSON
 * leaves them. `self.toJSON()` called with no key gives the same data.
 * @module tests/vitests/suites/context/self-json-snapshot
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const ROOT = resolve("api_tests/api_test_self_json");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

/**
 * Load the probe as the root module and mount one scenario module at `x`.
 * @param {string} scenario - The scenario folder.
 * @param {object} config - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function mount(scenario, config) {
	const loaded = await slothlet({ base: join(ROOT, "host"), silent: true, ...config });
	await loaded.slothlet.api.add("x", join(ROOT, scenario), { id: "x" });
	await loaded.x;
	return loaded;
}

/**
 * What `JSON.stringify` gives on the scenario's plain values where the mount puts them, `x.<scenario>`.
 * @param {string} scenario - The scenario folder.
 * @returns {Promise<{text: string}|{error: string, message: string}>} The outcome.
 */
async function plainOutcome(scenario) {
	const ns = await import(`${pathToFileURL(join(ROOT, scenario, `${scenario}.mjs`)).href}?plain=${Date.now()}`);
	try {
		return { text: JSON.stringify({ x: { [scenario]: { ...ns } } }) };
	} catch (error) {
		return { error: error.name, message: error.message };
	}
}

describe.each(matrix)("JSON.stringify(self) ($mode, $runtime)", ({ mode, runtime }) => {
	it.each(["tojson", "getter", "element"])("a %s that throws makes it throw that error, as JSON does", async (scenario) => {
		api = await mount(scenario, { mode, runtime });
		const plain = await plainOutcome(scenario);
		expect(plain).toHaveProperty("error");
		expect(await api.probe.json()).toEqual(plain);
	});

	it("non-enumerable members, undefined and functions are left out as JSON leaves them out", async () => {
		api = await mount("hidden", { mode, runtime });
		const { text } = await api.probe.json();
		expect(JSON.parse(text).x).toEqual(JSON.parse((await plainOutcome("hidden")).text).x);
	});

	it("self.toJSON() with no key gives the same data", async () => {
		api = await mount("hidden", { mode, runtime });
		const { text } = await api.probe.json();
		expect(await api.probe.direct()).toBe(text);
	});

	it("members the reader is refused are left out", async () => {
		api = await mount("guarded", {
			mode,
			runtime,
			permissions: {
				policy: "allow",
				rules: [
					{ caller: "probe.**", target: "x.guarded.secret", effect: "deny" },
					{ caller: "probe.**", target: "x.guarded.marked.toJSON", effect: "deny" }
				]
			}
		});
		const { text } = await api.probe.json();
		const x = JSON.parse(text).x.guarded;
		expect(x.open).toEqual({ a: 1 });
		expect(x).not.toHaveProperty("secret");
	});

	it("a toJSON grabbed while a gating window was off is decided again once the window is on", async () => {
		api = await mount("gatingwindow", { mode, runtime, permissions: { policy: "allow", rules: [] } });
		await api.slothlet.api.add("gwowner", join(ROOT, "gwowner"), { id: "gwowner" });
		await api.gwowner;
		// The window off: the module grabs the toJSON the window answers, the plain one.
		await api.slothlet.permissions.control.gating.read(false);
		expect(await api.x.gatingwindow.grab()).toBe("function");
		// The window on: the call decides again, and with no rule yet the member is on what it gives.
		await api.slothlet.permissions.control.gating.read(true);
		expect(await api.x.gatingwindow.take()).toEqual({ held: true });
		expect(await api.x.gatingwindow.deniedThere()).toEqual({ hidden: true });
		// What it gives is decided again for whoever reads it: a rule denying the member now takes it off, and
		// the rule gone, it reads.
		const id = api.slothlet.permissions.rules.add({ caller: "x.**", target: "gwowner.item.hidden", effect: "deny" });
		expect(await api.x.gatingwindow.deniedThere()).toEqual({ hidden: false });
		api.slothlet.permissions.rules.remove(id);
		expect(await api.x.gatingwindow.deniedNow()).toEqual({ hidden: "H" });
	});

	it("a member the maker was refused on the walk stays gone from what the call gave", async () => {
		api = await mount("gatingwindow", { mode, runtime, permissions: { policy: "allow", rules: [] } });
		await api.slothlet.api.add("gwowner", join(ROOT, "gwowner"), { id: "gwowner" });
		await api.gwowner;
		// The rule is on before the walk runs: the maker's read of the member is refused, and the shape the walk
		// fixes holds no member for any reader to decide on.
		const id = api.slothlet.permissions.rules.add({ caller: "x.**", target: "gwowner.item.hidden", effect: "deny" });
		expect(await api.x.gatingwindow.grab()).toBe("function");
		expect(await api.x.gatingwindow.take()).toEqual({ held: true });
		expect(await api.x.gatingwindow.deniedThere()).toEqual({ hidden: false });
		// The rule gone, what the call gave does not grow the member back: the shape was fixed without it. A walk
		// made now would read it; the held one does not.
		api.slothlet.permissions.rules.remove(id);
		expect(await api.x.gatingwindow.deniedThere()).toEqual({ hidden: false });
		expect(await api.x.gatingwindow.deniedNow()).toEqual({ hidden: null });
	});

	it("a held toJSON decides again on a closed root too", async () => {
		api = await mount("gatingwindow", { mode, runtime, permissions: { policy: "allow", rules: [] }, api: { mutations: { freeze: true } } });
		await api.slothlet.api.add("gwowner", join(ROOT, "gwowner"), { id: "gwowner" });
		await api.gwowner;
		// The window off: the module grabs the toJSON the window answers, the plain one.
		await api.slothlet.permissions.control.gating.read(false);
		expect(await api.x.gatingwindow.grab()).toBe("function");
		// The root closed after the grab: the held function runs on the closed form of `self` now, and it decides
		// again the same as on any other form.
		Object.preventExtensions(api);
		await api.slothlet.permissions.control.gating.read(true);
		expect(await api.x.gatingwindow.take()).toEqual({ held: true });
		const id = api.slothlet.permissions.rules.add({ caller: "x.**", target: "gwowner.item.hidden", effect: "deny" });
		expect(await api.x.gatingwindow.deniedThere()).toEqual({ hidden: false });
		api.slothlet.permissions.rules.remove(id);
		expect(await api.x.gatingwindow.deniedNow()).toEqual({ hidden: "H" });
	});

	it("the held toJSON attached to other data serializes that data as plain data", async () => {
		api = await mount("gatingwindow", { mode, runtime, permissions: { policy: "allow", rules: [] } });
		await api.slothlet.api.add("gwowner", join(ROOT, "gwowner"), { id: "gwowner" });
		await api.gwowner;
		await api.slothlet.permissions.control.gating.read(false);
		expect(await api.x.gatingwindow.grab()).toBe("function");
		// The window on and a rule denying this module the member of the node the function is attached to: the call
		// serializes the node as plain data — no walk shape is marked on it — and the plain route reads the node as
		// this module may, so the denied member stays out of it.
		await api.slothlet.permissions.control.gating.read(true);
		const id = api.slothlet.permissions.rules.add({ caller: "x.**", target: "gwowner.item.hidden", effect: "deny" });
		expect(await api.x.gatingwindow.attached()).toEqual({ text: '{"shown":1}' });
		api.slothlet.permissions.rules.remove(id);
	});
});
