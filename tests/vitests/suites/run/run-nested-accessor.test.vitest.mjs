/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-accessor.test.vitest.mjs
 *	@Date: 2026-12-12T13:57:27-08:00 (1797112647)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:57:27-08:00 (1797112647)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In a run inside a run, the accessor of a member acts on the inner run, not on the outer run or the app.
 *
 * @description
 * Fixture `api_test_nested_run_accessor`: module `ns` holds `o` (`set v` and `get v` storing on `this`), `g` (a getter `n` that
 * writes `this.heldN`) and `inst` (an instance of a class with the same accessors); `user` takes a row's steps through its own `self`.
 * Each row's steps run in the innermost of one, two or three full runs (`run.self`): through the run's view, through `self` in a
 * module the run calls, after an `await` and in a timer. The run reads what it wrote; the runs outside it and the app hold what
 * they held, while the run is open and after it, and once it has ended the run outside it takes the same steps and gets the same
 * answers. Rows: a setter and its getter, a compound assignment, a getter that writes, a write with another receiver, an
 * accessor the outer run defined and one the inner run defined. Every expected value is what the same steps answer on plain
 * objects. Eager and lazy; async and live; permissions off and on; with an `api.add` in the inner run, before the steps or after
 * them, and without.
 * @module tests/vitests/suites/run/run-nested-accessor
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { KINDS, defineW, make, snap } from "../../../../api_tests/api_test_nested_run_accessor/lib/ops.mjs";

const BASE = resolve("api_tests/api_test_nested_run_accessor/api");
const EXTRA = resolve("api_tests/api_test_nested_run_accessor/extra");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PLACES = [
	{ name: "a single run", depth: 1 },
	{ name: "a run in a run", depth: 2 },
	{ name: "a run three deep", depth: 3 }
];

/**
 * How the steps are taken in the innermost run.
 * @type {Record<string, function(object, object, string): Promise<Array<*>>>}
 */
const ACCESS = {
	"the run's view": async (api, view, kind) => KINDS[kind].steps(() => view.ns[KINDS[kind].at]),
	"self in a module": async (api, view, kind) => api.user.go(kind),
	"the run's view after an await": async (api, view, kind) => {
		await Promise.resolve();
		await Promise.resolve();
		return KINDS[kind].steps(() => view.ns[KINDS[kind].at]);
	},
	"self in a module after an await": async (api, view, kind) => {
		await Promise.resolve();
		await Promise.resolve();
		return api.user.go(kind);
	},
	"the run's view in a timer": (api, view, kind) =>
		new Promise((resolveStep, reject) => {
			setTimeout(() => {
				try {
					resolveStep(KINDS[kind].steps(() => view.ns[KINDS[kind].at]));
				} catch (error) {
					reject(error);
				}
			}, 1);
		}),
	"self in a module, in a timer": async (api, view, kind) => api.user.later(kind)
};
const VIEW_AND_SELF = ["the run's view", "self in a module"];
const VARIANTS = [
	...Object.keys(ACCESS).map((access) => ({ perm: "off", add: "none", access })),
	...VIEW_AND_SELF.flatMap((access) => ["before", "after"].map((add) => ({ perm: "off", add, access }))),
	...["the run's view", "self in a module", "self in a module, in a timer"].map((access) => ({ perm: "on", add: "none", access })),
	...VIEW_AND_SELF.flatMap((access) => ["before", "after"].map((add) => ({ perm: "on", add, access })))
];

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Boot the fixture and load what the rows read.
 * @param {object} config - The mode and the runtime.
 * @param {string} perm - "off" or "on".
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, perm) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(perm === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
	});
	instances.push(api);
	await api.ns;
	for (const key of ["o", "g", "inst"]) await api.ns[key];
	await api.user;
	return api;
}

const run = (api, fn) => api.slothlet.context.run.self({}, fn);
const withDefined = (row) => {
	const nodes = make();
	if (row.outer) defineW(nodes[row.at]);
	return nodes;
};

/**
 * Open the runs, take the row's steps in the innermost and read what each run and the app hold on the way.
 * @param {object} api - The api.
 * @param {number} depth - How many runs are open, one in another.
 * @param {string} kind - A key of KINDS.
 * @param {object} variant - A VARIANTS entry.
 * @returns {Promise<object>} What the steps answered and what each place held, when.
 */
async function scenario(api, depth, kind, variant) {
	const row = KINDS[kind];
	let opened;
	let failed;
	let release;
	const isOpen = new Promise((resolveOpen, rejectOpen) => {
		opened = resolveOpen;
		failed = rejectOpen;
	});
	const hold = new Promise((resolveHold) => (release = resolveHold));
	const outers = Array.from({ length: depth - 1 }, () => ({}));
	const duringDone = [];
	const level = async (index, view) => {
		if (index === 0 && row.outer) defineW(view.ns[row.at]);
		if (index === depth - 1) {
			try {
				if (variant.add === "before") await api.slothlet.api.add("extra", EXTRA);
				const answer = await ACCESS[variant.access](api, view, kind);
				if (variant.add === "after") await api.slothlet.api.add("extra", EXTRA);
				const held = snap(view.ns);
				opened();
				await hold;
				return { answer, held, heldLate: snap(view.ns) };
			} catch (error) {
				failed(error);
				throw error;
			}
		}
		const seen = outers[index];
		duringDone.push(
			isOpen.then(() => {
				seen.during = snap(view.ns);
			})
		);
		const inner = await run(api, (next) => level(index + 1, next));
		seen.after = snap(view.ns);
		seen.appInside = snap(api.ns);
		seen.again = row.steps(() => view.ns[row.at]);
		seen.afterAgain = snap(view.ns);
		seen.appAfterAgain = snap(api.ns);
		return inner;
	};
	const finished = run(api, (view) => level(0, view));
	finished.catch(() => {});
	let appDuring;
	try {
		await isOpen;
		await Promise.all(duringDone);
		appDuring = snap(api.ns);
	} catch (error) {
		release();
		await finished.catch(() => {});
		throw error;
	}
	release();
	const inner = await finished;
	return { ...inner, outers, appDuring, appAfter: snap(api.ns) };
}

describe.each(CONFIGS)("an accessor in a nested run ($mode, $runtime)", (config) => {
	describe.each(PLACES)("in $name", (place) => {
		describe.each(Object.keys(KINDS))("%s", (kind) => {
			it.each(VARIANTS)("permissions $perm, api.add $add, through $access: it acts on the run alone", async (variant) => {
				const row = KINDS[kind];
				const expected = withDefined(row);
				const answer = row.steps(() => expected[row.at]);
				const innerHeld = snap(expected);
				const outerStart = snap(withDefined(row));
				const untouched = snap(make());
				const api = await boot(config, variant.perm);
				const out = await scenario(api, place.depth, kind, variant);
				expect(out.answer).toEqual(answer);
				expect(out.held).toEqual(innerHeld);
				expect(out.heldLate).toEqual(innerHeld);
				expect(out.appDuring).toEqual(untouched);
				expect(out.appAfter).toEqual(untouched);
				for (const seen of out.outers) {
					expect(seen.during).toEqual(outerStart);
					expect(seen.after).toEqual(outerStart);
					expect(seen.appInside).toEqual(untouched);
					expect(seen.again).toEqual(answer);
					expect(seen.afterAgain).toEqual(innerHeld);
					expect(seen.appAfterAgain).toEqual(untouched);
				}
			});
		});
	});
});
