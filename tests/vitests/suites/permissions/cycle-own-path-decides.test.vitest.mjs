/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/cycle-own-path-decides.test.vitest.mjs
 *	@Date: 2026-12-23T10:45:00-08:00 (1798051500)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T10:45:00-08:00 (1798051500)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member that leads back to the node it lies in is that node, so the rules of the node's own path
 * decide (#2072): the same three answers for an object, a class instance and an array, outside and inside a full run.
 *
 * @description
 * Fixture `api_test_2072_outer`: `obj` is an object with `obj.in.back = obj` beside its own member `s`, `box` a class
 * instance with `box.in.back = box`, `outer` an array whose `outer[2].up` leads back to `outer`; `reader` reads each
 * path under `self` and answers the value or the code of what it threw.
 *
 * Three denies, on the way round (`obj.in.back`, `outer.2.up`), below the way round (`obj.in.back.s`, `outer.2.up.0`)
 * and on the member's own path (`obj.s`, `outer.0`): a read of the way round answers, a read below it answers — on
 * next the array refused both, the own-path rule now deciding as it does for the object and the instance — and the
 * member's own path is refused directly and also through the way round, where the array on next answered.
 *
 * @module tests/vitests/suites/permissions/cycle-own-path-decides
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = resolve("api_tests/api_test_2072_outer");

/** The three shapes: a member that leads back to its own node, beside the member's own path. */
const SHAPES = [
	{
		label: "an object",
		targets: { wayRound: "obj.in.back", below: "obj.in.back.s", own: "obj.s" },
		reads: { wayRound: "readObjBack", below: "readObjBackS", own: "readObjS" }
	},
	{
		label: "a class instance",
		targets: { wayRound: "box.in.back", below: "box.in.back.s", own: "box.s" },
		reads: { wayRound: "readBoxBack", below: "readBoxBackS", own: "readBoxS" }
	},
	{
		label: "an array",
		targets: { wayRound: "outer.2.up", below: "outer.2.up.0", own: "outer.0" },
		reads: { wayRound: "readUp", below: "readUp0", own: "readOwn0" }
	}
];

const deny = (target) => ({ mode: "on", policy: "allow", rules: [{ caller: "reader.**", target, effect: "deny" }] });

describe.each(getMatrixConfigs({}))("a member that leads back to its own node answers as the node's own path — $name", ({ config }) => {
	const { mode, runtime, hook } = config;
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Build the instance with the reader under one deny rule and read one path from inside it, outside or inside a
	 * full run.
	 * @param {object} shape - The shape to read.
	 * @param {string} target - The path to deny.
	 * @param {string} read - The reader function to call.
	 * @param {boolean} inRun - Whether the read runs inside a full run.
	 * @returns {Promise<string|number>} What the read answered.
	 */
	const read = async (shape, target, readFn, inRun) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, hook, silent: true, permissions: deny(target) });
		await api.outer;
		await api.reader;
		return inRun
			? await api.slothlet.context.scope({ context: {}, isolation: "full", fn: async () => api.reader[readFn]() })
			: await api.reader[readFn]();
	};

	it.each(SHAPES)("$label: with a deny on the way round, the way round answers and what lies below it answers", async (shape) => {
		expect(await read(shape, shape.targets.wayRound, shape.reads.wayRound, false)).not.toBe("PERMISSION_DENIED");
		expect(await read(shape, shape.targets.wayRound, shape.reads.wayRound, false)).not.toBe("threw");
		expect(await read(shape, shape.targets.wayRound, shape.reads.below, false)).toBe(1);
	});

	it.each(SHAPES)(
		"$label: inside a full run, with a deny on the way round, the way round answers and what lies below it answers",
		async (shape) => {
			expect(await read(shape, shape.targets.wayRound, shape.reads.wayRound, true)).not.toBe("PERMISSION_DENIED");
			expect(await read(shape, shape.targets.wayRound, shape.reads.wayRound, true)).not.toBe("threw");
			expect(await read(shape, shape.targets.wayRound, shape.reads.below, true)).toBe(1);
		}
	);

	it.each(SHAPES)("$label: with a deny below the way round, a read below it answers", async (shape) => {
		expect(await read(shape, shape.targets.below, shape.reads.below, false)).toBe(1);
	});

	it.each(SHAPES)("$label: inside a full run, with a deny below the way round, a read below it answers", async (shape) => {
		expect(await read(shape, shape.targets.below, shape.reads.below, true)).toBe(1);
	});

	it.each(SHAPES)("$label: with a deny on the member's own path, it is refused directly and also through the way round", async (shape) => {
		expect(await read(shape, shape.targets.own, shape.reads.own, false)).toBe("PERMISSION_DENIED");
		expect(await read(shape, shape.targets.own, shape.reads.below, false)).toBe("PERMISSION_DENIED");
	});

	it.each(SHAPES)(
		"$label: inside a full run, with a deny on the member's own path, it is refused directly and also through the way round",
		async (shape) => {
			expect(await read(shape, shape.targets.own, shape.reads.own, true)).toBe("PERMISSION_DENIED");
			expect(await read(shape, shape.targets.own, shape.reads.below, true)).toBe("PERMISSION_DENIED");
		}
	);
});
