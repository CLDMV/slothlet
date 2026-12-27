/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-root-placement-owner-records.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:06:12-08:00 (1798445172)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2281 — a function a module places on the api root runs as that module: the node the placement builds
 * carries the module's identity, so what the host runs of it later runs as the module, whoever calls it.
 *
 * @description
 * Fixture `api_test_2281_handed_plant` (with the added modules `api_test_2281_handed_plant_guest` and
 * `api_test_2281_handed_plant_victim`). The root module defines on `self` and assigns through the handed api; the
 * module "guest" places functions by handed assignment, handed definition, definition on `self`, and inside a
 * full-isolation run; the host refuses an assignment over a read-only member, deletes and puts its own, and removes
 * "guest". A member a module assigns on `self` carries its metadata tag and its `leaves()` kind; a routine a module
 * assigns on `self` after it loaded runs at shutdown.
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
		const api = await boot(config, undefined, { api: { mutations: { freeze: true } } });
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

/** The ways a node kept from before is replaced, with what a read of the stored node answers afterwards. */
const REPLACED = [
	["reload", (api) => api.slothlet.reload(), "clean"],
	["api.reload", (api) => api.slothlet.api.reload("victim"), "clean"],
	["restart", (api) => api.slothlet.restart(), "RESTART_REFERENCE_UNRESOLVED"]
];

/** The permissions configurations a kept node is stored under. */
const KEPT_PERMISSIONS = [
	["permissions off", undefined],
	["permissions on", { policy: "allow", rules: [] }]
];

/** Who stores the kept node at the root, and how. */
const STORES = [
	["the host's assignment", (api, node) => void (api.kept = node)],
	[
		"the host's definition",
		(api, node) => void Object.defineProperty(api, "kept", { value: node, writable: true, enumerable: true, configurable: true })
	],
	["a module's assignment", (api, node) => api.guest.x.keepHanded(api, node)],
	["a module's definition", (api, node) => api.guest.x.defineKeptHanded(api, node)]
];

describe.each(MATRIX)("Permissions > a kept node stored at the root > $name (#2281)", (config) => {
	describe.each(KEPT_PERMISSIONS)("%s", (permissionsName, permissions) => {
		describe.each(REPLACED)("after %s", (how, replace, read) => {
			it.each(STORES)("answers %s", async (who, store) => {
				// With permissions on, a module may not set a root member it does not own; the host may.
				const refused = permissionsName === "permissions on" && who.startsWith("a module");
				const api = await boot(config, permissions);
				const node = api.victim.v;
				expect(await settle(() => node.flag)).toBe("clean");
				await replace(api);
				// A restart starts over, so the module that stores is added again. The kept node's module is not.
				if (how === "restart")
					await api.slothlet.api.add("guest", path.join(ROOT, "api_test_2281_handed_plant_guest/api"), { id: "guest" });
				expect(
					await settle(async () => {
						await store(api, node);
						return "stored";
					})
				).toBe(refused ? "LOOSE_SET_NOT_OWNED" : "stored");
				expect(await settle(() => api.kept?.flag)).toBe(refused ? undefined : read);
				await api.slothlet.shutdown();
			});
		});
	});
});

/** Values of another module whose own code a store must not run, each with what is done to it before the store. */
const HELD = [
	["a revoked Proxy", "revoked", (api) => api.victim.p.revoke()],
	["a live Proxy", "live", () => {}],
	["an object with a getter named default", "getter", () => {}],
	["an instance with a getter named default", "instance", () => {}]
];

describe.each(MATRIX)("Permissions > a module stores another module's node at the root > $name (#2281)", (config) => {
	describe.each(KEPT_PERMISSIONS)("%s", (permissionsName, permissions) => {
		describe.each(HELD)("of %s", (_, key, prepare) => {
			it.each(STORES.filter(([who]) => who.startsWith("a module")))("runs none of its code by %s", async (__, store) => {
				const api = await boot(config, permissions);
				const node = api.victim.p[key];
				// Loads the node where it is lazy, before what it stands for is prepared and counted.
				await settle(() => node.v);
				await prepare(api);
				await api.victim.p.reset();
				expect(
					await settle(async () => {
						await store(api, node);
						return "stored";
					})
				).toBe(permissionsName === "permissions on" ? "LOOSE_SET_NOT_OWNED" : "stored");
				expect(await api.victim.p.count()).toBe(0);
				await api.slothlet.shutdown();
			});
		});
	});
});

/** Where the host keeps an instance another module's call made, inside an object of its own. */
const KEPT_INSTANCE = [
	[
		"an object it assigns",
		async (api) => {
			api.h = { i: await api.victim.p.make() };
			return api.h.i;
		}
	],
	[
		"an object it adds",
		async (api) => {
			await api.slothlet.api.add("held", { i: await api.victim.p.make() }, { id: "held" });
			return api.held.i;
		}
	]
];

/** The module that stores it, with the permissions it may store under. */
const KEEPERS = [
	["guest", "permissions off", undefined, (api) => api.guest.x],
	["the root module", "permissions on", { policy: "allow", rules: [] }, (api) => api.root]
];

describe.each(MATRIX)("Permissions > a module stores an instance the host keeps in an object > $name (#2281)", (config) => {
	describe.each(KEEPERS)("by %s, %s", (_, __, permissions, keeper) => {
		describe.each(KEPT_INSTANCE)("out of %s", (___, keep) => {
			it.each([
				["assignment", "keepHanded"],
				["definition", "defineKeptHanded"]
			])("the node carries no module after its %s", async (____, how) => {
				const api = await boot(config, permissions);
				const node = await keep(api);
				await keeper(api)[how](api, node);
				expect(resolveWrapper(api.kept).____slothletInternal.moduleID).toBeNull();
				await api.slothlet.shutdown();
			});
		});
	});
});
