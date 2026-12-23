/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/cycle-own-path-decides.test.vitest.mjs
 *	@Date: 2026-12-23T10:45:00-08:00 (1798051500)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T16:28:30-08:00 (1798072110)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member that leads back to the node it lies in is held to the rules of the node's own path (#2072):
 * a deny on the own path is refused through the way round, a deny on the way round leaves the reads below it answering,
 * and an array does what an object and a class instance do, outside and inside a full run.
 *
 * @description
 * Fixture `api_test_2072_outer`: `obj` is an object with `obj.in.back = obj` beside its own member `s`, `box` a class
 * instance with `box.in.back = box`, `outer` an array whose `outer[2].up` leads back to `outer`, `elem` an array whose
 * first element is an object; `reader` reads each path under `self` and answers the value or the code of what it threw.
 *
 * Access rows run in every configuration: three denies, on the way round (`obj.in.back`, `outer.2.up`), below the way
 * round (`obj.in.back.s`, `outer.2.up.0`) and on the member's own path (`obj.s`, `outer.0`), plus `elem.0.n`.
 *
 * Sameness rows ask for what plain JS answers: the way round read from another file is the node (`self.obj.in.back ===
 * self.obj`), and after a write in a full run the own path and the way round answer the same value. They are ordinary
 * rows with permissions unset or off. With permissions on they are `it.fails` rows naming #2366, which holds the
 * answers an object, a class instance and an array give today.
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

/** The object-element reads, outside a run and inside a full run. */
const ELEM_READS = [
	{ label: "outside a run", own: "readElemN", wayRound: "readElemUpN", inRun: false },
	{ label: "inside a full run", own: "readElemN", wayRound: "readElemUpN", inRun: true }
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
	 * Build the instance with the reader under the given permissions and read one path from inside it, outside or inside
	 * a full run.
	 * @param {object|undefined} permissions - The permissions option.
	 * @param {string} readFn - The reader function to call.
	 * @param {boolean} inRun - Whether the read runs inside a full run.
	 * @returns {Promise<string|number>} What the read answered.
	 */
	const readUnder = async (permissions, readFn, inRun) => {
		if (api?.shutdown) await api.shutdown();
		api = await slothlet({ base: FIXTURE, mode, runtime, hook, silent: true, permissions });
		await api.outer;
		await api.elem;
		await api.reader;
		return inRun
			? await api.slothlet.context.scope({ context: {}, isolation: "full", fn: async () => api.reader[readFn]() })
			: await api.reader[readFn]();
	};

	/**
	 * Read one path from inside the reader with one deny rule on.
	 * @param {string} target - The path to deny.
	 * @param {string} readFn - The reader function to call.
	 * @param {boolean} inRun - Whether the read runs inside a full run.
	 * @returns {Promise<string|number>} What the read answered.
	 */
	const read = (target, readFn, inRun) => readUnder(deny(target), readFn, inRun);

	it.each(SHAPES)("$label: with a deny on the way round, the way round answers and what lies below it answers", async (shape) => {
		expect(["node", "other"]).toContain(await read(shape.targets.wayRound, shape.reads.wayRound, false));
		expect(await read(shape.targets.wayRound, shape.reads.below, false)).toBe(1);
	});

	it.each(SHAPES)(
		"$label: inside a full run, with a deny on the way round, the way round answers and what lies below it answers",
		async (shape) => {
			expect(["node", "other"]).toContain(await read(shape.targets.wayRound, shape.reads.wayRound, true));
			expect(await read(shape.targets.wayRound, shape.reads.below, true)).toBe(1);
		}
	);

	it.each(SHAPES)("$label: with a deny below the way round, a read below it answers", async (shape) => {
		expect(await read(shape.targets.below, shape.reads.below, false)).toBe(1);
	});

	it.each(SHAPES)("$label: inside a full run, with a deny below the way round, a read below it answers", async (shape) => {
		expect(await read(shape.targets.below, shape.reads.below, true)).toBe(1);
	});

	it.each(SHAPES)("$label: with a deny on the member's own path, it is refused directly and also through the way round", async (shape) => {
		expect(await read(shape.targets.own, shape.reads.own, false)).toBe("PERMISSION_DENIED");
		expect(await read(shape.targets.own, shape.reads.below, false)).toBe("PERMISSION_DENIED");
	});

	it.each(SHAPES)(
		"$label: inside a full run, with a deny on the member's own path, it is refused directly and also through the way round",
		async (shape) => {
			expect(await read(shape.targets.own, shape.reads.own, true)).toBe("PERMISSION_DENIED");
			expect(await read(shape.targets.own, shape.reads.below, true)).toBe("PERMISSION_DENIED");
		}
	);

	it.each(ELEM_READS)(
		"a deny on an object element's member: $label, refused directly and through the way round",
		async ({ own, wayRound, inRun }) => {
			expect(await read("elem.0.n", own, inRun)).toBe("PERMISSION_DENIED");
			expect(await read("elem.0.n", wayRound, inRun)).toBe("PERMISSION_DENIED");
		}
	);

	// Sameness with permissions on: what plain JS answers, held for #2366 (an object, a class instance and an array answer
	// alike today).
	it.fails.each(SHAPES)("$label: with a deny on the way round, the way round is the node (#2366)", async (shape) => {
		expect(await read(shape.targets.wayRound, shape.reads.wayRound, false)).toBe("node");
	});

	it.fails.each(SHAPES)("$label: inside a full run, with a deny on the way round, the way round is the node (#2366)", async (shape) => {
		expect(await read(shape.targets.wayRound, shape.reads.wayRound, true)).toBe("node");
	});

	it.fails.each(SHAPES)("$label: with permissions on and no deny on it, the way round is the node (#2366)", async (shape) => {
		expect(await read("none.**", shape.reads.wayRound, false)).toBe("node");
	});

	it.fails.each(SHAPES)(
		"$label: inside a full run, with permissions on and no deny on it, the way round is the node (#2366)",
		async (shape) => {
			expect(await read("none.**", shape.reads.wayRound, true)).toBe("node");
		}
	);

	it.fails.each(ELEM_READS)("a deny on an object element's member: $label, the way round is the node (#2366)", async ({ inRun }) => {
		expect(await read("elem.0.n", "readElemUp", inRun)).toBe("node");
	});

	it.fails(
		"inside a full run with permissions on, a read through the way round after a write answers the written value (#2366)",
		async () => {
			expect(await read("none.**", "writeThenReadUp", true)).toBe(5);
		}
	);

	it.fails(
		"inside a full run with a deny on the way round, a read through the way round after a write answers the written value (#2366)",
		async () => {
			expect(await read("outer.2.up", "writeThenReadUp", true)).toBe(5);
		}
	);

	// The same sameness rows with permissions unset or off are ordinary rows.
	const WITHOUT = [
		{ label: "unset", permissions: undefined },
		{ label: "off", permissions: { mode: "off" } }
	];
	const SAMENESS = SHAPES.flatMap((shape) =>
		WITHOUT.flatMap((without) => [false, true].map((inRun) => ({ shape: shape.label, read: shape.reads.wayRound, without, inRun })))
	);

	it.each(SAMENESS)(
		"permissions $without.label, $shape, inRun $inRun: the way round is the node",
		async ({ read: readFn, without, inRun }) => {
			expect(await readUnder(without.permissions, readFn, inRun)).toBe("node");
		}
	);

	it.each(WITHOUT)("permissions $label: the way round of an object element is the node", async (without) => {
		expect(await readUnder(without.permissions, "readElemUp", false)).toBe("node");
	});

	it.each(WITHOUT)(
		"permissions $label: inside a full run, a read through the way round after a write answers the written value",
		async (without) => {
			expect(await readUnder(without.permissions, "writeThenReadUp", true)).toBe(5);
		}
	);
});
