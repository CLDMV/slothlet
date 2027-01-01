/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/api-instance.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:03-08:00 (1798825383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A shared instance builder for suites that layer per-test overrides on one base config.
 * @module tests/vitests/setup/api-instance
 */

import slothlet from "@cldmv/slothlet";
import path, { join } from "node:path";
import { TEST_DIRS } from "./vitest-helper.mjs";

/**
 * Build an instance from a base config with per-test overrides layered on top.
 * @param {object} baseConfig - The suite's base configuration.
 * @param {object} [overrides] - What this instance changes from the base.
 * @returns {Promise<object>} The instance.
 */
export async function createApiInstance(baseConfig, overrides = {}) {
	return slothlet({ ...baseConfig, ...overrides });
}

/**
 * An instance builder that defaults a config's permission provenance off.
 * @param {object} config - The instance configuration.
 * @returns {Promise<object>} The instance.
 */
export const slothletShim = (config) =>
	slothlet(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

/**
 * Build an eager async instance over the shared api_test fixture root.
 * @param {object} [extra] - Extra config keys layered on top.
 * @returns {Promise<object>} The instance.
 */
export async function makeApi(extra = {}) {
	return slothlet({ mode: "eager", runtime: "async", base: TEST_DIRS.API_TEST, ...extra });
}

/**
 * Build an eager async instance with the hook system on, over the shared api_test fixture root.
 * @param {object} [extra] - Extra config keys layered on top.
 * @returns {Promise<object>} The instance.
 */
export async function makeHookedApi(extra = {}) {
	return slothlet({
		mode: "eager",
		runtime: "async",
		hook: { enabled: true },
		base: TEST_DIRS.API_TEST,
		...extra
	});
}

/**
 * Build a lazy async instance with the hook system on, over the shared api_test fixture root.
 * @returns {Promise<object>} The instance.
 */
export async function makeLazyApi() {
	return slothlet({
		mode: "lazy",
		runtime: "async",
		hook: { enabled: true },
		base: TEST_DIRS.API_TEST
	});
}

/**
 * A config whose level answers 1 through a getter.
 * @returns {object} The config.
 */
export function plainConf() {
	return {
		get level() {
			return 1;
		}
	};
}

/**
 * Build a suite's loader over one base fixture root: eager or lazy, async or live, permissions on or off.
 * @param {string} base - The suite's fixture root.
 * @returns {(mode: string, runtime: string, permissions?: boolean) => Promise<object>} The loader.
 */
export function makeLoader(base) {
	return async function load(mode, runtime, permissions = false) {
		const api = await slothlet({
			base,
			mode,
			runtime,
			silent: true,
			...(permissions ? { permissions: { mode: "on" } } : {})
		});
		await api.holder;
		await api.probe;
		return api;
	};
}

/**
 * Build a suite's mounter over one root: mounts host plus a victim module.
 * @param {string} root - The suite's fixture root.
 * @returns {(config: object) => Promise<object>} The mounter.
 */
export function makeMounter(root) {
	return async function mount(config) {
		const loaded = await slothlet({ base: join(root, "host"), silent: true, ...config });
		await loaded.slothlet.api.add("victim", join(root, "victim"), { id: "victim" });
		await loaded.victim;
		return loaded;
	};
}

/**
 * Build a suite's loader over one fixture root: mounts base, ns and user, then resets the user.
 * @param {string} fixture - The suite's fixture root.
 * @returns {(config: object, permissions?: object) => Promise<object>} The loader.
 */
export function makeFixtureLoader(fixture) {
	return async function load(config, permissions = {}) {
		const api = await slothlet({ ...config, base: path.join(fixture, "base"), silent: true, permissions });
		await api.slothlet.api.add("ns", path.join(fixture, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(fixture, "user"), { id: "user" });
		await api.user.reset();
		return api;
	};
}

/**
 * Build a suite's mounter over one fixture root: host plus owner and reader modules.
 * @param {string} fixture - The suite's fixture root.
 * @returns {(options?: object) => Promise<object>} The mounter.
 */
export function makeOwnerReaderMounter(fixture) {
	return async function mount(options) {
		const api = await slothlet({ base: join(fixture, "host"), silent: true, ...options });
		await api.slothlet.api.add("owner", join(fixture, "owner"), { id: "owner" });
		await api.slothlet.api.add("reader", join(fixture, "reader"), { id: "reader" });
		await api.owner;
		await api.reader;
		return api;
	};
}

/**
 * Build a suite's mounter over one fixture root whose paths come from a part resolver.
 * @param {string} fixture - The suite's fixture root.
 * @param {(...parts: string[]) => string} apiPart - The suite's part resolver.
 * @returns {(options?: object) => Promise<object>} The mounter.
 */
export function makeApiPartMounter(fixture, apiPart) {
	return async function mount(options) {
		const api = await slothlet({ base: apiPart(fixture), silent: true, ...options });
		await api.slothlet.api.add("owner", apiPart(fixture, "owner"), { id: "owner" });
		await api.slothlet.api.add("reader", apiPart(fixture, "reader"), { id: "reader" });
		await api.owner;
		await api.reader;
		return api;
	};
}

/**
 * Build a suite's instance maker over one base: eager or lazy, async or live, with a permissions preset.
 * @param {string} base - The suite's fixture root.
 * @returns {({ runtime: string, mode: string, permissions: string }) => Promise<object>} The maker.
 */
export function makePermsApi(base) {
	return function make({ runtime, mode, permissions }) {
		const perms =
			permissions === "omitted"
				? {}
				: permissions === "disabled"
					? { permissions: { mode: "disabled" } }
					: { permissions: { mode: permissions, policy: "allow", rules: [] } };
		return slothlet({ base, runtime, mode, silent: true, ...perms });
	};
}

/**
 * Build a suite's booter over one base and one targets fixture: hooks on, svc mounted.
 * @param {string} base - The suite's fixture root.
 * @param {string} targets - The svc module's path.
 * @returns {(config: object) => Promise<object>} The booter.
 */
export function makeBooter(base, targets) {
	return async function boot(config) {
		const api = await slothlet({ ...config, base, hook: { enabled: true } });
		await api.slothlet.api.add("svc", targets);
		return api;
	};
}
