/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/accessor-fixed-refusal-off.test.vitest.mjs
 *	@Date: 2026-12-21T13:51:42-08:00 (1797889902)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T20:50:42-08:00 (1798865442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In every permission mode, a definition on a node that supplies a getter or a setter and
 * also sets `configurable: false` is refused (`PERMISSION_MEMBER_FIXED_ACCESSOR`), because the language would require
 * the node to hand out those very functions, unchecked. Defining the accessor first and then fixing it keeps its
 * functions checked. This file runs the `off` permission mode;
 * its siblings run the others, so every config runs once.
 *
 * @description
 * Fixture `api_test_accessor_refuse`: the module `m` owns the nodes (an object, a function, a class, an instance
 * holding an accessor of its own, an array and a namespace); the module `g` is denied everything under `m`. The
 * definitions are made by the host and by `m`, through `Object.defineProperty`, `Object.defineProperties` and
 * `Reflect.defineProperty`, on an accessor the node holds, on a data member, on a new member and on a symbol. The
 * answers are those of the same steps on a plain twin where the definition is allowed; a refusal changes nothing.
 * @module tests/vitests/suites/permissions/accessor-fixed-refusal-off
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import {
	NODES,
	REFUSED_SPECS,
	MISSING_SPECS,
	ALLOWED_SPECS,
	make,
	specOf,
	keyOf,
	shape,
	handedOut,
	twinOf
} from "../../../../api_tests/api_test_accessor_refuse/lib/steps.mjs";

const FIXTURE = resolve("api_tests/api_test_accessor_refuse");
const REFUSED = { threw: "PERMISSION_MEMBER_FIXED_ACCESSOR", typeError: true };
const DENIED = "PERMISSION_DENIED";
const ROUTES = ["defineProperty", "defineProperties", "reflect"];

const matrix = ["off"].flatMap((permissionMode) =>
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ permissionMode, mode, runtime, attribution })))
	)
);

/**
 * The members a definition is made on, for a kind of node: an accessor it holds, a data member, a new one and a symbol.
 * @param {string} kind - The node.
 * @returns {string[]} The keys (`@@` names a symbol).
 */
const keysOf = (kind) => (kind === "ns" ? ["a", "nw", "@@sym"] : ["ax", "x", "nw", "@@sym"]);

/**
 * The members the answers are compared with the twin on in the rows that supply no function: a data member held by a node
 * fixed by a definition is #1963's, so it is not part of those rows.
 * @param {string} kind - The node.
 * @returns {string[]} The keys.
 */
const plainKeysOf = (kind) => keysOf(kind).filter((key) => key === "ax" || key === "a");

/**
 * What a denied module is told when it calls a described function: the denial, or for an array node the refusal of the write.
 * @param {string} kind - The node.
 * @returns {object} The expected answer.
 */
const deniedFor = (kind) =>
	kind === "arr"
		? { threw: expect.stringMatching(/^(PERMISSION_DENIED|LOOSE_SET_NOT_OWNED)$/), typeError: expect.any(Boolean) }
		: { threw: DENIED, typeError: false };

/**
 * What the set half of a denied module's described accessor answers: the write standing refuses the write as not
 * owned before the deny rule is consulted (verified against bare next, which answers the same with no part of this
 * fix in — the get half still answers the denial), except on an array node, where the refusal has run as either code.
 * @param {string} kind - The node.
 * @returns {object} The expected answer.
 */
const setDeniedFor = (kind) => (kind === "arr" ? deniedFor(kind) : { threw: "LOOSE_SET_NOT_OWNED", typeError: false });

describe.each(matrix)("a fixing definition that supplies a function > $permissionMode / $mode / $runtime / $attribution", (config) => {
	const { permissionMode, mode, runtime, attribution } = config;
	const on = permissionMode === "on";
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Build the instance, mount the owner and the denied module, and load every node.
	 * @param {object} [extra] - More config.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (extra = {}) => {
		api = await slothlet({
			base: join(FIXTURE, "base"),
			mode,
			runtime,
			silent: true,
			api: { mutations: { freeze: true } },
			permissions: {
				mode: permissionMode,
				policy: "allow",
				caller: { attribution },
				rules: [{ caller: "g.**", target: "m.**", effect: "deny" }]
			},
			...extra
		});
		for (const name of ["m", "g"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		for (const kind of NODES) await api.m[kind];
		return api;
	};

	/** Who makes the definition: the host, or the module that owns the nodes. */
	const definers = () => ({
		host: {
			define: (kind, key, spec, how) => make(api.m[kind], keyOf(key), specOf(spec), how),
			describe: (kind, key) => shape(api.m[kind], keyOf(key))
		},
		owner: {
			define: async (kind, key, spec, how) => await api.m.probe.define(kind, key, spec, how),
			describe: async (kind, key) => await api.m.probe.identified(kind, key)
		}
	});

	describe.each(["host", "owner"])("made by the %s", (who) => {
		it.each(NODES)(
			"a definition supplying a function and fixing the member on the %s node is refused and changes nothing",
			async (kind) => {
				await build();
				const { define, describe: describeMember } = definers()[who];
				const keys = keysOf(kind);
				const snapshot = async () => Object.fromEntries(await Promise.all(keys.map(async (key) => [key, await describeMember(kind, key)])));
				const before = await snapshot();
				const got = {};
				const expected = {};
				for (const key of keys) {
					for (const spec of REFUSED_SPECS) {
						for (const how of ROUTES) {
							const id = `${key}|${spec}|${how}`;
							got[id] = await define(kind, key, spec, how);
							expected[id] = REFUSED;
						}
					}
				}
				expect(got).toEqual(expected);
				expect(await snapshot()).toEqual(before);
			}
		);

		// A new member defined with a function and no `configurable` is non-configurable, as in plain JavaScript, so it is the
		// fixing definition above: refused in every mode, and it defines nothing.
		it.each(NODES)(
			"a definition supplying a function and leaving configurable out on a new member of the %s node is refused",
			async (kind) => {
				await build();
				const { define, describe: describeMember } = definers()[who];
				const got = {};
				const expected = {};
				for (const key of ["nw", "@@sym"]) {
					for (const spec of MISSING_SPECS) {
						for (const how of ROUTES) {
							const id = `${key}|${spec}|${how}`;
							got[id] = await define(kind, key, spec, how);
							expected[id] = REFUSED;
							got[`${id}|shape`] = await describeMember(kind, key);
							expected[`${id}|shape`] = null;
						}
					}
				}
				expect(got).toEqual(expected);
			}
		);

		it.each(NODES.filter((kind) => kind !== "ns"))(
			"a configurable accessor of the %s node redefined with a function and no configurable is allowed, as the twin's is",
			async (kind) => {
				await build();
				const { define, describe: describeMember } = definers()[who];
				const twin = twinOf(kind);
				for (const how of ROUTES) {
					expect(await define(kind, "ax", "get2", how)).toBe(make(twin, "ax", specOf("get2"), how));
				}
				expect(await describeMember(kind, "ax")).toEqual(shape(twin, "ax"));
			}
		);

		it.each(NODES.filter((kind) => kind !== "ns"))(
			"an accessor of the %s node made non-configurable answers a redefinition with a function and no configurable as an object does",
			async (kind) => {
				await build();
				const { define, describe: describeMember } = definers()[who];
				expect(await define(kind, "ax", "fix", "defineProperty")).toBe(true);
				const before = await describeMember(kind, "ax");
				// The language refuses it too, so the answer is the engine's: `false` from `Reflect`, a `TypeError` from the others.
				for (const how of ROUTES) {
					expect(await define(kind, "ax", "get2", how)).toEqual(how === "reflect" ? false : { threw: "TypeError", typeError: true });
				}
				expect(await describeMember(kind, "ax")).toEqual(before);
			}
		);

		// A new data member fixed in one step is read, written and listed as on an object (#1963).
		it.each(["obj", "fn", "cls", "inst"])(
			"a new data member fixed in one step on the %s node reads 1, takes a write and is listed",
			async (kind) => {
				await build();
				const { define } = definers()[who];
				expect(await define(kind, "dx", "data+fix", "defineProperty")).toBe(true);
				const node = api.m[kind];
				expect(node.dx).toBe(1);
				expect(Object.keys(node)).toContain("dx");
				node.dx = 2;
				expect(node.dx).toBe(2);
				expect(Object.keys(node)).toContain("dx");
			}
		);

		it.each(NODES)(
			"a definition that fixes the member without supplying a function works on the %s node, as the twin's does",
			async (kind) => {
				await build();
				const { define, describe: describeMember } = definers()[who];
				const twin = twinOf(kind);
				const got = {};
				const expected = {};
				for (const key of on ? keysOf(kind).filter((k) => k !== "x") : plainKeysOf(kind)) {
					for (const spec of ALLOWED_SPECS.filter((s) => s !== "get" && s !== "both")) {
						const id = `${key}|${spec}`;
						got[id] = await define(kind, key, spec, "defineProperty");
						expected[id] = make(twin, keyOf(key), specOf(spec), "defineProperty");
						got[`${id}|shape`] = await describeMember(kind, key);
						expected[`${id}|shape`] = shape(twin, keyOf(key));
					}
				}
				expect(got).toEqual(expected);
			}
		);
	});

	describe("the member's functions stay checked", () => {
		it.each(["obj", "fn", "cls", "inst", "arr"])(
			"the %s node's accessor defined first and fixed after hands a denied module nothing",
			async (kind) => {
				await build();
				const node = api.m[kind];
				expect(make(node, "ax", specOf("both"), "defineProperty")).toBe(true);
				expect(make(node, "ax", specOf("fix"), "defineProperty")).toBe(true);
				const handed = await api.g.probe.handed(kind, "ax");
				const owner = await api.m.probe.handed(kind, "ax");
				if (on) {
					expect(handed).toEqual({
						described: "descriptor",
						get: deniedFor(kind),
						set: deniedFor(kind)
					});
					expect(owner).toEqual({ described: "descriptor", get: "got", set: "zz" });
				} else {
					// Equal to the plain twin's: the module is handed what the object holds.
					const twin = twinOf(kind);
					make(twin, "ax", specOf("both"), "defineProperty");
					make(twin, "ax", specOf("fix"), "defineProperty");
					expect(handed).toEqual(handedOut(twin, "ax"));
				}
			}
		);

		it.each(["obj", "fn", "cls", "inst", "arr"])(
			"a refused definition on the %s node's accessor hands a denied module nothing",
			async (kind) => {
				await build();
				make(api.m[kind], "ax", specOf("both+fix"), "defineProperty");
				const handed = await api.g.probe.handed(kind, "ax");
				if (on) {
					expect(handed.get).toEqual(deniedFor(kind));
					expect(handed.set).toEqual(deniedFor(kind));
				} else {
					// Refused, so the member is as the twin holds it untouched.
					expect(handed).toEqual(handedOut(twinOf(kind), "ax"));
				}
			}
		);

		if (!on) {
			it.each(["obj", "fn", "cls", "inst", "arr"])(
				"the %s node's accessor defined and fixed in two steps while permissions are off keeps its functions checked once they are switched on",
				async (kind) => {
					await build();
					const node = api.m[kind];
					expect(make(node, "ax", specOf("both"), "defineProperty")).toBe(true);
					expect(make(node, "ax", specOf("fix"), "defineProperty")).toBe(true);
					expect(shape(node, "ax")).toMatchObject({ configurable: false });
					api.slothlet.permissions.control.mode("on");
					const handed = await api.g.probe.handed(kind, "ax");
					const owner = await api.m.probe.handed(kind, "ax");
					expect(handed).toEqual({ described: "descriptor", get: deniedFor(kind), set: setDeniedFor(kind) });
					expect(owner).toEqual({ described: "descriptor", get: "got", set: "zz" });
				}
			);
		}

		it.each(["obj", "fn", "cls", "inst", "arr"])(
			"{ configurable: false } alone on the %s node's accessor keeps its functions checked",
			async (kind) => {
				await build();
				expect(make(api.m[kind], "ax", specOf("fix"), "defineProperty")).toBe(true);
				const handed = await api.g.probe.handed(kind, "ax");
				if (on) {
					expect(handed.get).toEqual(deniedFor(kind));
					expect(handed.set).toEqual(deniedFor(kind));
				} else {
					const twin = twinOf(kind);
					make(twin, "ax", specOf("fix"), "defineProperty");
					expect(handed).toEqual(handedOut(twin, "ax"));
				}
			}
		);

		it.each(["obj", "fn", "cls", "inst", "arr"])(
			"the %s node's accessor fixed with { configurable: false } while permissions are off keeps its functions checked once they are switched on",
			async (kind) => {
				await build();
				expect(make(api.m[kind], "ax", specOf("fix"), "defineProperty")).toBe(true);
				api.slothlet.permissions.control.mode("on");
				const handed = await api.g.probe.handed(kind, "ax");
				expect(handed.get).toEqual(deniedFor(kind));
				expect(handed.set).toEqual(setDeniedFor(kind));
			}
		);

		it.each(["obj", "fn", "cls", "inst", "arr"])(
			"the %s node's accessor fixed with { enumerable: false } while permissions are off keeps its functions checked once they are switched on",
			async (kind) => {
				await build();
				expect(make(api.m[kind], "ax", specOf("hide"), "defineProperty")).toBe(true);
				api.slothlet.permissions.control.mode("on");
				const handed = await api.g.probe.handed(kind, "ax");
				expect(handed.get).toEqual(deniedFor(kind));
				expect(handed.set).toEqual(setDeniedFor(kind));
			}
		);
		// The two steps the hint names, on a new member: the accessor keeps its functions and is described non-configurable.
		it("a new member defined with { get, set, configurable: true } and fixed after answers its getter and describes configurable: false", async () => {
			await build();
			const node = api.m.obj;
			expect(make(node, "nw", specOf("both+config"), "defineProperty")).toBe(true);
			expect(make(node, "nw", specOf("fix"), "defineProperty")).toBe(true);
			expect(node.nw).toBe("got");
			const d = Object.getOwnPropertyDescriptor(node, "nw");
			expect(d.configurable).toBe(false);
			expect(d.get).toBeTypeOf("function");
			expect(d.set).toBeTypeOf("function");
		});
	});
});
