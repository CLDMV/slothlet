/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/accessor-fixed-refusal-run.test.vitest.mjs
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
 * @fileoverview The refusal of a definition that supplies a getter or setter and fixes the member holds in a run: the
 * host's `run.self` view and `api` inside a run, module code inside `context.run`, a run the module opens itself, a
 * run inside a run, under partial and full isolation (#1379). A refusal changes nothing in the run.
 * @module tests/vitests/suites/permissions/accessor-fixed-refusal-run
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { NODES, REFUSED_SPECS, make, specOf, keyOf, looseShape } from "../../../../api_tests/api_test_accessor_refuse/lib/steps.mjs";

const FIXTURE = resolve("api_tests/api_test_accessor_refuse");
const REFUSED = { threw: "PERMISSION_MEMBER_FIXED_ACCESSOR", typeError: true };
const KEYS = ["nw", "@@sym"];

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
				for (const spec of REFUSED_SPECS) answers[`${key}|${spec}`] = make(node, keyOf(key), specOf(spec), "defineProperty");
			}
			return answers;
		};
		const expectedAll = () => Object.fromEntries(KEYS.flatMap((key) => REFUSED_SPECS.map((spec) => [`${key}|${spec}`, REFUSED])));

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
					for (const spec of REFUSED_SPECS) out[`${key}|${spec}`] = await api.m.probe.define(kind, key, spec, "defineProperty");
				return out;
			});
			expect(answers).toEqual(expectedAll());
		});

		it.each(NODES)("a run the owning module opens itself refuses it on the %s node", async (kind) => {
			await build();
			for (const key of KEYS) {
				for (const spec of REFUSED_SPECS) {
					const answer = await api.m.probe.defineInRun(kind, key, spec);
					expect(answer).toEqual({ defined: REFUSED, held: null });
				}
			}
		});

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
