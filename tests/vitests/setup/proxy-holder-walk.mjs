/**
 * @fileoverview Loads the `api_test_proxy_holder_walk` fixture for the tests of what a reader is answered who walks a
 * module's own Proxy, a run's copy of a built-in, or a node it only described.
 * @module tests/vitests/setup/proxy-holder-walk
 */

import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_proxy_holder_walk");

/**
 * Load the fixture under rules for `user`.
 * @param {object} config - The matrix configuration.
 * @param {string[]} [denied=[]] - The targets `user` is denied.
 * @param {string[]} [granted=[]] - The targets `user` is allowed.
 * @returns {Promise<object>} The composed api.
 */
export async function loadHolders(config, denied = [], granted = []) {
	const rule = (effect) => (target) => ({ caller: "user.**", target, effect });
	const permissions = { mode: "on", policy: "allow", rules: [...granted.map(rule("allow")), ...denied.map(rule("deny"))] };
	const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
	for (const name of ["own", "bi", "st", "user", "other"]) await api.slothlet.api.add(name, path.join(FIXTURE, name), { id: name });
	return api;
}
