/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-builtin-node.test.vitest.mjs
 *	@Date: 2026-12-27T15:20:00-08:00 (1798413600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:20:00-08:00 (1798413600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A built-in the tree holds answers in a run as it does outside one, whatever a rule denies the reader:
 * the object's own members read and write through the same record, the engine's methods run as the object's, the
 * listing and JSON routes answer as the object's, and a deny one folder down is applied. Every row does the same thing
 * twice — outside a run and in `context.run`, on a fresh instance pair each time — and the run's answer must be the
 * outside one, which is pinned as a literal taken from next.
 *
 * The own members of a `DataView` or `Buffer` copy are not asserted: next loses them in a run, which is its own issue.
 *
 * Fixture: `api_tests/api_test_2489_trial`.
 */
import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_2489_trial/api");

const DENIED = "PERMISSION_DENIED";

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

/**
 * Load the fixture with the permissions a row asks for: deny rules on the given targets, permissions on with no rule,
 * or no permissions option at all (off).
 * @param {object} config - The mode and runtime of the describe block.
 * @param {string[]} targets - The members to deny, as their api paths.
 * @param {object} [permissions] - An explicit permissions option, instead of the targets' deny rules.
 * @returns {Promise<object>} The api.
 */
async function loaded(config, targets, permissions) {
	const rules = targets.map((target) => ({ caller: "m.**", target, effect: "deny" }));
	const option = permissions !== undefined ? permissions : targets.length === 0 ? undefined : { mode: "on", policy: "allow", rules };
	const instance = await slothlet({
		base: BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(option === undefined ? {} : { permissions: option })
	});
	// Every node a row reads is loaded first, so a lazy boot answers as an eager one does: the rows compare answers,
	// not loads.
	await instance.reg;
	await instance.data.reg;
	await instance.date;
	await instance.exp;
	await instance.bytes;
	await instance.view;
	return instance;
}

/**
 * Read one op's answer on a fresh instance, outside a run, and shut the instance down.
 * @param {object} config - The mode and runtime of the describe block.
 * @param {string[]} targets - The members to deny, as their api paths.
 * @param {function(object): Promise<string>} op - The reader op.
 * @param {object} [permissions] - An explicit permissions option, instead of the targets' deny rules.
 * @returns {Promise<string>} What the op answered.
 */
async function outside(config, targets, op, permissions) {
	const instance = await loaded(config, targets, permissions);
	try {
		return String(await op(instance));
	} finally {
		if (instance.slothlet?.shutdown) await instance.slothlet.shutdown();
	}
}

/**
 * Read the same answer inside a full run, on a fresh instance, and shut the instance down.
 * @param {object} config - The mode and runtime of the describe block.
 * @param {string[]} targets - The members to deny, as their api paths.
 * @param {function(object): Promise<string>} op - The reader op.
 * @param {object} [permissions] - An explicit permissions option, instead of the targets' deny rules.
 * @returns {Promise<string>} What the op answered in the run.
 */
async function inRun(config, targets, op, permissions) {
	const instance = await loaded(config, targets, permissions);
	try {
		return String(await instance.slothlet.context.run({}, () => op(instance)));
	} finally {
		if (instance.slothlet?.shutdown) await instance.slothlet.shutdown();
	}
}

/** The rows: the reader op, and the literal the outside answers on next. @type {Array<{name: string, call: function(object): Promise<string>, literal: string}>} */
const ROWS = [
	{ name: "a write to count reads back", call: (api) => api.m.countSet(), literal: "5" },
	{ name: "a call that counts reads its own count", call: (api) => api.m.incTwice(), literal: "2" },
	{ name: "a member the run defines reads back", call: (api) => api.m.addFresh(), literal: "1" },
	{ name: "a deletion the run makes is gone", call: (api) => api.m.dropBox(), literal: "false" },
	{ name: "the engine's set and get answer as the object's", call: (api) => api.m.mapSetGet(), literal: "9" },
	{ name: "a brand call over the object answers as the object's", call: (api) => api.m.newMapSize(), literal: "1" },
	{ name: "the engine's forEach answers as the object's", call: (api) => api.m.forEachSum(), literal: "a1" },
	{ name: "the engine's iteration answers as the object's", call: (api) => api.m.iterKeys(), literal: "a" },
	{ name: "a method that writes through this reads its write", call: (api) => api.m.putOp(), literal: "1" },
	{ name: "a method reading a private field answers it", call: (api) => api.m.privateRead(), literal: "7" },
	{ name: "structuredClone accepts the object", call: (api) => api.m.structuredSize(), literal: "1" },
	{ name: "the engine's date members answer as the object's", call: (api) => api.m.dateSetGet(), literal: "1000" },
	{ name: "the engine's exec advances as the object's", call: (api) => api.m.expExec2(), literal: "b,null" },
	{ name: "the engine's subarray answers as the object's", call: (api) => api.m.bytesSub(), literal: "4" },
	{ name: "a write to an element reads back", call: (api) => api.m.bytesIndexWrite(), literal: "8" },
	{ name: "the engine's view members answer as the object's", call: (api) => api.m.viewSetGet(), literal: "7" }
];

/** The listing rows, run with box denied: the listing answers as the object's, whoever is refused a member. */
const LISTING_ROWS = [
	{ name: "JSON.stringify answers as the object's", call: (api) => api.m.regJson(), literal: '{"count":0}' },
	{ name: "a spread answers as the object's", call: (api) => api.m.regSpread(), literal: '{"count":0}' },
	{ name: "Object.keys answers as the object's", call: (api) => api.m.regKeys(), literal: "count" },
	{ name: "for-in answers as the object's", call: (api) => api.m.regForIn(), literal: "count," },
	{ name: "the descriptors list as the object's", call: (api) => api.m.regDescs(), literal: "count" },
	{ name: "a Date's toJSON answers as the object's", call: (api) => api.m.dateJson(), literal: '"1970-01-01T00:00:00.000Z"' },
	{ name: "a write to lastIndex reads back", call: (api) => api.m.expLastIndexSet(), literal: "0" }
];

/** The refusal rows, run with box denied: the denied member is refused, the rest answers. */
const REFUSAL_ROWS = [
	{ name: "the denied member's read is refused", call: (api) => api.m.boxPw(), literal: DENIED },
	{ name: "the denied member's descriptor is refused", call: (api) => api.m.descBox(), literal: DENIED },
	{ name: "a write to the denied member is refused", call: (api) => api.m.writeBox(), literal: DENIED },
	{ name: "a member no rule names answers", call: (api) => api.m.callHi(), literal: "1" }
];

/** The rows at the nested path, run with data.reg.box denied: the deny one folder down is applied. */
const NESTED_ROWS = [
	{ name: "the nested denied member's read is refused", call: (api) => api.m.nestedBoxPw(), literal: DENIED },
	{ name: "the nested denied member's descriptor is refused", call: (api) => api.m.nestedDescBox(), literal: DENIED },
	{ name: "a write to the nested denied member is refused", call: (api) => api.m.nestedWriteBox(), literal: DENIED },
	{ name: "a nested member no rule names answers", call: (api) => api.m.nestedCallHi(), literal: "1" }
];

/**
 * Run one row twice — outside a run and in one — and assert both answers.
 * @param {object} config - The mode and runtime of the describe block.
 * @param {string[]} targets - The members to deny, as their api paths.
 * @param {{name: string, call: function(object): Promise<string>, literal: string}} row - The row.
 * @param {object} [permissions] - An explicit permissions option, instead of the targets' deny rules.
 * @returns {Promise<void>}
 */
async function runRow(config, targets, row, permissions) {
	const fromOutside = await outside(config, targets, row.call, permissions);
	const fromRun = await inRun(config, targets, row.call, permissions);
	expect(fromOutside).toBe(row.literal);
	expect(fromRun).toBe(fromOutside);
}

describe.each(CONFIGS)("a built-in in a run answers as outside one — $mode / $runtime", (config) => {
	it.each(ROWS)("$name", async (row) => {
		await runRow(config, ["reg.hi"], row);
	});

	it.each(LISTING_ROWS)("$name", async (row) => {
		await runRow(config, ["reg.box"], row);
	});

	it.each(REFUSAL_ROWS)("$name", async (row) => {
		await runRow(config, ["reg.box"], row);
	});

	it.each(NESTED_ROWS)("$name", async (row) => {
		await runRow(config, ["data.reg.box"], row);
	});

	it("after a run that wrote and called, the instance holds what it held", async () => {
		const instance = await loaded(config, ["reg.hi"]);
		await instance.slothlet.context.run({}, async () => {
			await instance.m.countSet();
			await instance.m.incTwice();
			await instance.m.addFresh();
			await instance.m.mapSetGet();
		});
		expect(String(await instance.m.instanceState())).toBe('{"count":0,"box":true,"fresh":"none","size":1}');
	});
});

describe.each(CONFIGS)("a built-in in a run answers as outside one — no rule and no permissions — $mode / $runtime", (config) => {
	it("with permissions on and no rule for the reader, the copy is a real Map and the rows hold", async () => {
		const instance = await loaded(config, [], { mode: "on", policy: "allow", rules: [] });
		const isMap = await instance.slothlet.context.run({}, () => instance.m.isMap());
		expect(String(isMap)).toBe("true");
	});

	it.each(ROWS)("$name", async (row) => {
		await runRow(config, [], row, { mode: "on", policy: "allow", rules: [] });
	});

	it.each(ROWS)("$name, with permissions off", async (row) => {
		await runRow(config, [], row);
	});
});
