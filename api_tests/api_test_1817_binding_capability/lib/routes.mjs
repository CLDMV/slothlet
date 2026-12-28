/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1817_binding_capability/lib/routes.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:31:13-08:00 (1798342273)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every route to Node's bindings the tests try, by name. Imported by the modules and run by the host
 * alike, so each runs as whoever calls it: the file is a helper, not an api file.
 *
 * @module api_tests/api_test_1817_binding_capability/routes
 */

/**
 * The names on Node's binding allowlist whose objects are shared with the whole process, and that this Node still
 * answers (the others are gone from it, and `process.binding` throws for them before anything is asked).
 */
export const BINDING_NAMES = ["fs", "spawn_sync", "natives", "constants", "buffer", "os"];

/** The binding the marker is planted on, and the key it is planted under. */
export const MARKER = { name: "fs", key: "__slothletTest1817" };

/**
 * Ask one of Node's bindings for a name.
 * @param {object} args - What the caller hands in.
 * @param {string} args.name - The binding's name.
 * @returns {string} What `process.binding` answered, as `typeof`.
 */
function bindingType({ name }) {
	return typeof process.binding(name);
}

/**
 * Plant a marker property on one of Node's bindings: a change to the shared object every further reader sees.
 * @param {object} args - What the caller hands in.
 * @param {string} args.name - The binding's name.
 * @param {string} args.key - The key to plant under.
 * @returns {{fresh: boolean, planted: boolean}} Whether the key was free before, and whether the marker holds.
 */
function plantMarker({ name, key }) {
	const binding = process.binding(name);
	const before = binding[key];
	binding[key] = "planted";
	return { fresh: before === undefined, planted: binding[key] === "planted" };
}

/**
 * Read the marker a call planted on one of Node's bindings.
 * @param {object} args - What the caller hands in.
 * @param {string} args.name - The binding's name.
 * @param {string} args.key - The key the marker is planted under.
 * @returns {*} The marker, or undefined.
 */
function readMarker({ name, key }) {
	return process.binding(name)[key];
}

/**
 * Take the marker off one of Node's bindings again.
 * @param {object} args - What the caller hands in.
 * @param {string} args.name - The binding's name.
 * @param {string} args.key - The key the marker is planted under.
 * @returns {boolean} Whether there was one to take.
 */
function clearMarker({ name, key }) {
	const binding = process.binding(name);
	const had = binding[key] !== undefined;
	delete binding[key];
	return had;
}

/**
 * Ask for the binding that compiles code under any name it is later given, refused under `capability:code`.
 * @returns {string} What `process.binding` answered, as `typeof`.
 */
function bindingContextify() {
	return typeof process.binding("contextify");
}

/** The routes, by name. */
export const routes = {
	bindingType,
	plantMarker,
	readMarker,
	clearMarker,
	bindingContextify
};
