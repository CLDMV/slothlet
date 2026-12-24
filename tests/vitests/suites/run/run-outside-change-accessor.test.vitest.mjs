/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-outside-change-accessor.test.vitest.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write in a run goes by the accessor an object held when the run started, when a function of another
 * file than the one exporting the object changes it outside the run afterwards (#1823).
 *
 * @description
 * Fixture `api_test_1823_outside_change`. The expected answers come from a plain-JS twin: the same write made on a copy
 * of the object's descriptors taken when the run started.
 *
 * @module tests/vitests/suites/run/run-outside-change-accessor
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { snapshotCounts } from "#helpers/run-snapshot";
import { resolveWrapper, UnifiedWrapper } from "#handlers/unified-wrapper";
import { make } from "../../../../api_tests/api_test_1823_outside_change/lib/state.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1823_outside_change");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const KINDS = ["gs", "so", "go"];
const CHANGES = ["deleted", "replaced", "data", "read-only data"];
const WRITERS = {
	host: (view, kind) => {
		view.w[kind].me = 5;
	},
	"the exporting module": (view, kind) => view.w.put(kind),
	"another module": (view, kind) => view.ctl.write(kind)
};

/**
 * Make a write and say how it ended.
 * @param {function(): *} write - The write.
 * @returns {Promise<string>} `ok`, or the error's name.
 */
async function answer(write) {
	try {
		await write();
		return "ok";
	} catch (error) {
		return error.name;
	}
}

/**
 * What the write answers on plain JavaScript, on the object as it was when the run started.
 * @param {string} kind - The object.
 * @param {string} change - The change made after the start.
 * @returns {Promise<{result: string, log: string[], store: number}>} The answer.
 */
async function twin(kind, change) {
	const values = make();
	const object = values.objects[kind];
	const atStart = Object.create(Object.getPrototypeOf(object), Object.getOwnPropertyDescriptors(object));
	values.change(kind, change);
	const result = await answer(() => {
		atStart.me = 5;
	});
	return { result, log: values.log, store: object.store };
}

/**
 * A promise and the function that settles it.
 * @returns {{p: Promise<void>, go: function(): void}} The gate.
 */
function gate() {
	let go;
	const p = new Promise((resolve) => {
		go = resolve;
	});
	return { p, go };
}

describe.each(CONFIGS)("a change another file made outside an open run — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Open a run, change the object outside it, and write in it.
	 * @param {object} spec - The row.
	 * @returns {Promise<{result: string, log: string[], store: number}>} What happened.
	 */
	async function play({ kind, change, depth, tree, write }) {
		const values = (globalThis.__S1823 = make());
		api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
		for (const name of KINDS) await api.w[name].store;
		const opened = gate();
		const changed = gate();
		const body = async (view) => {
			opened.go();
			await changed.p;
			if (tree) await view.slothlet.api.add(["extra"], path.join(FIXTURE, "extra"));
			return answer(() => write(view, kind));
		};
		const nest = (left) => api.slothlet.context.run.self({}, left <= 1 ? body : () => nest(left - 1));
		const done = nest(depth);
		await opened.p;
		await api.other.change(kind, change);
		changed.go();
		const result = await done;
		return { result, log: values.log, store: values.objects[kind].store };
	}

	describe.each(KINDS)("the %s accessor", (kind) => {
		describe.each(CHANGES)("%s", (change) => {
			it.each([1, 2].flatMap((depth) => Object.keys(WRITERS).map((writer) => [writer, depth])))(
				"a write by %s, %i runs deep, goes by the accessor held at the start",
				async (writer, depth) => {
					expect(await play({ kind, change, depth, write: WRITERS[writer] })).toEqual(await twin(kind, change));
				}
			);

			it("a write in a run given a tree of its own after the change goes by the accessor held at the start", async () => {
				expect(await play({ kind, change, depth: 1, tree: true, write: WRITERS.host })).toEqual(await twin(kind, change));
			});
		});
	});
});

describe.each(CONFIGS)("the accessors saved for the open runs — $mode / $runtime", ({ mode, runtime }) => {
	let api;
	let values;
	const runs = [];

	afterEach(async () => {
		for (const run of runs.splice(0)) await run.close();
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture and each of its members.
	 * @returns {Promise<void>}
	 */
	async function load() {
		values = globalThis.__S1823 = make();
		api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
		for (const name of KINDS) await api.w[name].store;
	}

	/**
	 * Open a run that stays open until it is told to write.
	 * @returns {Promise<{write: function(): Promise<string[]>, close: function(): Promise<void>}>} The run.
	 */
	async function open() {
		const opened = gate();
		const ask = gate();
		let answer;
		const wrote = new Promise((resolve) => (answer = resolve));
		const end = gate();
		const done = api.slothlet.context.run.self({}, async (view) => {
			opened.go();
			await ask.p;
			const before = values.log.length;
			view.w.gs.me = 5;
			answer(values.log.slice(before));
			await end.p;
		});
		await opened.p;
		const run = {
			write: () => {
				ask.go();
				return wrote;
			},
			close: async () => {
				ask.go();
				end.go();
				await done;
				for (let turn = 0; turn < 50 && snapshotCounts().runs !== runs.length; turn++)
					await new Promise((resolve) => setImmediate(resolve));
			}
		};
		runs.push(run);
		return run;
	}

	it("a node a merge emptied onto another is not saved beside it: ten accessors after an add, ten entries", async () => {
		const fixture = path.resolve("api_tests/api_test_1823_listed_once");
		api = await slothlet({ base: path.join(fixture, "api"), mode, runtime, silent: true });
		await api.slothlet.api.add("tree", path.join(fixture, "add"));
		for (let index = 0; index < 10; index++) await api.tree[`n${index}`].me;
		const paths = UnifiedWrapper._savedAccessorPaths(resolveWrapper(api.tree).____slothlet);
		expect(paths.sort()).toEqual(Array.from({ length: 10 }, (_, index) => `tree.n${index}`));
	});

	it("two runs opened at different times each go by the accessor held at their own start", async () => {
		await load();
		const first = await open();
		await api.other.change("gs", "replaced");
		const second = await open();
		await api.other.change("gs", "deleted");
		expect(await first.write()).toEqual(["old"]);
		expect(await second.write()).toEqual(["new"]);
	});

	it("a run opened after a change goes by the new accessor, with no other change since", async () => {
		await load();
		const first = await open();
		await api.other.change("gs", "replaced");
		const second = await open();
		expect(await second.write()).toEqual(["new"]);
		expect(await first.write()).toEqual(["old"]);
	});

	it("what was saved goes when the last run that reads it ends", async () => {
		await load();
		const baseline = snapshotCounts().versions;
		const first = await open();
		const second = await open();
		await api.other.change("gs", "deleted");
		expect(snapshotCounts().versions).toBeGreaterThan(baseline);
		runs.splice(runs.indexOf(first), 1);
		await first.close();
		expect(await second.write()).toEqual(["old"]);
		runs.splice(runs.indexOf(second), 1);
		await second.close();
		expect(snapshotCounts().versions).toBe(baseline);
	});

	it("nothing is saved while no full run is open", async () => {
		await load();
		const baseline = snapshotCounts().versions;
		await api.other.change("gs", "replaced");
		await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.other.change("gs", "deleted") });
		expect(snapshotCounts().versions).toBe(baseline);
	});

	it("200 runs opened and closed in turn leave nothing saved", async () => {
		await load();
		const baseline = snapshotCounts().versions;
		for (let index = 0; index < 200; index++) {
			const run = await open();
			await api.other.change("gs", "replaced");
			runs.splice(runs.indexOf(run), 1);
			await run.close();
		}
		expect(snapshotCounts().versions).toBe(baseline);
	});
});
