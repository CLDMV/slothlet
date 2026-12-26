/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/cases/function-key-order.mjs
 *	@Date: 2026-12-08T12:35:06-08:00 (1796762106)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T13:10:56-08:00 (1796764256)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Rows: a function node lists the keys of its kind in the order the value it stands for lists them,
 * of every kind the fixture produces (a plain function, a class, an async function, a generator, an async generator,
 * an arrow).
 *
 * @description
 * The engines disagree on the order a function lists `length`, `name` and `prototype` in, so the row compares the
 * node's order against a real function's order on the same engine, not against a fixed list (#1230).
 * @module tests/browser/cases/function-key-order
 */

import { matrix } from "../helpers/rows.mjs";

const FIXTURE = "api_tests/api_test_browser_fn_members";

const FILES = [
	"math/calc.mjs",
	"math/other.mjs",
	"shape/proto.mjs",
	"shape/other.mjs",
	"solo/solo.mjs",
	"klass/klass.mjs",
	"klass/side.mjs",
	"own/own.mjs",
	"own/side.mjs",
	"later/af.mjs",
	"later/other.mjs",
	"reader/reader.mjs",
	"gen/gen.mjs",
	"agen/agen.mjs",
	"arrow/arrow.mjs"
];

/** The keys of a function's own that every function has, whichever engine runs. */
const FUNCTION_KEYS = ["length", "name", "prototype"];

/**
 * The keys of a function's kind a value lists, in the order it lists them.
 * @param {Function} value - The function.
 * @returns {string[]} Its `length`, `name` and `prototype`, in its own order.
 */
function functionKindOrder(value) {
	return Reflect.ownKeys(value)
		.map(String)
		.filter((key) => FUNCTION_KEYS.includes(key));
}

/**
 * Build the instance and load the nodes the rows read.
 * @param {object} env - The environment.
 * @param {object} config - The row's config.
 * @returns {Promise<object>} The api.
 */
async function build(env, { mode, runtime, attribution }) {
	const api = await env.compose({
		fixture: FIXTURE,
		files: FILES,
		options: {
			mode,
			runtime,
			api: { collision: { mode: { initial: "merge", api: "merge" } } },
			permissions: { policy: "allow", caller: { attribution } }
		}
	});
	for (const key of ["math", "solo", "klass", "later", "gen", "agen", "arrow"]) await api[key];
	for (const node of [api.math.calc, api.solo, api.klass, api.later.af, api.gen, api.agen, api.arrow]) await node;
	return api;
}

const configs = matrix();

export const rows = [
	{
		title: "lists a function node's own keys in the order the function it stands for lists them (#1230)",
		configs,
		async run(env, config) {
			const api = await build(env, config);
			try {
				const twins = [
					["math.calc", api.math.calc, (await env.plain(FIXTURE, "math/calc.mjs")).default],
					["solo", api.solo, (await env.plain(FIXTURE, "solo/solo.mjs")).default],
					["klass", api.klass, (await env.plain(FIXTURE, "klass/klass.mjs")).default],
					["later.af", api.later.af, (await env.plain(FIXTURE, "later/af.mjs")).default],
					["gen", api.gen, (await env.plain(FIXTURE, "gen/gen.mjs")).default],
					["agen", api.agen, (await env.plain(FIXTURE, "agen/agen.mjs")).default],
					["arrow", api.arrow, (await env.plain(FIXTURE, "arrow/arrow.mjs")).default]
				];
				return twins.map(([label, node, fn]) => [label, functionKindOrder(node), functionKindOrder(fn)]);
			} finally {
				await api.shutdown();
			}
		}
	}
];
