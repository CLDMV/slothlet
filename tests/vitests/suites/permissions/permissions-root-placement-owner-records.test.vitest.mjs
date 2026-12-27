/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-root-placement-owner-records.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:59:12-08:00 (1798408752)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2281 — the owner a root placement records stands once the write stands, and is the writing module's
 * only for a write that creates the member. The node a placement builds records no owner of its own, so a refused
 * write makes no one an owner, a definition a module makes on `self` is recorded as its creator's (what a reload and
 * a later delete read), and a member the host puts on stays the host's when the placing module is removed.
 *
 * @description
 * Fixture `api_test_2281_handed_plant` (with the added modules `api_test_2281_handed_plant_guest` and
 * `api_test_2281_handed_plant_victim`). The root module defines on `self` and assigns through the handed api; the
 * module "guest" places by handed assignment, handed definition, definition on `self`, and inside a full-isolation
 * run; the host refuses an assignment over a read-only member, deletes and puts its own, and removes "guest".
 *
 * @module tests/vitests/suites/permissions/permissions-root-placement-owner-records
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests");

/** The permissions configuration the definition rows run under: a deny policy that reads an unowned member refuses. */
const DENY = { policy: "deny", owner: true, rules: [] };

const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MATRIX.push({ name: `${mode}/${runtime}`, mode, runtime });

/**
 * Boot an instance of the fixture with the added modules.
 * @param {{mode: string, runtime: string}} config - The configuration.
 * @param {object} [permissions] - The permissions configuration, when the row runs with the system on.
 * @returns {Promise<object>} The instance.
 */
async function boot(config, permissions) {
	const api = await slothlet({
		base: path.join(ROOT, "api_test_2281_handed_plant/api"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	await api.slothlet.api.add("victim", path.join(ROOT, "api_test_2281_handed_plant_victim/api"), { id: "victim" });
	await api.slothlet.api.add("guest", path.join(ROOT, "api_test_2281_handed_plant_guest/api"), { id: "guest" });
	return api;
}

/**
 * Call code from the host, reporting a refusal by its code.
 * @param {Function} fn - The code.
 * @returns {Promise<*>} What it returned, or the code of what it threw.
 */
const settle = async (fn) => {
	try {
		return await fn();
	} catch (e) {
		return e?.code ?? String(e?.message ?? e);
	}
};

/**
 * The base module's id, as the owner records carry it.
 * @param {object} api - The instance.
 * @returns {string|undefined} The id.
 */
const baseID = (api) => resolveWrapper(api.root)?.____slothletInternal?.moduleID;

describe.each(MATRIX)("Permissions > the owner a root placement records > $name (#2281)", (config) => {
	it("a refused assignment over a read-only member makes no one an owner, by the handed api and by self", async () => {
		const api = await boot(config);
		Object.defineProperty(api, "ro", { value: 1, writable: false, configurable: false, enumerable: true });
		await settle(() => api.guest.x.putRefused(api));
		expect([...api.slothlet.owner.get("ro")]).toEqual([baseID(api)]);
		await settle(() => api.guest.x.putSelfRefused());
		expect([...api.slothlet.owner.get("ro")]).toEqual([baseID(api)]);
		await api.slothlet.shutdown();
	});

	it("the root module's definition on self is its own after a full reload, and reads", async () => {
		const api = await boot(config, DENY);
		await api.root.defineM();
		await api.root.defineFn();
		await api.slothlet.reload();
		expect(await settle(() => api.root.readM())).toBe(1);
		await api.slothlet.shutdown();
	});

	it("the root module's assignment through the handed api is its own after a full reload, and reads", async () => {
		const api = await boot(config, DENY);
		await api.root.assignM(api);
		await api.slothlet.reload();
		expect(await settle(() => api.root.readM())).toBe(1);
		await api.slothlet.shutdown();
	});

	it("a delete of the root module's definition leaves it no one's", async () => {
		const api = await boot(config, DENY);
		await api.root.defineM();
		delete api.m;
		expect(api.slothlet.owner.get("m")).toBeNull();
		await api.slothlet.shutdown();
	});

	it("what the root module's object definition holds is the root module's", async () => {
		const api = await boot(config, DENY);
		await api.root.defineM();
		expect(api.slothlet.owner.get("m.in").has(baseID(api))).toBe(true);
		await api.slothlet.shutdown();
	});

	it.each([
		["the handed assignment", (api) => api.guest.x.putHanded(api), "m"],
		["the handed definition", (api) => api.guest.x.defineHanded(api), "mdef"],
		["the definition on self", (api) => api.guest.x.defineSelf(), "mself"],
		["the assignment on self", (api) => api.guest.x.putSelf(), "m"]
	])("a member %s places belongs to the host's own function once the host has put it there", async (name, place, key) => {
		const api = await boot(config);
		await place(api);
		delete api[key];
		api[key] = () => "host";
		expect(api.slothlet.owner.get(key).has(baseID(api))).toBe(true);
		await api.slothlet.api.remove("guest");
		expect(await settle(() => api[key]?.())).toBe("host");
		await api.slothlet.shutdown();
	});

	it("a definition on self inside a full-isolation run leaves the instance no owner, and the host's own function stays", async () => {
		const api = await boot(config);
		await api.slothlet.context.run({}, () => api.guest.x.defineSelfRun());
		expect(api.mrun).toBeUndefined();
		expect(api.slothlet.owner.get("mrun")).toBeNull();
		api.mrun = () => "host";
		await api.slothlet.api.remove("guest");
		expect(await settle(() => api.mrun?.())).toBe("host");
		await api.slothlet.shutdown();
	});
});
