/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-root-placement-owner-records.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:20:00-08:00 (1798431600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2281 — a function a module places on the api root runs as that module: the node the placement builds
 * carries the module's identity, so what the host runs of it later runs as the module, whoever calls it. A function
 * the app writes on the instance afterwards runs as the app, while the members the instance held when it was placed
 * still run as the module that placed it.
 *
 * @description
 * Fixture `api_test_2281_handed_plant` (with the added modules `api_test_2281_handed_plant_guest` and
 * `api_test_2281_handed_plant_victim`). The root module defines on `self` and assigns through the handed api; the
 * module "guest" places functions and class instances by handed assignment, handed definition, definition on `self`,
 * and inside a full-isolation run; the host refuses an assignment over a read-only member, deletes and puts its own,
 * and removes "guest". A class instance a module places adopts the module for its methods, so the method's write to
 * another module's data is refused (#2281); a member a module assigns on `self` carries its metadata tag and its
 * `leaves()` kind; a routine a module assigns on `self` after it loaded runs at shutdown.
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
 * @param {object} [extra] - Further options for the boot, spread in last.
 * @returns {Promise<object>} The instance.
 */
async function boot(config, permissions, extra) {
	const api = await slothlet({
		base: path.join(ROOT, "api_test_2281_handed_plant/api"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(permissions ? { permissions } : {}),
		...extra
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
	it("a refused assignment over a read-only member makes no one an owner, by the handed api", async () => {
		const api = await boot(config);
		Object.defineProperty(api, "ro", { value: 1, writable: false, configurable: false, enumerable: true });
		await settle(() => api.guest.x.putRefused(api));
		expect([...api.slothlet.owner.get("ro")]).toEqual([baseID(api)]);
		await api.slothlet.shutdown();
	});

	it("the root module's definition on self is its own after a full reload, and reads", async () => {
		const api = await boot(config, DENY);
		await api.root.defineM();
		await api.root.defineFn();
		await api.slothlet.reload();
		expect(await settle(() => api.root.readM())).toBe(1);
		expect(await settle(() => api.fn?.())).toBe("root");
		await api.slothlet.shutdown();
	});

	it("a delete of the root module's definition leaves it no one's", async () => {
		const api = await boot(config, DENY);
		await api.root.defineM();
		delete api.m;
		expect(api.slothlet.owner.get("m")).toBeNull();
		await api.slothlet.shutdown();
	});

	it.each([
		["the handed assignment", (api) => api.guest.x.putInstance(api)],
		["the handed definition", (api) => api.guest.x.defineInstance(api)],
		["the definition on self", (api) => api.guest.x.defineInstanceSelf()]
	])(
		"a class instance %s places runs as the module: its method's write to another module's data is refused (#2281)",
		async (name, place) => {
			const api = await boot(config);
			await place(api);
			await api.slothlet.permissions.control.mode("on");
			expect(await settle(() => api.m.hit())).toBe("LOOSE_SET_NOT_OWNED");
			expect(api.victim.v.flag).toBe("clean");
			expect(api.slothlet.node(api.m.hit)?.module).toBe("guest");
			await api.slothlet.shutdown();
		}
	);

	it.each([
		["the handed assignment", (api) => api.guest.x.putInstance(api)],
		["the handed definition", (api) => api.guest.x.defineInstance(api)],
		["the definition on self", (api) => api.guest.x.defineInstanceSelf()]
	])(
		"a function the app writes on the instance %s places runs as the app, and the instance's own method still runs as the module (#2281)",
		async (name, place) => {
			const api = await boot(config);
			await place(api);
			api.m.extra = () => {
				api.victim.v.flag = "host";
				return "WROTE";
			};
			await api.slothlet.permissions.control.mode("on");
			expect(await settle(() => api.m.extra())).toBe("WROTE");
			expect(api.victim.v.flag).toBe("host");
			expect(api.slothlet.owner.get("m.extra").has(baseID(api))).toBe(true);
			expect(await settle(() => api.m.hit())).toBe("LOOSE_SET_NOT_OWNED");
			expect(api.slothlet.node(api.m.hit)?.module).toBe("guest");
			await api.slothlet.shutdown();
		}
	);

	it("a class instance the module placed through the handed api still runs as the module after a full reload (#2281)", async () => {
		const api = await boot(config);
		await api.guest.x.putInstance(api);
		await api.slothlet.reload();
		await api.slothlet.permissions.control.mode("on");
		expect(await settle(() => api.m.hit())).toBe("LOOSE_SET_NOT_OWNED");
		expect(api.victim.v.flag).toBe("clean");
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
		["the definition on self", (api) => api.guest.x.defineSelf(), "mself"]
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

	it("the member the assignment on self places keeps the module's entry when the host deletes it", async () => {
		const api = await boot(config);
		await api.guest.x.putSelf();
		delete api.m;
		expect([...api.slothlet.owner.get("m")]).toEqual(["guest"]);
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

	it("a member a module assigns on self takes the module's metadata, by a function and by an object", async () => {
		const api = await boot(config);
		await api.guest.x.putJobSelf();
		await api.guest.x.putObjSelf();
		api.slothlet.metadata.set(api.job, "tag", 1);
		expect(await api.slothlet.metadata.get(api.job)).toEqual({ tag: 1 });
		api.slothlet.metadata.set(api.obj, "tag", 1);
		expect(await api.slothlet.metadata.get(api.obj)).toEqual({ tag: 1 });
		await api.slothlet.shutdown();
	});

	it("leaves lists a function a module assigns on self as a function, for a guest and for the root module", async () => {
		const api = await boot(config);
		await api.guest.x.putJobSelf();
		await api.root.putRjobSelf();
		const guestLeaves = await api.slothlet.api.leaves("guest", { details: true });
		expect(guestLeaves.find((leaf) => leaf.path.join(".") === "job")?.kind).toBe("function");
		const rootLeaves = await api.slothlet.api.leaves(baseID(api), { details: true });
		expect(rootLeaves.find((leaf) => leaf.path.join(".") === "rjob")?.kind).toBe("function");
		await api.slothlet.shutdown();
	});

	it("a Proxy a module assigns on self is its own, and goes with the module", async () => {
		const api = await boot(config);
		await api.guest.x.putProxySelf();
		expect([...api.slothlet.owner.get("p")]).toEqual(["guest"]);
		await api.slothlet.api.remove("guest");
		expect(await settle(() => api.p?.v)).toBeUndefined();
		await api.slothlet.shutdown();
	});

	it("the root module reads the Proxy it defines on self under the deny policy", async () => {
		const api = await boot(config, DENY);
		await api.root.putProxySelf();
		expect(await api.root.readProxy()).toBe(7);
		await api.slothlet.shutdown();
	});

	it.each([
		["the handed assignment", (api) => api.guest.x.putHanded(api)],
		["the handed definition over it", (api) => api.guest.x.defineHandedOver(api)],
		["the definition on self over it", (api) => api.guest.x.defineSelfOver()]
	])(
		"a module that replaces a host member by %s records no owner of its own: the host's entry stands until the member is deleted",
		async (name, place) => {
			const api = await boot(config);
			api.m = 3;
			await place(api);
			delete api.m;
			expect(api.slothlet.owner.get("m")).toBeNull();
			await api.slothlet.shutdown();
		}
	);

	it("a module that replaces a host member by the assignment on self becomes its owner beside the host's", async () => {
		const api = await boot(config);
		api.m = 3;
		await api.guest.x.putSelf();
		expect([...api.slothlet.owner.get("m")]).toEqual([baseID(api), "guest"]);
		delete api.m;
		expect([...api.slothlet.owner.get("m")]).toEqual([baseID(api), "guest"]);
		await api.slothlet.shutdown();
	});

	it("an assignment on self inside a full-isolation run leaves the instance answering nothing", async () => {
		const api = await boot(config);
		await api.slothlet.context.run({}, () => api.guest.x.putSelfRun());
		expect(api.mset).toBeUndefined();
		await api.slothlet.shutdown();
	});

	it("an assignment through a member the host holds as an accessor records no owner of its own by the handed api", async () => {
		const api = await boot(config);
		let held;
		Object.defineProperty(api, "acc", {
			get: () => held,
			set: (value) => {
				held = value;
			},
			enumerable: true,
			configurable: true
		});
		await api.guest.x.putAccessorHanded(api);
		expect([...api.slothlet.owner.get("acc")]).toEqual([baseID(api)]);
		await api.slothlet.shutdown();
	});

	it("a routine the root module assigns on self after it loaded runs at shutdown", async () => {
		const api = await boot(config, undefined, { routines: { entries: ["sweep:shutdown"] } });
		await api.root.putSweepSelf();
		await api.slothlet.shutdown();
		expect(globalThis.__sweep2281Ran).toBe(true);
		delete globalThis.__sweep2281Ran;
	});
});
