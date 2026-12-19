/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-view-frozen-descriptor.test.vitest.mjs
 *	@Date: 2026-12-18T13:05:52-08:00 (1797627952)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T02:16:38-08:00 (1797675398)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The descriptor a run's view gives of a member of a node the host closed (frozen, sealed, made
 * non-extensible, or given a non-configurable member) is the one a plain object closed the same way gives.
 *
 * @description
 * Every expected value is what plain JavaScript answers on a twin object built and closed the same way. Rows cover data
 * members and a function leaf, full and partial isolation, and a run nested in a run. Eager and lazy; async and live.
 *
 * Fixture (written at run time): `api/user/user.mjs` exports the functions `heir` and `other`, `api/data/data.mjs`
 * exports the object `box`, `api/fnode/fnode.mjs` default-exports a function and exports `a` (a callable node).
 * @module tests/vitests/suites/context/run-view-frozen-descriptor
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-view-frozen-descriptor");
const BASE = path.join(ROOT, "api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "user"), { recursive: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "fnode"), { recursive: true });
	writeFileSync(path.join(BASE, "fnode", "fnode.mjs"), "export default function fnode() {}\nexport const a = 1;\n");
	writeFileSync(path.join(BASE, "user", "user.mjs"), "export function heir() {}\nexport function other() {}\n");
	writeFileSync(path.join(BASE, "data", "data.mjs"), "export const box = { count: 1, label: 'x', run() {} };\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * How the host closes an object.
 * @type {Object<string, function(object): void>}
 */
const CLOSERS = {
	freeze: (object) => Object.freeze(object),
	seal: (object) => Object.seal(object),
	"preventExtensions with a fixed member": (object) => {
		const key = Object.keys(object)[0];
		Object.defineProperty(object, key, { configurable: false });
		Object.preventExtensions(object);
	},
	preventExtensions: (object) => Object.preventExtensions(object)
};

/**
 * What a descriptor says, with a value reduced to its type.
 * @param {PropertyDescriptor|undefined} descriptor - The descriptor.
 * @returns {object|undefined} The shape.
 */
function shape(descriptor) {
	if (descriptor === undefined) return undefined;
	const { value, ...rest } = descriptor;
	return "value" in descriptor ? { ...rest, valueType: typeof value } : rest;
}

/**
 * Read every member's descriptor of an object.
 * @param {object} object - The object.
 * @param {string[]} keys - The members.
 * @returns {object} The shapes by member.
 */
function shapes(object, keys) {
	return Object.fromEntries(keys.map((key) => [key, shape(Object.getOwnPropertyDescriptor(object, key))]));
}

/**
 * Boot the fixture, load the nodes the host closes.
 * @param {object} config - The mode and the runtime.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }) {
	const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
	instances.push(api);
	await api.user;
	await api.user.heir;
	await api.user.other;
	await api.data.box;
	await api.fnode;
	return api;
}

/**
 * A callable node the host only sealed or kept from growing reports its length and name as writable and, kept from
 * growing, its prototype as configurable, where a plain function does not (#1634). That is the host's own answer, so
 * only the host's row leaves those attributes out when it compares against the plain twin; a run's view is compared
 * against the host (partial isolation) or the plain twin (full isolation) with every attribute. A sealed host's
 * prototype is non-configurable, as on the twin, so that attribute stays compared there.
 * @param {string} name - The node.
 * @param {string} closer - How the host closed it.
 * @param {object} seen - The shapes by member.
 * @returns {object} The shapes to compare.
 */
function hostComparable(name, closer, seen) {
	if (name !== "fnode" || closer === "freeze") return seen;
	const kept = { ...seen };
	for (const key of ["length", "name"]) kept[key] = { ...kept[key], writable: undefined };
	if (closer !== "seal") kept.prototype = { ...kept.prototype, configurable: undefined };
	return kept;
}

/**
 * What a full-isolation view should answer: the plain twin's shapes. A sealed callable node's length and name are the
 * one place the view still mirrors the host (writable true) rather than a plain function (#1634), so those two take the
 * host's answer, and the row fails when the view stops mirroring it.
 * @param {string} name - The node.
 * @param {string} closer - How the host closed it.
 * @param {object} twin - The twin's shapes.
 * @param {object} host - The host's shapes.
 * @returns {object} The shapes the view must give.
 */
function fullExpected(name, closer, twin, host) {
	if (name !== "fnode" || closer !== "seal") return twin;
	return { ...twin, length: host.length, name: host.name };
}

const TWINS = {
	user: () => ({ heir() {}, other() {} }),
	box: () => ({ count: 1, label: "x", run() {} }),
	fnode: () => {
		function fnode() {}
		fnode.a = 1;
		return fnode;
	}
};
const NODES = {
	user: { keys: ["heir", "other"], at: (root) => root.user },
	box: { keys: ["count", "label", "run"], at: (root) => root.data.box },
	fnode: { keys: ["length", "name", "prototype", "a"], at: (root) => root.fnode }
};

describe.each(CONFIGS)("a run's view of a closed node ($mode, $runtime)", (config) => {
	describe.each(Object.keys(CLOSERS))("%s", (closer) => {
		describe.each(Object.keys(NODES))("node %s", (name) => {
			const { keys, at } = NODES[name];
			const expected = () => {
				const twin = TWINS[name]();
				CLOSERS[closer](twin);
				return shapes(twin, keys);
			};

			it.each(["full", "partial"])("describes each member as the plain object does, isolation %s", async (isolation) => {
				const api = await boot(config);
				CLOSERS[closer](at(api));
				const host = shapes(at(api), keys);
				const seen = await api.slothlet.context.scope({
					context: {},
					isolation,
					self: true,
					fn: (view) => shapes(at(view), keys)
				});
				// Partial isolation mirrors the host (#1634 covers where the host differs from a plain object); full gives the plain answer.
				expect(seen).toEqual(isolation === "partial" ? host : fullExpected(name, closer, expected(), host));
				expect(hostComparable(name, closer, host)).toEqual(hostComparable(name, closer, expected()));
			});

			it("describes each member as the plain object does in a run nested in a run", async () => {
				const api = await boot(config);
				CLOSERS[closer](at(api));
				const host = shapes(at(api), keys);
				const seen = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					self: true,
					fn: (view) =>
						api.slothlet.context.scope({
							context: {},
							isolation: "full",
							self: true,
							fn: (inner) => ({
								outer: shapes(at(view), keys),
								inner: shapes(at(inner), keys)
							})
						})
				});
				const want = fullExpected(name, closer, expected(), host);
				expect(seen).toEqual({ outer: want, inner: want });
			});

			it("answers Object.isFrozen, isSealed and isExtensible as the plain object does", async () => {
				const api = await boot(config);
				CLOSERS[closer](at(api));
				const twin = TWINS[name]();
				CLOSERS[closer](twin);
				const seen = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					self: true,
					fn: (view) => [Object.isFrozen(at(view)), Object.isSealed(at(view)), Object.isExtensible(at(view))]
				});
				expect(seen).toEqual([Object.isFrozen(twin), Object.isSealed(twin), Object.isExtensible(twin)]);
			});
		});
	});
});
