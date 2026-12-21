/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/accessor-fixed-refusal.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T13:33:35-08:00 (1797888815)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview While the permission system is on, a definition on a node that supplies a getter or a setter and
 * also sets `configurable: false` is refused (`PERMISSION_MEMBER_FIXED_ACCESSOR`), because the language would require
 * the node to hand out those very functions, unchecked. Defining the accessor first and then fixing it keeps its
 * functions checked. With the system off or disabled every definition is as in plain JavaScript (#1379).
 *
 * @description
 * Fixture `api_test_accessor_refuse`: the module `m` owns the nodes (an object, a function, a class, an instance
 * holding an accessor of its own, an array and a namespace); the module `g` is denied everything under `m`. The
 * definitions are made by the host and by `m`, through `Object.defineProperty`, `Object.defineProperties` and
 * `Reflect.defineProperty`, on an accessor the node holds, on a data member, on a new member and on a symbol. The
 * answers are those of the same steps on a plain twin; with permissions on, a refusal changes nothing.
 * @module tests/vitests/suites/permissions/accessor-fixed-refusal
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import {
	NODES,
	REFUSED_SPECS,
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

const matrix = ["on", "off", "disabled"].flatMap((permissionMode) =>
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
 * The members the answers are compared with the twin on while permissions are off or disabled: a definition fixing a new
 * member with a function is the engine's own answer there (#1769), and a data member held by a node fixed by a definition
 * is #1963's, so neither is part of these rows.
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
		// With permissions off, fixing a member with a function on an array or a namespace node answers the engine's own
		// TypeError (#1769), so those two are held to the refusal while permissions are on.
		it.each(on ? NODES : NODES.filter((kind) => kind !== "arr" && kind !== "ns"))(
			"a definition supplying a function and fixing the member on the %s node is answered as the language does",
			async (kind) => {
				await build();
				const { define, describe: describeMember } = definers()[who];
				const twin = twinOf(kind);
				const keys = on ? keysOf(kind) : plainKeysOf(kind);
				const snapshot = async () => Object.fromEntries(await Promise.all(keys.map(async (key) => [key, await describeMember(kind, key)])));
				const before = await snapshot();
				const got = {};
				const expected = {};
				for (const key of keys) {
					for (const spec of REFUSED_SPECS) {
						for (const how of ROUTES) {
							const id = `${key}|${spec}|${how}`;
							got[id] = await define(kind, key, spec, how);
							expected[id] = on ? REFUSED : make(twin, keyOf(key), specOf(spec), how);
						}
					}
				}
				expect(got).toEqual(expected);
				// A refusal changes nothing; off and disabled leave the node as the twin is left.
				const after = await snapshot();
				expect(after).toEqual(on ? before : Object.fromEntries(keys.map((key) => [key, shape(twin, keyOf(key))])));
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
					const twin = twinOf(kind);
					make(twin, "ax", specOf("both+fix"), "defineProperty");
					expect(handed).toEqual(handedOut(twin, "ax"));
				}
			}
		);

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
	});
});
