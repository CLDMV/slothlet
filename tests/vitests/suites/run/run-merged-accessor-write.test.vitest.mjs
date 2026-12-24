/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-merged-accessor-write.test.vitest.mjs
 *	@Date: 2026-12-23T03:51:57-08:00 (1798026717)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T18:47:52-08:00 (1798080472)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write to an accessor a merge brought onto a node follows the object the accessor came from (#1823).
 *
 * @description
 * Fixture `api_test_1823_merged_accessor`:
 * ```
 * pane.mjs          default object: accessors keep, gone, swapped and one under a symbol, and setup() / raw() / writeByModule()
 * pane/pane.mjs     default { folderOnly: 1 }
 * shared.mjs        default object: `me`, made of the functions the folder's `me` is made of
 * shared/shared.mjs default object: `me`
 * ```
 * The file and the folder collide, so the file's accessors are merged onto the folder's node. A write to one is decided
 * as the same write on the object the module holds decides it: where that object holds the accessor the setter runs,
 * where it deleted it the write is a plain data write, and where it replaced it the setter it holds now runs. The rows
 * run on the merge of a file and a folder at the build, and on an object added onto a node through
 * `api.slothlet.api.add()`, for a host write, a write in a run and a module's write through its own `self`.
 *
 * Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/run/run-merged-accessor-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeMerged, makeSharedHolder, SYM } from "../../../../api_tests/api_test_1823_merged_accessor/lib/merged.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1823_merged_accessor");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const COLLISIONS = ["merge", "merge-replace"];

const KEYS = [
	{ label: "an accessor the module kept", key: "keep" },
	{ label: "an accessor the module deleted", key: "gone" },
	{ label: "an accessor the module replaced", key: "swapped" },
	{ label: "a symbol-keyed accessor the module deleted", key: SYM }
];

const STATES = [
	{ label: "intact", tornDown: false },
	{ label: "after the module changed it", tornDown: true }
];

/**
 * What the same write answers on the object the module holds: what a read of the member gives, and the state the
 * setters wrote to.
 * @param {string|symbol} key - The member.
 * @param {boolean} tornDown - Whether the module's teardown ran first.
 * @returns {{read: *, state: object}} The answer.
 */
function twin(key, tornDown) {
	const { obj, state, takeDown } = makeMerged();
	if (tornDown) takeDown();
	obj[key] = 5;
	return { read: obj[key], state: { ...state } };
}

/**
 * Describe the rows for one way of getting the file's accessors onto a node.
 * @param {string} title - What the node is made of.
 * @param {function(object): Promise<{api: object, node: function(): object, state: function(): Promise<object>, setup: function(): Promise<void>}>} loader - Makes the api and the node's handles.
 * @param {boolean} withModule - Whether the module's own writes are tried (the module is in the file).
 * @param {boolean} [lazySymbols=true] - Whether the symbol-keyed accessor is tried in lazy mode.
 * @param {boolean} [symbols=true] - Whether the symbol-keyed accessor is tried at all.
 * @param {string} [symbolIssue] - The issue a symbol-keyed accessor the merge loses is tracked in.
 * @returns {void}
 */
function rowsFor(title, loader, withModule, lazySymbols = true, symbols = true, symbolIssue = "") {
	describe.each(CONFIGS)(`${title} — $mode / $runtime`, (config) => {
		let handles;

		afterEach(async () => {
			if (handles?.api?.slothlet?.shutdown) await handles.api.slothlet.shutdown();
			handles = null;
		});

		const symbolsKept = symbols && (config.mode === "eager" || lazySymbols);
		const keys = KEYS.filter((entry) => typeof entry.key !== "symbol" || symbolsKept);

		// The symbol-keyed accessor is lost by the merge itself, as on next: the rows fail until the issue is fixed.
		if (!symbolsKept) {
			it.fails(`a host write to a symbol-keyed accessor follows the module's setter (${symbolIssue})`, async () => {
				handles = await loader(config);
				const node = handles.node();
				node[SYM] = 5;
				expect({ read: node[SYM], state: await handles.state() }).toEqual(twin(SYM, false));
			});
		}

		describe.each(STATES)("$label", ({ tornDown }) => {
			it.each(keys)("a host write to $label", async ({ key }) => {
				handles = await loader(config);
				if (tornDown) await handles.setup();
				const node = handles.node();
				node[key] = 5;
				const expected = twin(key, tornDown);
				expect({ read: node[key], state: await handles.state() }).toEqual(expected);
			});

			it.each(keys)("a write in a run to $label", async ({ key }) => {
				handles = await loader(config);
				if (tornDown) await handles.setup();
				const read = await handles.api.slothlet.context.run.self({}, (view) => {
					const node = handles.view(view);
					node[key] = 5;
					return node[key];
				});
				const expected = twin(key, tornDown);
				expect({ read, state: await handles.state() }).toEqual({ read: expected.read, state: expected.state });
			});

			if (withModule) {
				it.each(keys)("a module write through its own self to $label", async ({ key }) => {
					handles = await loader(config);
					if (tornDown) await handles.setup();
					const node = handles.node();
					await node.writeByModule(key, 5);
					const expected = twin(key, tornDown);
					expect({ read: node[key], state: await handles.state() }).toEqual(expected);
				});
			}
		});
	});
}

for (const collision of COLLISIONS) {
	rowsFor(
		`a file's accessors merged onto the folder's node at the build (${collision})`,
		async ({ mode, runtime }) => {
			const api = await slothlet({
				base: path.join(FIXTURE, "api"),
				mode,
				runtime,
				silent: true,
				api: { collision: { mode: { initial: collision, api: collision } } }
			});
			await api.pane.folderOnly;
			return {
				api,
				node: () => api.pane,
				view: (view) => view.pane,
				state: () => api.pane.raw(),
				setup: () => api.pane.setup()
			};
		},
		true,
		// A lazy merge of a file and a folder takes the file's string-keyed members only, as it does on next.
		false,
		true,
		"#2334"
	);
}

rowsFor(
	"an addapi file added onto a node through api.slothlet.api.add()",
	async ({ mode, runtime }) => {
		const api = await slothlet({ base: path.join(FIXTURE, "add-base"), mode, runtime, silent: true });
		await api.pane.folderOnly;
		await api.slothlet.api.add("pane", path.join(FIXTURE, "add-mod"));
		await api.pane.folderOnly;
		return {
			api,
			node: () => api.pane,
			view: (view) => view.pane,
			state: () => api.pane.raw(),
			setup: () => api.pane.setup()
		};
	},
	true,
	true,
	// api.slothlet.api.add() takes a file's string-keyed members only, as it does on next.
	false,
	"#2193"
);

describe.each(CONFIGS)("two modules holding one accessor, merged — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	// The file is the existing value, the folder the incoming one: `merge` keeps the existing value on an overlapping key
	// (docs/API-RULES/API-COLLISION-CONDITIONS.md, O01) and `merge-replace` overwrites it (O02). The file's setter stores
	// three times a value, the folder's four times, so a value tells which setter ran.
	const CASES = [
		{
			collision: "merge",
			factor: 3,
			index: 0,
			drop: "dropFile",
			loser: "dropFolder",
			replace: "replaceFile",
			replaceLoser: "replaceFolder"
		},
		{
			collision: "merge-replace",
			factor: 4,
			index: 1,
			drop: "dropFolder",
			loser: "dropFile",
			replace: "replaceFolder",
			replaceLoser: "replaceFile"
		}
	];

	/**
	 * The same write on the object that wins the collision, with `me` deleted or replaced on it, or not.
	 * @param {number} factor - What the winner's setter multiplies by.
	 * @param {"deleted"|"replaced"} [change] - What the winner did to `me`.
	 * @returns {number} What a read of `me` gives after the write.
	 */
	function twinMe(factor, change) {
		const holder = makeSharedHolder(factor);
		if (change === "deleted") delete holder.me;
		if (change === "replaced") {
			Object.defineProperty(holder, "me", {
				get() {
					return this._me;
				},
				set(value) {
					this._me = value;
				},
				enumerable: true,
				configurable: true
			});
		}
		holder.me = 5;
		return holder.me;
	}

	/**
	 * What each object's setters stored: the winner's holds the effect of the write, the other's is untouched.
	 * @param {number} index - Which object wins: 0 the file's, 1 the folder's.
	 * @param {number} effect - What the winner's object stored.
	 * @returns {number[]} The file's and the folder's state.
	 */
	function logsFor(index, effect) {
		const logs = [1, 1];
		logs[index] = effect;
		return logs;
	}

	/**
	 * What the file's and the folder's objects stored, as the setters ran.
	 * @returns {Promise<number[]>} The file's and the folder's state.
	 */
	async function logs() {
		return [await api.shared.rawFile(), await api.shared.rawFolder()];
	}

	/**
	 * Load the fixture under a collision mode.
	 * @param {string} collision - The mode.
	 * @returns {Promise<object>} The api.
	 */
	async function load(collision) {
		api = await slothlet({
			base: path.join(FIXTURE, "api"),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: { initial: collision, api: collision } } }
		});
		await api.shared._me;
		return api;
	}

	/**
	 * The two build modes whose accessor follows the other object than the collision mode names (#2374): eager under
	 * merge-replace follows the file's, lazy under merge follows the folder's.
	 * @param {string} collision - The collision mode.
	 * @returns {boolean} Whether the cell is tracked as an expected failure.
	 */
	function followsTheOther(collision) {
		return (mode === "eager" && collision === "merge-replace") || (mode === "lazy" && collision === "merge");
	}

	describe.each(CASES)("under $collision", ({ collision, factor, index, drop, loser, replace, replaceLoser }) => {
		const tracked = followsTheOther(collision);
		const red = tracked ? it.fails : it;
		const tag = tracked ? " (#2374)" : "";

		red(`the setter runs while both objects hold it${tag}`, async () => {
			await load(collision);
			api.shared.me = 5;
			expect(api.shared.me).toBe(twinMe(factor));
			expect(await logs()).toEqual(logsFor(index, 5 * factor));
		});

		red(`the setter runs, and the loser's does not, when the object that lost deleted its accessor${tag}`, async () => {
			await load(collision);
			await api.shared[loser]();
			api.shared.me = 5;
			expect(api.shared.me).toBe(twinMe(factor));
			expect(await logs()).toEqual(logsFor(index, 5 * factor));
		});

		it("a write is a plain data write when the object that won deleted its accessor", async () => {
			await load(collision);
			await api.shared[drop]();
			api.shared.me = 5;
			expect(api.shared.me).toBe(twinMe(factor, "deleted"));
			expect(await logs()).toEqual([1, 1]);
		});

		red(`the setter its object holds now runs when the object that won replaced its accessor${tag}`, async () => {
			await load(collision);
			await api.shared[replace]();
			api.shared.me = 5;
			expect(api.shared.me).toBe(twinMe(factor, "replaced"));
			expect(await logs()).toEqual(logsFor(index, 5));
		});

		red(`the setter runs when the object that lost replaced its accessor${tag}`, async () => {
			await load(collision);
			await api.shared[replaceLoser]();
			api.shared.me = 5;
			expect(api.shared.me).toBe(twinMe(factor));
			expect(await logs()).toEqual(logsFor(index, 5 * factor));
		});

		// In a run the setter writes the run's own copy of the object, so the instance's state is not read: the value the
		// run reads back tells which setter ran (three times or four times the value).
		it("a write in a run follows the object that won, as it holds the accessor at the start", async () => {
			await load(collision);
			await api.shared[drop]();
			const read = await api.slothlet.context.run.self({}, (view) => {
				view.shared.me = 5;
				return view.shared.me;
			});
			expect(read).toBe(twinMe(factor, "deleted"));
			expect(await logs()).toEqual([1, 1]);
		});

		it("a write in a run runs the setter of the object that won when the object that lost deleted its accessor", async () => {
			await load(collision);
			await api.shared[loser]();
			const read = await api.slothlet.context.run.self({}, (view) => {
				view.shared.me = 5;
				return view.shared.me;
			});
			expect(read).toBe(twinMe(factor));
		});
	});
});

describe.each(CONFIGS)("a merged accessor after the instance reloads — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("a write follows the accessor the rebuilt node holds", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
		await api.pane.folderOnly;
		await api.pane.setup();
		await api.slothlet.reload();
		await api.pane.folderOnly;
		api.pane.keep = 5;
		expect(api.pane.keep).toBe(15);
	});
});
