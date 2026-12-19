/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patched_builtins/lib/copies.child.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:00:00-08:00 (1796112000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Child process of the patched-built-ins suite: one instance of this package (copy A), optionally a file
 * of a module of A's replacing `structuredClone`, `Function.prototype.toString` and `Promise.prototype.then` with
 * functions of its own that carry forged symbols, then one instance of a second copy (copy B) loaded after it. Both
 * instances clone a node, read a function node's text and await an async leaf; the probe module of each reads the
 * symbols off the installed members.
 *
 * @description
 * Argument (JSON, argv[2]): `{ copyB, base, probe, mode, runtime, permissions, forge }`. `base` and `probe` are the
 * fixture's `api` folders: neither imports the runtime, so either copy mounts them. Copy B is imported after copy A's
 * instance is up and after any replacement, so it loads over what is installed then. Prints one line starting with
 * `@@PATCHED-BUILTINS-RESULT@@` followed by the JSON result.
 * @module api_test_patched_builtins/lib/copies.child
 */

import { inspect } from "node:util";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MARK = "@@PATCHED-BUILTINS-RESULT@@";
const LOG = Symbol.for("slothlet-test.patched-builtins.planted");
const { copyB, base, probe, mode, runtime, permissions, forge } = JSON.parse(process.argv[2]);

const natives = { clone: globalThis.structuredClone, toString: Function.prototype.toString, then: Promise.prototype.then };
const members = () => ({ clone: globalThis.structuredClone, toString: Function.prototype.toString, then: Promise.prototype.then });

/**
 * Run a check, answering its value or how it threw.
 * @param {function(): *} check - The check.
 * @returns {Promise<{value: *}|{error: string}>} The answer.
 */
async function attempt(check) {
	try {
		return { value: await check() };
	} catch (error) {
		return { error: `${error?.name}: ${error?.message}` };
	}
}

/**
 * One instance of a copy, with the probe module mounted beside the base module.
 * @param {Function} slothlet - The copy's default export.
 * @returns {Promise<object>} The api.
 */
async function mount(slothlet) {
	const api = await slothlet({ base, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	await api.slothlet.api.add("probe", probe, { id: "probe" });
	for (const node of [api.shapes, api.shapes.config, api.shapes.config.nested, api.shapes.named, api.shapes.later, api.probe]) await node;
	return api;
}

/**
 * What one instance's own paths give: a node cloned, a function node's text, an async leaf awaited, and what its probe
 * module reads off the installed members.
 * @param {object} api - The api.
 * @returns {Promise<object>} The answers.
 */
async function answers(api) {
	return {
		clone: await attempt(() => inspect(structuredClone(api.shapes.config), { depth: 5 })),
		source: await attempt(() => Function.prototype.toString.call(api.shapes.named)),
		awaited: await attempt(() => api.shapes.later()),
		markers: await attempt(() => api.probe.markers())
	};
}

const plainModule = await import(`${pathToFileURL(join(base, "shapes.mjs")).href}?plain-twin`);
const plain = {
	clone: inspect(structuredClone(plainModule.config), { depth: 5 }),
	source: natives.toString.call(plainModule.named),
	awaited: await plainModule.later()
};

const result = { plain, forged: null };
let apiA;
let apiB;
try {
	apiA = await mount((await import("@cldmv/slothlet")).default);
	const wrappersA = members();
	result.wrappedByA = {
		clone: wrappersA.clone !== natives.clone,
		toString: wrappersA.toString !== natives.toString,
		then: wrappersA.then !== natives.then
	};
	let forgedMembers = null;
	if (forge) {
		result.forged = await apiA.probe.forge();
		forgedMembers = members();
	}
	apiB = await mount((await import(copyB)).default);
	result.A = await answers(apiA);
	result.B = await answers(apiB);
	await apiA.slothlet.shutdown();
	await apiB.slothlet.shutdown();
	apiA = apiB = null;
	const after = members();
	const expected = forgedMembers ?? natives;
	result.afterShutdown = {
		clone: after.clone === expected.clone,
		toString: after.toString === expected.toString,
		then: after.then === expected.then
	};
	result.planted = Array.isArray(globalThis[LOG]) ? [...new Set(globalThis[LOG])] : [];
} catch (error) {
	result.error = String(error?.stack ?? error);
} finally {
	await apiA?.slothlet?.shutdown?.();
	await apiB?.slothlet?.shutdown?.();
}
process.stdout.write(`${MARK}${JSON.stringify(result)}\n`);
