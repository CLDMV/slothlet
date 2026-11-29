/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/version-manager-guards.test.vitest.mjs
 *	@Date: 2026-11-28T21:56:25-08:00 (1795931785)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T21:56:25-08:00 (1795931785)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview VersionManager guards a full slothlet instance does not reach, driven on a manager built over a
 * stand-in instance: registration and removal called with missing arguments or unknown paths and tags, a version
 * whose stored metadata was dropped by a sibling sharing its module id, an api tree missing the versioned node, the
 * raw dispatcher proxy's fixed keys and traps (with and without registered versions), a custom inspect that throws,
 * and dispatcher mounts and removals on a stand-in with no bound api or whose removal rejects.
 *
 * @module tests/vitests/suites/versioning/version-manager-guards.test.vitest
 */

import { describe, it, expect, vi } from "vitest";
import { inspect } from "node:util";
import { VersionManager } from "#handlers/version-manager";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";

/**
 * A slothlet stand-in whose api manager records writes.
 * @param {object} [overrides] - Fields replacing the defaults (`api`, `boundApi`, `handlers`).
 * @returns {object} Mock slothlet.
 * @example
 * const s = makeSlothlet({ api: { v1: { auth: {} } } });
 */
function makeSlothlet(overrides = {}) {
	return {
		SlothletError,
		SlothletWarning,
		instanceID: "vm-guards",
		config: { silent: true },
		debug: () => {},
		api: {},
		boundApi: {},
		handlers: {
			apiManager: { setValueAtPath: vi.fn(async () => {}), deletePath: vi.fn(async () => {}) }
		},
		...overrides
	};
}

describe("VersionManager registration arguments", () => {
	it("treats a version registered without an isDefault flag as not the explicit default", async () => {
		const vm = new VersionManager(makeSlothlet());
		await vm.registerVersion("auth", "v1", "m1", {});
		await vm.registerVersion("auth", "v2", "m2", {}, true);
		expect(vm.list("auth").versions.v1.default).toBe(false);
		expect(vm.getDefaultVersion("auth")).toBe("v2");
	});

	it("stores only the injected version and path when no version metadata is given", async () => {
		const vm = new VersionManager(makeSlothlet());
		await vm.registerVersion("auth", "v1", "m1", undefined, true);
		expect(vm.getVersionMetadata("m1")).toEqual({ version: "v1", path: ["auth"] });
	});
});

describe("VersionManager lookups on unknown paths and tags", () => {
	it("reports nothing removed for a path or a tag that was never registered", async () => {
		const vm = new VersionManager(makeSlothlet());
		expect(vm.unregisterVersion("auth", "v1")).toBe(false);
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		expect(vm.unregisterVersion("auth", "v9")).toBe(false);
		// The registered version is untouched.
		expect(vm.getDefaultVersion("auth")).toBe("v1");
	});

	it("has no default version and no versions argument for an unknown path", () => {
		const vm = new VersionManager(makeSlothlet());
		expect(vm.getDefaultVersion("ghost")).toBeNull();
		expect(vm.buildAllVersionsArg("ghost")).toEqual({});
	});
});

describe("VersionManager with a version whose stored metadata is gone", () => {
	/**
	 * Two versions of a path registered under one module id: removing one drops the metadata both shared.
	 * @returns {Promise<VersionManager>} The manager, with `auth@v1` left registered and no metadata stored for it.
	 * @example
	 * const vm = await sharedModuleManager();
	 */
	async function sharedModuleManager() {
		const vm = new VersionManager(makeSlothlet());
		await vm.registerVersion("auth", "v1", "shared", { note: "one" }, true);
		await vm.registerVersion("auth", "v2", "shared", {}, false);
		vm.unregisterVersion("auth", "v2");
		expect(vm.getVersionMetadata("shared")).toBeUndefined();
		return vm;
	}

	it("lists the version with just its version and path as metadata", async () => {
		const vm = await sharedModuleManager();
		expect(vm.list("auth").versions.v1.metadata).toEqual({ version: "v1", path: ["auth"] });
	});

	it("builds an empty version-manager metadata into the dispatcher's versions argument", async () => {
		const vm = await sharedModuleManager();
		expect(vm.buildAllVersionsArg("auth").v1.version.metadata).toEqual({});
	});

	it("writes a metadata patch as the whole metadata, with the injected version and path", async () => {
		const vm = await sharedModuleManager();
		vm.setVersionMetadataByPath("auth", "v1", { stable: true });
		expect(vm.getVersionMetadataByPath("auth", "v1")).toEqual({ stable: true, version: "v1", path: ["auth"] });
	});
});

describe("VersionManager.buildAllVersionsArg against the api tree", () => {
	it("hands the metadata handler nothing when the versioned node is missing from the tree", async () => {
		const getMetadata = vi.fn(() => ({ from: "handler" }));
		const slothlet = makeSlothlet({ api: {} });
		slothlet.handlers.metadata = { getMetadata };
		const vm = new VersionManager(slothlet);
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		expect(vm.buildAllVersionsArg("auth").v1.metadata).toEqual({ from: "handler" });
		expect(getMetadata).toHaveBeenCalledWith(undefined);
	});

	it("walks nothing when the instance has no api yet", async () => {
		const getMetadata = vi.fn(() => undefined);
		const slothlet = makeSlothlet({ api: null });
		slothlet.handlers.metadata = { getMetadata };
		const vm = new VersionManager(slothlet);
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		// A handler answering nothing gives empty user metadata.
		expect(vm.buildAllVersionsArg("auth").v1.metadata).toEqual({});
		expect(getMetadata).toHaveBeenCalledWith(undefined);
	});

	it("gives empty user metadata when the instance has no metadata handler", async () => {
		const vm = new VersionManager(makeSlothlet({ api: { v1: { auth: {} } } }));
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		expect(vm.buildAllVersionsArg("auth").v1.metadata).toEqual({});
	});
});

describe("VersionManager raw dispatcher fixed keys", () => {
	it("answers its fixed framework keys without resolving a version", () => {
		const vm = new VersionManager(makeSlothlet());
		const dispatcher = vm.createDispatcher("api.auth");
		expect(dispatcher.____isVersionDispatcher).toBe(true);
		expect(dispatcher.____materializeOnCreate).toBe(false);
		expect(dispatcher.____displayName).toBe("auth");
		expect(dispatcher.name).toBe("auth");
		expect(dispatcher.length).toBe(0);
		expect(typeof dispatcher.___materialize).toBe("function");
		expect(dispatcher.___materialize()).toBeUndefined();
		// Not a thenable, and an object's constructor.
		expect(dispatcher.then).toBeUndefined();
		expect(dispatcher.constructor).toBe(Object);
	});
});

describe("VersionManager raw dispatcher with versions", () => {
	/**
	 * A manager with `auth@v1` registered over the given api tree, and a dispatcher for `auth`.
	 * @param {object|null} api - The stand-in's api tree.
	 * @returns {Promise<{vm: VersionManager, dispatcher: object}>} The manager and the dispatcher.
	 * @example
	 * const { dispatcher } = await versioned({ v1: { auth: { login: "v1" } } });
	 */
	async function versioned(api) {
		const vm = new VersionManager(makeSlothlet({ api }));
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		return { vm, dispatcher: vm.createDispatcher("auth") };
	}

	it("reports its own marker keys and the versioned node's keys as present", async () => {
		const { dispatcher } = await versioned({ v1: { auth: { login: "v1 login" } } });
		expect("____isVersionDispatcher" in dispatcher).toBe(true);
		expect("login" in dispatcher).toBe(true);
		expect("logout" in dispatcher).toBe(false);
	});

	it("reads a member as undefined and lists no member when the versioned node is missing from the tree", async () => {
		const { dispatcher } = await versioned({});
		expect(dispatcher.login).toBeUndefined();
		const keys = Reflect.ownKeys(dispatcher);
		expect(keys).toContain("____isVersionDispatcher");
		expect(keys).not.toContain("login");
	});

	it("falls back to the path and its versions when the versioned node's custom inspect throws", async () => {
		const node = {
			[inspect.custom]() {
				throw new Error("inspect failed");
			}
		};
		const { dispatcher } = await versioned({ v1: { auth: node } });
		expect(inspect(dispatcher)).toBe(inspect({ path: ["auth"], versions: ["v1"] }));
		const custom = dispatcher[inspect.custom];
		expect(
			custom(0, {}, () => {
				throw new Error("inspect failed");
			})
		).toEqual({ path: ["auth"], versions: ["v1"] });
	});
});

describe("VersionManager raw dispatcher with no versions", () => {
	/**
	 * A dispatcher for a path no version is registered for.
	 * @returns {object} The dispatcher.
	 * @example
	 * const dispatcher = unversioned();
	 */
	function unversioned() {
		const vm = new VersionManager(makeSlothlet({ api: { v1: { ghost: { login: "v1 login" } } } }));
		return vm.createDispatcher("ghost");
	}

	it("throws VERSION_NO_DEFAULT on a member read", () => {
		const dispatcher = unversioned();
		expect(() => dispatcher.login).toThrow("VERSION_NO_DEFAULT");
	});

	it("tags itself as a plain object", () => {
		expect(unversioned()[Symbol.toStringTag]).toBe("Object");
	});

	it("reports no member as present and lists only its own keys", () => {
		const dispatcher = unversioned();
		expect("login" in dispatcher).toBe(false);
		expect(Reflect.ownKeys(dispatcher)).not.toContain("login");
	});

	it("inspects as the path with no versions", () => {
		expect(inspect(unversioned())).toBe(inspect({ path: ["ghost"], versions: [] }));
	});

	it("keeps a defined member on itself", () => {
		const dispatcher = unversioned();
		expect(Reflect.defineProperty(dispatcher, "x", { value: 1, configurable: true, writable: true, enumerable: true })).toBe(true);
		expect(Object.getOwnPropertyDescriptor(dispatcher, "x")).toMatchObject({ value: 1 });
	});

	it("absorbs an assignment", () => {
		const dispatcher = unversioned();
		expect(Reflect.set(dispatcher, "y", 2)).toBe(true);
		expect(Reflect.ownKeys(dispatcher)).not.toContain("y");
	});
});

describe("VersionManager dispatcher mount and removal on a partial instance", () => {
	it("mounts only on the api when the instance has no bound api", async () => {
		const slothlet = makeSlothlet({ boundApi: null });
		const vm = new VersionManager(slothlet);
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		expect(slothlet.handlers.apiManager.setValueAtPath).toHaveBeenCalledTimes(1);
		expect(slothlet.handlers.apiManager.setValueAtPath.mock.calls[0][0]).toBe(slothlet.api);
		expect(vm.hasDispatcher("auth")).toBe(true);
	});

	it("removes from neither tree when the instance has none, and mounts again afterwards", async () => {
		const slothlet = makeSlothlet({ api: null, boundApi: null });
		const vm = new VersionManager(slothlet);
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		expect(slothlet.handlers.apiManager.setValueAtPath).not.toHaveBeenCalled();
		vm.unregisterVersion("auth", "v1");
		await vm.registerVersion("auth", "v2", "m2", {}, true);
		expect(slothlet.handlers.apiManager.deletePath).not.toHaveBeenCalled();
		expect(vm.hasDispatcher("auth")).toBe(true);
	});

	it("carries on past a removal that rejects, and mounts the path's next dispatcher", async () => {
		const deletePath = vi.fn(async () => {
			throw new Error("delete failed");
		});
		const setValueAtPath = vi.fn(async () => {});
		const slothlet = makeSlothlet({ handlers: { apiManager: { setValueAtPath, deletePath } } });
		const vm = new VersionManager(slothlet);
		await vm.registerVersion("auth", "v1", "m1", {}, true);
		vm.unregisterVersion("auth", "v1");
		// The next mount waits on the failed removal, then runs.
		await vm.registerVersion("auth", "v2", "m2", {}, true);
		expect(deletePath).toHaveBeenCalledWith(slothlet.api, ["auth"]);
		expect(deletePath).toHaveBeenCalledWith(slothlet.boundApi, ["auth"]);
		expect(setValueAtPath).toHaveBeenCalledTimes(4);
		expect(vm.hasDispatcher("auth")).toBe(true);
	});
});
