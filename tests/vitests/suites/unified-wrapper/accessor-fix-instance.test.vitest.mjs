/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/accessor-fix-instance.test.vitest.mjs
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
 * @fileoverview A partial definition of an accessor a node holds, a definition that names a value or `writable`
 * over it, and a definition repeated, answer as the same steps on a plain object do, on every kind of node,
 * including the accessor a class instance holds itself (#1379).
 *
 * @description
 * Fixture `api_test_accessor_refuse`: the owning module `m` exports an object, a function, a class, an instance, an
 * array, each holding the accessors `ax` and `p0` to `p39`. A row makes a definition by the host or by `m`, then
 * reads, writes, lists, describes and deletes the member, on the node and on a plain twin, and compares the answers.
 * Permissions on, off and disabled; eager and lazy; async and live; both attributions.
 * @module tests/vitests/suites/unified-wrapper/accessor-fix-instance
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import {
	PARTIAL_SPECS,
	DATA_DESCRIPTORS,
	make,
	specOf,
	keyOf,
	shape,
	looseShape,
	after,
	again,
	twinOf
} from "../../../../api_tests/api_test_accessor_refuse/lib/steps.mjs";

const FIXTURE = resolve("api_tests/api_test_accessor_refuse");
const KINDS = ["obj", "fn", "cls", "inst", "arr"];

const matrix = ["on", "off", "disabled"].flatMap((permissionMode) =>
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ permissionMode, mode, runtime, attribution })))
	)
);

/**
 * What a twin's answers become for a node that checks the functions it describes: the twin's functions read as the node's own,
 * and a definition that names the functions and fixes the member is refused.
 * @param {object} answers - The twin's answers.
 * @param {boolean} refused - Whether the repeated definition is refused.
 * @returns {object} The answers expected of the node.
 */
const asChecked = (answers, refused) => {
	const mapped = JSON.parse(JSON.stringify(answers), (key, value) =>
		(key === "get" || key === "set") && (value === "G" || value === "S") ? "other" : value
	);
	if (refused) mapped.repeated = { threw: "PERMISSION_MEMBER_FIXED_ACCESSOR", typeError: true };
	return mapped;
};

describe.each(matrix)(
	"a node's accessor takes definitions as the plain object does > $permissionMode / $mode / $runtime / $attribution",
	(config) => {
		const { permissionMode, mode, runtime, attribution } = config;
		const on = permissionMode === "on";
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		const build = async () => {
			api = await slothlet({
				base: join(FIXTURE, "base"),
				mode,
				runtime,
				silent: true,
				permissions: { mode: permissionMode, policy: "allow", caller: { attribution } }
			});
			await api.slothlet.api.add("m", join(FIXTURE, "m"), { id: "m" });
			for (const kind of KINDS) await api.m[kind];
			return api;
		};

		/** Who makes the definition: the host, or the module that owns the nodes. */
		const definers = () => ({
			host: {
				define: (kind, key, spec) => make(api.m[kind], keyOf(key), specOf(spec), "defineProperty"),
				data: (kind, key, index) => make(api.m[kind], keyOf(key), { ...DATA_DESCRIPTORS[index] }, "defineProperty"),
				repeat: (kind, key, what) => again(api.m[kind], keyOf(key), what),
				afterward: (kind, key) => after(api.m[kind], keyOf(key)),
				loose: (kind, key) => looseShape(api.m[kind], keyOf(key))
			},
			owner: {
				define: async (kind, key, spec) => await api.m.probe.define(kind, key, spec, "defineProperty"),
				data: async (kind, key, index) => await api.m.probe.defineData(kind, key, index),
				repeat: async (kind, key, what) => await api.m.probe.repeat(kind, key, what),
				afterward: async (kind, key) => await api.m.probe.afterward(kind, key),
				loose: async (kind, key) => await api.m.probe.described(kind, key)
			}
		});

		describe.each(["host", "owner"])("made by the %s", (who) => {
			it.each(KINDS)("a partial definition of the %s node's accessor leaves the rest as it was", async (kind) => {
				await build();
				const d = definers()[who];
				const twin = twinOf(kind);
				const got = {};
				const expected = {};
				let n = 0;
				for (const spec of PARTIAL_SPECS) {
					const key = `p${n++}`;
					got[spec] = { defined: await d.define(kind, key, spec), after: await d.afterward(kind, key) };
					expected[spec] = { defined: make(twin, key, specOf(spec), "defineProperty"), after: after(twin, key) };
				}
				expect(got).toEqual(expected);
			});

			it.each(KINDS)("a definition naming a value or writable over the %s node's accessor answers as the object does", async (kind) => {
				await build();
				const d = definers()[who];
				const twin = twinOf(kind);
				const got = {};
				const expected = {};
				for (const [index, descriptor] of DATA_DESCRIPTORS.entries()) {
					const key = `p${index}`;
					const id = JSON.stringify(descriptor);
					got[id] = { defined: await d.data(kind, key, index), after: await d.afterward(kind, key) };
					expected[id] = { defined: make(twin, key, { ...descriptor }, "defineProperty"), after: after(twin, key) };
				}
				expect(got).toEqual(expected);
			});

			// With permissions off, fixing an array node's member with a function answers the engine's own TypeError (#1769), so
			// there is no fixed accessor on it to repeat a definition on.
			it.each(on ? KINDS : KINDS.filter((kind) => kind !== "arr"))(
				"a definition repeated on the %s node's fixed accessor is accepted, as on the object",
				async (kind) => {
					await build();
					const d = definers()[who];
					const twin = twinOf(kind);
					const got = {};
					const expected = {};
					let n = 0;
					for (const what of ["fix", "get", "both", "whole"]) {
						const key = `p${n++}`;
						// The node holds the accessor fixed: in one step while permissions are not on, in two while they are.
						const fixing = on ? ["both", "fix"] : ["both+fix"];
						for (const spec of fixing) await d.define(kind, key, spec);
						for (const spec of on ? ["both", "fix"] : ["both+fix"]) make(twin, key, specOf(spec), "defineProperty");
						got[what] = { repeated: await d.repeat(kind, key, what), held: await d.loose(kind, key), after: await d.afterward(kind, key) };
						expected[what] = { repeated: again(twin, key, what), held: looseShape(twin, key), after: after(twin, key) };
						// With permissions on the node describes the functions it checks, not the ones given. The whole description names
						// them and fixes the member in one step, which is refused.
						if (on) expected[what] = asChecked(expected[what], what === "whole");
					}
					expect(got).toEqual(expected);
				}
			);

			it.each(KINDS)("{ configurable: false } repeated on the %s node's fixed accessor is accepted", async (kind) => {
				await build();
				const d = definers()[who];
				const twin = twinOf(kind);
				expect(await d.define(kind, "ax", "fix")).toBe(make(twin, "ax", specOf("fix"), "defineProperty"));
				expect(await d.define(kind, "ax", "fix")).toBe(make(twin, "ax", specOf("fix"), "defineProperty"));
				expect(await d.loose(kind, "ax")).toEqual(looseShape(twin, "ax"));
			});
		});

		it.each(KINDS)("the %s node's accessor reports what the object's does after a definition that leaves the halves out", async (kind) => {
			await build();
			const twin = twinOf(kind);
			make(api.m[kind], "ax", specOf("fix"), "defineProperty");
			make(twin, "ax", specOf("fix"), "defineProperty");
			expect(shape(api.m[kind], "ax")).toEqual(shape(twin, "ax"));
		});
	}
);
