/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/fixed-readonly-descriptor.test.vitest.mjs
 *	@Date: 2026-12-22T13:42:16-08:00 (1797975736)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T15:56:13-08:00 (1798070173)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read-only member of a node stays read-only in its description, however it was fixed.
 * @description
 * A member fixed read-only on a node is described `writable: false`, as the same member of a plain object is — when
 * the definition that fixes it is completed by a partial one (`{ configurable: false }`, or `{ enumerable: false }`)
 * and when the node is sealed after it, or sealed and then frozen — and a write through the node stays refused either
 * way, on an object node as much as on a function node. Each row runs the same steps on a plain twin and on the node
 * and holds their descriptions and their answers equal, outside a run, inside a host run under full isolation and
 * inside one under partial isolation, in eager and lazy, async and live, with the permission system off and with it on
 * under a policy that allows and a deny on an unrelated caller.
 *
 * Fixture (written at run time): `data/obj.mjs` exporting `{ plain: 1 }` and `data/fn.mjs` exporting a function.
 *
 * @module tests/vitests/suites/core/fixed-readonly-descriptor
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "fixed-readonly-descriptor");
const BASE = path.join(ROOT, "api");

/**
 * The descriptor a member answers with, reduced to the attributes a description names.
 * @param {object} target - The object to describe.
 * @param {string} key - The member's key.
 * @returns {object|null} The descriptor, or null when the member is absent.
 */
function describeMember(target, key) {
	const held = Object.getOwnPropertyDescriptor(target, key);
	if (held === undefined) return null;
	return "value" in held
		? { value: held.value, writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }
		: { get: typeof held.get, set: typeof held.set, enumerable: held.enumerable, configurable: held.configurable };
}

/**
 * The rows: the member each one fixes, and the steps it takes the node and its twin through — the same steps, so their
 * descriptions and their answers are held equal.
 * @type {Array<{name: string, member: string, steps: function(object, object): void}>}
 */
const ROWS = [
	{
		name: "a partial definition of a read-only member keeps it read-only",
		member: "obj",
		steps: (node, twin) => {
			Object.defineProperty(node, "k", { value: 1, writable: false, configurable: true });
			Object.defineProperty(twin, "k", { value: 1, writable: false, configurable: true });
			Object.defineProperty(node, "k", { configurable: false });
			Object.defineProperty(twin, "k", { configurable: false });
			// The node's description is the plain object's: writable stays false.
			expect(describeMember(node, "k")).toEqual(describeMember(twin, "k"));
			expect(describeMember(node, "k")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
			// A write stays refused, as the twin's is, and the value holds.
			expect(() => {
				node.k = 2;
			}).toThrow(TypeError);
			expect(() => {
				twin.k = 2;
			}).toThrow(TypeError);
			expect(node.k).toBe(1);
		}
	},
	{
		name: "a partial definition that only names enumerability keeps a read-only member read-only",
		member: "obj",
		steps: (node, twin) => {
			Object.defineProperty(node, "e", { value: 1, writable: false, configurable: true });
			Object.defineProperty(twin, "e", { value: 1, writable: false, configurable: true });
			Object.defineProperty(node, "e", { enumerable: false });
			Object.defineProperty(twin, "e", { enumerable: false });
			// The member's attributes are the twin's: writable stays false, enumerability is taken, configurability held.
			expect(describeMember(node, "e")).toEqual(describeMember(twin, "e"));
			expect(describeMember(node, "e")).toEqual({ value: 1, writable: false, enumerable: false, configurable: true });
			// A write stays refused, as the twin's is, and the value holds.
			expect(() => {
				node.e = 2;
			}).toThrow(TypeError);
			expect(() => {
				twin.e = 2;
			}).toThrow(TypeError);
			expect(node.e).toBe(1);
		}
	},
	{
		name: "sealing the node keeps a read-only member read-only",
		member: "obj",
		steps: (node, twin) => {
			Object.defineProperty(node, "s", { value: 1, writable: false, configurable: true });
			Object.defineProperty(twin, "s", { value: 1, writable: false, configurable: true });
			Object.seal(node);
			Object.seal(twin);
			// Sealing keeps the member's writability as it was, as it does on the plain object, and keeps a writable
			// member writable.
			expect(describeMember(node, "s")).toEqual(describeMember(twin, "s"));
			expect(describeMember(node, "s")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
			expect(describeMember(node, "plain")).toEqual(describeMember(twin, "plain"));
			expect(() => {
				node.s = 2;
			}).toThrow(TypeError);
			expect(() => {
				twin.s = 2;
			}).toThrow(TypeError);
			expect(node.s).toBe(1);
		}
	},
	{
		name: "freezing a sealed node keeps a writable member writable until the freeze and a read-only member read-only",
		member: "obj",
		steps: (node, twin) => {
			Object.defineProperty(node, "w", { value: 1, writable: true, configurable: true });
			Object.defineProperty(twin, "w", { value: 1, writable: true, configurable: true });
			Object.defineProperty(node, "r", { value: 1, writable: false, configurable: true });
			Object.defineProperty(twin, "r", { value: 1, writable: false, configurable: true });
			Object.seal(node);
			Object.seal(twin);
			// The seal keeps the writable member writable and the read-only one read-only, as on the twin.
			expect(describeMember(node, "w")).toEqual(describeMember(twin, "w"));
			expect(describeMember(node, "w")).toEqual({ value: 1, writable: true, enumerable: false, configurable: false });
			expect(describeMember(node, "r")).toEqual(describeMember(twin, "r"));
			expect(describeMember(node, "r")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
			// The freeze takes the writable member's writability away, as it does on the twin, and holds the values.
			Object.freeze(node);
			Object.freeze(twin);
			expect(describeMember(node, "w")).toEqual(describeMember(twin, "w"));
			expect(describeMember(node, "w")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
			expect(describeMember(node, "r")).toEqual(describeMember(twin, "r"));
			expect(() => {
				node.w = 2;
			}).toThrow(TypeError);
			expect(() => {
				twin.w = 2;
			}).toThrow(TypeError);
			expect(() => {
				node.r = 2;
			}).toThrow(TypeError);
			expect(node.w).toBe(1);
			expect(node.r).toBe(1);
		}
	},
	{
		name: "a partial definition of a read-only member of a function node keeps it read-only",
		member: "fn",
		steps: (node, twin) => {
			Object.defineProperty(node, "k", { value: 1, writable: false, configurable: true });
			Object.defineProperty(twin, "k", { value: 1, writable: false, configurable: true });
			Object.defineProperty(node, "k", { configurable: false });
			Object.defineProperty(twin, "k", { configurable: false });
			// The node's description is the function's: writable stays false, and the member takes its place beside the
			// function's own.
			expect(describeMember(node, "k")).toEqual(describeMember(twin, "k"));
			expect(describeMember(node, "k")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
			// A write stays refused, as the twin's is, and the value holds.
			expect(() => {
				node.k = 2;
			}).toThrow(TypeError);
			expect(() => {
				twin.k = 2;
			}).toThrow(TypeError);
			expect(node.k).toBe(1);
		}
	}
];

/**
 * The plain twin a row runs its steps on: the object the object node fronts, or a function the function node fronts.
 * @param {string} member - The member the row fixes (`obj` or `fn`).
 * @returns {object|Function} The twin.
 */
function twinOf(member) {
	if (member === "fn") {
		const twin = function twin() {
			return 1;
		};
		return twin;
	}
	return { plain: 1 };
}

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const shape of [
			{ label: "outside a run", run: false, isolation: null },
			{ label: "in a host run, full isolation", run: true, isolation: "full" },
			{ label: "in a host run, partial isolation", run: true, isolation: "partial" }
		])
			CONFIGS.push({ mode, runtime, shape });

for (const withPermissions of [false, true]) {
	for (const { mode, runtime, shape } of CONFIGS) {
		describe(`a read-only member of a node is described read-only (${mode}/${runtime}/${shape.label}${withPermissions ? ", permissions on" : ""})`, () => {
			let api;

			beforeAll(async () => {
				// Each cell writes the fixture it reads, as the file's cells always have.
				rmSync(ROOT, { recursive: true, force: true });
				mkdirSync(path.join(BASE, "data"), { recursive: true });
				writeFileSync(path.join(BASE, "data", "obj.mjs"), "export default { plain: 1 };\n");
				writeFileSync(path.join(BASE, "data", "fn.mjs"), "export default function tool() {\n\treturn 1;\n}\n");
			});

			afterAll(async () => {
				rmSync(ROOT, { recursive: true, force: true });
			});

			afterEach(async () => {
				if (api?.shutdown) await api.shutdown();
				api = null;
			});

			/**
			 * Create an instance with this suite's matrix config.
			 * @returns {Promise<object>} Slothlet API proxy.
			 */
			function createInstance() {
				return slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					api: { mutations: { freeze: true } },
					...(shape.isolation === null ? {} : { scope: { isolation: shape.isolation } }),
					// A policy that allows, with a deny on an unrelated caller: the rules run, and the host's reads
					// and writes here are none of the denied caller's.
					...(withPermissions
						? { permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target: "data.**", effect: "deny" }] } }
						: {})
				});
			}

			/**
			 * Run the steps through `api` inside a host run when the shape asks for one, or directly.
			 * @param {() => Promise<void>} steps - The steps to run.
			 * @returns {Promise<void>}
			 */
			async function withinShape(steps) {
				api = await createInstance();
				if (!shape.run) return steps();
				return api.slothlet.context.run({}, steps);
			}

			for (const { name, member, steps } of ROWS) {
				it(name, async () => {
					await withinShape(async () => {
						await api.data.obj;
						await api.data.fn;
						await steps(member === "fn" ? api.data.fn : api.data.obj, twinOf(member));
					});
				});
			}
		});
	}
}
