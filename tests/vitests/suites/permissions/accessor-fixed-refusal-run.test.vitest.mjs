/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/accessor-fixed-refusal-run.test.vitest.mjs
 *	@Date: 2026-12-21T13:51:42-08:00 (1797889902)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T13:55:20-08:00 (1798840520)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The refusal of a definition that supplies a getter or setter and fixes the member holds in a run: the
 * host's `run.self` view and `api` inside a run, module code inside `context.run`, a run the module opens itself, a
 * run inside a run, under partial and full isolation (#1379). A refusal changes nothing in the run.
 * @module tests/vitests/suites/permissions/accessor-fixed-refusal-run
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import {
	NODES,
	REFUSED_SPECS,
	MISSING_SPECS,
	make,
	specOf,
	keyOf,
	looseShape
} from "../../../../api_tests/api_test_accessor_refuse/lib/steps.mjs";

const FIXTURE = resolve("api_tests/api_test_accessor_refuse");
const REFUSED = { threw: "PERMISSION_MEMBER_FIXED_ACCESSOR", typeError: true };
// A definition plain JavaScript refuses anyway (a function on a member already fixed and described differently) gets the engine's answer.
const PLAIN = { threw: "TypeError", typeError: true };
const KEYS = ["nw", "@@sym"];
const SPECS = [...REFUSED_SPECS, ...MISSING_SPECS];

const matrix = ["partial", "full"].flatMap((isolation) =>
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ isolation, mode, runtime, attribution })))
	)
);

describe.each(matrix)(
	"a refused fixing definition in a run > $isolation / $mode / $runtime / $attribution",
	({ isolation, mode, runtime, attribution }) => {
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
				api: { mutations: { freeze: true } },
				scope: { isolation },
				permissions: { mode: "on", policy: "allow", caller: { attribution } }
			});
			await api.slothlet.api.add("m", join(FIXTURE, "m"), { id: "m" });
			for (const kind of NODES) await api.m[kind];
			return api;
		};

		/**
		 * Make every refused definition on a node's view and report the answers and what the node holds after.
		 * @param {object} node - The node, as a view or as `api` holds it.
		 * @returns {object} The answers by definition, and the members' descriptions.
		 */
		const attemptAll = (node) => {
			const answers = {};
			for (const key of KEYS) {
				for (const spec of SPECS) answers[`${key}|${spec}`] = make(node, keyOf(key), specOf(spec), "defineProperty");
			}
			return answers;
		};
		const expectedAll = () => Object.fromEntries(KEYS.flatMap((key) => SPECS.map((spec) => [`${key}|${spec}`, REFUSED])));

		it.each(NODES)("the host's run.self view of the %s node refuses it and keeps the node as it was", async (kind) => {
			await build();
			await api.slothlet.context.run.self({}, (view) => {
				expect(attemptAll(view.m[kind])).toEqual(expectedAll());
				for (const key of KEYS) expect(looseShape(view.m[kind], keyOf(key))).toBeNull();
			});
			for (const key of KEYS) expect(looseShape(api.m[kind], keyOf(key))).toBeNull();
		});

		it.each(NODES)("the host's api inside a run refuses it on the %s node", async (kind) => {
			await build();
			await api.slothlet.context.run({}, () => {
				expect(attemptAll(api.m[kind])).toEqual(expectedAll());
			});
			for (const key of KEYS) expect(looseShape(api.m[kind], keyOf(key))).toBeNull();
		});

		it.each(NODES)("the owning module's definition inside a run refuses it on the %s node", async (kind) => {
			await build();
			const answers = await api.slothlet.context.run({}, async () => {
				const out = {};
				for (const key of KEYS)
					for (const spec of SPECS) out[`${key}|${spec}`] = await api.m.probe.define(kind, key, spec, "defineProperty");
				return out;
			});
			expect(answers).toEqual(expectedAll());
		});

		it.each(NODES)("a run the owning module opens itself refuses it on the %s node", async (kind) => {
			await build();
			for (const key of KEYS) {
				for (const spec of SPECS) {
					const answer = await api.m.probe.defineInRun(kind, key, spec);
					expect(answer).toEqual({ defined: REFUSED, held: null });
				}
			}
		});

		it.each(NODES.filter((kind) => kind !== "ns"))(
			"in a run an accessor of the %s node takes a function with no configurable while configurable and answers as an object does once fixed",
			async (kind) => {
				await build();
				await api.slothlet.context.run.self({}, (view) => {
					const node = view.m[kind];
					expect(make(node, "ax", specOf("get2"), "defineProperty")).toBe(true);
					expect(make(node, "ax", specOf("fix"), "defineProperty")).toBe(true);
					// The language refuses another function on a member fixed with one, so the answer is the engine's.
					expect(make(node, "ax", specOf("get"), "defineProperty")).toEqual(PLAIN);
					expect(make(node, "ax", specOf("get"), "reflect")).toBe(false);
				});
			}
		);

		/**
		 * Fix an accessor on the host's node in two steps, outside any run, so the node holds it fixed.
		 * @param {string} kind - The node's kind.
		 * @returns {void}
		 */
		const fixOnHost = (kind) => {
			expect(make(api.m[kind], "ax", specOf("get2"), "defineProperty")).toBe(true);
			expect(make(api.m[kind], "ax", specOf("fix"), "defineProperty")).toBe(true);
		};

		/**
		 * Repeat what a node describes its fixed accessor with, in every form a repeat takes.
		 * @param {object} node - The node, as a view or as `api` holds it.
		 * @returns {object} The answers by form.
		 */
		const repeatAll = (node) => {
			const described = Reflect.getOwnPropertyDescriptor(node, "ax");
			return {
				getter: make(node, "ax", { get: described.get }, "defineProperty"),
				whole: make(node, "ax", { ...described }, "defineProperty"),
				reflected: make(node, "ax", { get: described.get }, "reflect"),
				reflectedWhole: make(node, "ax", { ...described }, "reflect")
			};
		};
		const REPEATED = { getter: REFUSED, whole: REFUSED, reflected: REFUSED, reflectedWhole: REFUSED };

		it.each(NODES.filter((kind) => kind !== "ns"))(
			"the host's run.self view of the %s node refuses a repeat of the functions it describes a fixed accessor with",
			async (kind) => {
				await build();
				fixOnHost(kind);
				await api.slothlet.context.run.self({}, (view) => {
					expect(repeatAll(view.m[kind])).toEqual(REPEATED);
				});
			}
		);

		it.each(NODES.filter((kind) => kind !== "ns"))(
			"the host's api inside a run refuses a repeat of the functions it describes a fixed accessor with on the %s node",
			async (kind) => {
				await build();
				fixOnHost(kind);
				await api.slothlet.context.run({}, () => {
					expect(repeatAll(api.m[kind])).toEqual(REPEATED);
				});
			}
		);

		it.each(NODES.filter((kind) => kind !== "ns"))(
			"a run inside a run refuses a repeat of the functions it describes a fixed accessor with on the %s node",
			async (kind) => {
				await build();
				fixOnHost(kind);
				await api.slothlet.context.run.self({}, async () => {
					await api.slothlet.context.run.self({}, (inner) => {
						expect(repeatAll(inner.m[kind])).toEqual(REPEATED);
					});
				});
			}
		);

		it.each(NODES)("a run inside a run refuses it on the %s node", async (kind) => {
			await build();
			await api.slothlet.context.run.self({}, async () => {
				await api.slothlet.context.run.self({}, (inner) => {
					expect(attemptAll(inner.m[kind])).toEqual(expectedAll());
				});
			});
		});
	}
);

describe.each(matrix)(
	"a root accessor fixed in a run while permissions are not on > $isolation / $mode / $runtime / $attribution",
	({ isolation, mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		// The root's own rule applies only while permissions are on; off and disabled take the definition, as `api` does.
		it.each(["off", "disabled"])("is taken on the root of a run's view, also of a run inside a run (%s)", async (permissions) => {
			api = await slothlet({
				base: join(FIXTURE, "base"),
				mode,
				runtime,
				silent: true,
				api: { mutations: { freeze: true } },
				scope: { isolation },
				permissions: { mode: permissions, policy: "allow", caller: { attribution } }
			});
			const define = (target, key) => Reflect.defineProperty(target, key, { get: () => 1, configurable: false });
			expect(define(api, "outside")).toBe(true);
			await api.slothlet.context.run.self({}, async (view) => {
				expect(define(view, "inRun")).toBe(true);
				expect(Reflect.getOwnPropertyDescriptor(view, "inRun").configurable).toBe(false);
				expect(view.inRun).toBe(1);
				await api.slothlet.context.run.self({}, (inner) => {
					expect(define(inner, "nested")).toBe(true);
					expect(Reflect.getOwnPropertyDescriptor(inner, "nested").configurable).toBe(false);
				});
			});
		});
	}
);
