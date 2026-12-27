/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/reload-root-key-winner.test.vitest.mjs
 *	@Date: 2026-12-21T14:27:05-08:00 (1797892025)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:31:19-08:00 (1797892279)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload leaves the value that holds a top-level key where two modules merged, and the record of who holds it (#1772).
 *
 * @description
 * Modules merged at the api root on the key `wn`, reloaded by the key's path or by a module's id: a value the losing module's
 * code wrote there outlives the removal of the module that held the key; a function that won over a null, an object or a
 * namespace still names its module as the owner; a null, or a namespace whose file now exports one value, is placed as it is
 * on a fresh instance; and a module whose skip add left a key alone holds no entry there after its reload. Eager and lazy,
 * async and live, with the permission system off and on.
 * @module tests/vitests/suites/ownership/reload-root-key-winner
 */
import { describe, it, expect, afterEach } from "vitest";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const FIXTURE = resolve("api_tests/api_test_1772_root_key_reload");
const BASE = resolve(FIXTURE, "base");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The permission system off, and on with every default denied, the owner grant on, and the writer `wr` allowed to write `wn`. */
const PERMISSIONS = [
	["off", { mode: "off" }],
	[
		"on",
		{
			mode: "on",
			policy: "deny",
			owner: true,
			rules: [
				{ caller: "wr.**", target: "wn:write", effect: "allow" },
				{ caller: "wr.**", target: "wn.**:write", effect: "allow" }
			]
		}
	]
];

/** Every default denied and the owner grant on, with no rules. */
const DENY = { mode: "on", policy: "deny", owner: true, rules: [] };

/** The ways to reload the key's modules: by its path, or by one module's id. */
const RELOADS = (id) => [
	["by the key's path", (api) => api.slothlet.api.reload("wn")],
	[`by the id of ${id}`, (api) => api.slothlet.api.reload(id)]
];

describe.each(CONFIGS)("a reload at a top-level key two modules merged at — $mode / $runtime", ({ mode, runtime }) => {
	let api;
	const copies = [];

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
		while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
	});

	/**
	 * Load the root module and add each fixture module at the api root, merged.
	 * @param {object} permissions - The permissions config.
	 * @param {Array<[string, string]|[string, string, object]>} modules - Each module's id and fixture folder (or path), and its collision options.
	 * @param {object} [extra] - More config for the instance.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions, modules, extra = {}) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, ...extra });
		for (const [id, folder, collision] of modules) {
			await api.slothlet.api.add("", folder.includes("/") ? folder : resolve(FIXTURE, folder), {
				id,
				collision: { mode: "merge", ...collision }
			});
		}
		return api;
	}

	/**
	 * The instance's ownership registry.
	 * @returns {object} The registry.
	 */
	function ownership() {
		return resolveWrapper(api.ping).____slothlet.handlers.ownership;
	}

	describe.each(PERMISSIONS)("a value the losing module's code wrote — permissions %s", (_label, permissions) => {
		describe.each([
			["a number", "five"],
			["an object", "shape"]
		])("under %s that held the key", (_kind, winner) => {
			it.each(RELOADS("W"))("is still there once the module that held the key is removed, reloaded %s", async (_how, reload) => {
				await load(permissions, [
					["H", winner],
					["W", "writer"]
				]);
				expect(await api.wr.go({ v: 9 })).toBe("done");
				await reload(api);
				await api.slothlet.api.remove("H");
				expect(api.wn.v).toBe(9);
			});
		});
	});

	describe.each(PERMISSIONS)("a null first, a function and a string merged second — permissions %s", (_label, permissions) => {
		it("keeps the null the key's leaf, and the freed leaf goes to the first dormant loss", async () => {
			await load(permissions, [
				["A", "nul"],
				["B", "fn"],
				["C", "str"]
			]);
			expect(api.wn).toBe(null);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
			await api.slothlet.api.reload("wn");
			expect(api.wn).toBe(null);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
			await api.slothlet.api.remove("A");
			expect(typeof api.wn).toBe("function");
			expect(api.wn()).toBe("fn");
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("B");
		});
	});

	describe.each(PERMISSIONS)("a null first and a string merged second — permissions %s", (_label, permissions) => {
		it.each(RELOADS("A"))("keeps the null the key's leaf, and the freed leaf takes the string, reloaded %s", async (_how, reload) => {
			await load(permissions, [
				["A", "nul"],
				["B", "str"]
			]);
			expect(api.wn).toBe(null);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
			await reload(api);
			expect(api.wn).toBe(null);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
			await api.slothlet.api.remove("A");
			expect(api.wn).toBe("s");
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("B");
		});
	});

	describe.each(PERMISSIONS)("a namespace whose file now exports one value — permissions %s", (_label, permissions) => {
		it.each(RELOADS("A"))("holds that value, as a fresh instance does, reloaded %s", async (_how, reload) => {
			const copy = mkdtempSync(resolve("tmp", "reload-root-key-winner-"));
			copies.push(copy);
			cpSync(resolve(FIXTURE, "ns"), resolve(copy, "ns"), { recursive: true });
			await load(permissions, [
				["A", resolve(copy, "ns")],
				["B", "str"]
			]);
			expect(typeof api.wn.op).toBe("function");
			rmSync(resolve(copy, "ns/wn"), { recursive: true, force: true });
			writeFileSync(resolve(copy, "ns/wn.mjs"), "export const wn = 3;\n");
			await reload(api);
			expect(api.wn).toBe(3);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
		});
	});

	describe.each([
		["an object", "obj"],
		["a namespace", "ns"]
	])("a function merged over %s", (_kind, first) => {
		it.each([
			["by the key's path", (api) => api.slothlet.api.reload("wn")],
			["by the id of the function's module", (api) => api.slothlet.api.reload("B")]
		])("is still the key's owner, and answers a write as it did, reloaded %s", async (_how, reload) => {
			await load(DENY, [
				["A", first],
				["B", "fn"]
			]);
			const before = await api.fw.write("m", 1);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("B");
			await reload(api);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("B");
			expect(await api.fw.write("m", 1)).toBe(before);
		});
	});

	describe.each(RELOADS("B"))("a function merged over a null does not take the key, reloaded %s", (_how, reload) => {
		it("leaves A's null the key's leaf and A the owner, at the add and after the reload", async () => {
			await load(DENY, [
				["A", "nulw"],
				["B", "fn"]
			]);
			expect(api.wn).toBe(null);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
			expect(
				ownership()
					.getPathHistory("wn")
					.map((entry) => entry.moduleID)
			).toEqual(["A", "B"]);
			await reload(api);
			expect(api.wn).toBe(null);
			expect(ownership().getCurrentOwner("wn")?.moduleID).toBe("A");
		});
	});

	it("leaves no entry at a key a skip add left alone, once the module is reloaded by its id", async () => {
		await load(
			{ mode: "off" },
			[
				["A", "five"],
				["B", "zskip", { mode: "skip" }]
			],
			{ api: { collision: { override: true } } }
		);
		expect(api.z).toBe(1);
		expect(
			ownership()
				.getPathHistory("wn")
				.map((entry) => entry.moduleID)
		).toEqual(["A"]);
		await api.slothlet.api.reload("B");
		expect(api.wn).toBe(5);
		expect(
			ownership()
				.getPathHistory("wn")
				.map((entry) => entry.moduleID)
		).toEqual(["A"]);
		await api.slothlet.api.remove("A");
		expect("wn" in api).toBe(false);
	});
});
