/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-merged-accessor-function.test.vitest.mjs
 *	@Date: 2026-12-23T08:18:19-08:00 (1798042699)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:18:19-08:00 (1798042699)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write to an accessor a merge brought onto a node follows the object it came from, whatever the merge
 * gave the node and whatever happens after (#1823).
 *
 * @description
 * Fixtures `api_test_1823_merged_function` and `api_test_1823_merged_accessor`. The cells of a file and folder build merge
 * under merge-replace that are still wrong are expected failures naming #2375; every other cell is a normal row.
 * ```
 * fnpane.mjs + fnpane/fnpane.mjs   object with `me` + a function: the node's value becomes the function, `me` stays on it
 * pane/pane.mjs + addfn/addapi.mjs the same, through api.slothlet.api.add()
 * p.mjs + one (api.add, id "one")  `me` comes onto p from the module "one", which is reloaded, or p is
 * pane.mjs + pane/pane.mjs         accessors merged onto a node; the module changes them after a run opened (`deny-api` is the same pair alone, for the permission rows)
 * ```
 * Each write is checked against the same write on the object the module holds: what a read gives, and what the setters
 * stored. Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/run/run-merged-accessor-function
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeObj } from "../../../../api_tests/api_test_1823_merged_function/lib/fn.mjs";
import { makeMerged, SYM } from "../../../../api_tests/api_test_1823_merged_accessor/lib/merged.mjs";

const FN_FIXTURE = path.resolve("api_tests/api_test_1823_merged_function");
const ACCESSOR_FIXTURE = path.resolve("api_tests/api_test_1823_merged_accessor");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const COLLISIONS = ["merge", "merge-replace"];

const CHANGES = [
	{ label: "intact", change: undefined },
	{ label: "deleted by the module", change: "drop" },
	{ label: "replaced by the module", change: "replace" }
];

/**
 * The same write on the object the module holds.
 * @param {"drop"|"replace"|undefined} change - What the module did to `me` first.
 * @returns {{read: number, state: object}} What a read gives and what the setters stored.
 */
function twinMe(change) {
	const { obj, state } = makeObj();
	if (change) obj[change]();
	obj.me = 5;
	return { read: obj.me, state: { ...state } };
}

/**
 * Open a full-isolation run, make a change from outside it once it is open, and let the run's code go on.
 * @param {object} api - The api.
 * @param {function(object): *} body - The run's code, handed the run's view.
 * @param {function(): *} change - The change made from outside, after the run opened.
 * @returns {Promise<*>} What the code answered.
 */
async function changedAfterOpen(api, body, change) {
	let opened;
	let release;
	const open = new Promise((resolve) => (opened = resolve));
	const go = new Promise((resolve) => (release = resolve));
	const running = api.slothlet.context.run.self({}, async (view) => {
		opened();
		await go;
		return body(view);
	});
	await open;
	await change();
	release();
	return running;
}

/**
 * Describe the rows for a node a merge gave a function.
 * @param {string} title - What the node is made of.
 * @param {function(object, string): Promise<{api: object, node: function(): object, view: function(object): object}>} loader - Makes the api and the node's handles.
 * @param {function(object, string, (string|undefined)): boolean} [tracked] - Whether a cell is an expected failure, by config, collision mode and change.
 * @returns {void}
 */
function functionRows(title, loader, tracked = () => false) {
	/**
	 * The row function for a cell: an expected failure where it is tracked.
	 * @param {object} config - The mode and runtime.
	 * @param {string} collision - The collision mode.
	 * @param {string|undefined} change - What the module did to `me`.
	 * @returns {function(string, function(): Promise<void>): void} `it`, or `it.fails` with the issue in the title.
	 */
	const cell = (config, collision, change) => (name, body) =>
		tracked(config, collision, change) ? it.fails(`${name} (#2375)`, body) : it(name, body);
	describe.each(CONFIGS)(`${title} — $mode / $runtime`, (config) => {
		describe.each(COLLISIONS)("under %s", (collision) => {
			let handles;

			afterEach(async () => {
				if (handles?.api?.slothlet?.shutdown) await handles.api.slothlet.shutdown();
				handles = null;
			});

			describe.each(CHANGES)("$label", ({ change }) => {
				cell(
					config,
					collision,
					change
				)("a host write follows the accessor", async () => {
					handles = await loader(config, collision);
					const node = handles.node();
					if (change) await node[change]();
					node.me = 5;
					expect({ read: node.me, state: await node.raw() }).toEqual(twinMe(change));
				});

				cell(
					config,
					collision,
					change
				)("a write in a run follows the accessor", async () => {
					handles = await loader(config, collision);
					if (change) await handles.node()[change]();
					const read = await handles.api.slothlet.context.run.self({}, (view) => {
						handles.view(view).me = 5;
						return handles.view(view).me;
					});
					expect({ read, state: await handles.node().raw() }).toEqual(twinMe(change));
				});

				cell(
					config,
					collision,
					change
				)("a module write through its own self follows the accessor", async () => {
					handles = await loader(config, collision);
					const node = handles.node();
					if (change) await node[change]();
					await node.writeByModule(5);
					expect({ read: node.me, state: await node.raw() }).toEqual(twinMe(change));
				});
			});
		});
	});
}

functionRows(
	"a file's object merged with the folder's function at the build",
	async ({ mode, runtime }, collision) => {
		const api = await slothlet({
			base: path.join(FN_FIXTURE, "api"),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: { initial: collision, api: collision } } }
		});
		await api.fnpane.raw;
		return { api, node: () => api.fnpane, view: (view) => view.fnpane };
	},
	// A build merge under merge-replace takes the file's accessor as data, or keeps the creator's (#2375): eager follows the
	// accessor while the module holds it and not once it deleted it, lazy keeps deciding after the module deleted or replaced it.
	(config, collision, change) =>
		collision === "merge-replace" && ((config.mode === "eager" && change !== "drop") || (config.mode === "lazy" && change !== undefined))
);

functionRows("a function added onto a node holding an object", async ({ mode, runtime }, collision) => {
	const api = await slothlet({
		base: path.join(FN_FIXTURE, "add-base"),
		mode,
		runtime,
		silent: true,
		api: { collision: { mode: { initial: collision, api: collision } } }
	});
	await api.pane.raw;
	await api.slothlet.api.add("pane", path.join(FN_FIXTURE, "add-mod"));
	await api.pane.raw;
	return { api, node: () => api.pane, view: (view) => view.pane };
});

/**
 * The same write on the object the module holds, with the module's teardown applied or not.
 * @param {string|symbol} key - The member.
 * @param {boolean} tornDown - Whether the teardown ran first.
 * @returns {{read: *, state: object}} What a read gives and what the setters stored.
 */
function twinPane(key, tornDown) {
	const { obj, state, takeDown } = makeMerged();
	if (tornDown) takeDown();
	obj[key] = 5;
	return { read: obj[key], state: { ...state } };
}

describe.each(CONFIGS)("a change the module makes after a run opened, on a merged node — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	const WAYS = [
		{
			title: "an object added through api.slothlet.api.add()",
			symbols: false,
			async load() {
				api = await slothlet({ base: path.join(ACCESSOR_FIXTURE, "add-base"), mode, runtime, silent: true });
				await api.pane.folderOnly;
				await api.slothlet.api.add("pane", path.join(ACCESSOR_FIXTURE, "add-mod"));
				await api.pane.folderOnly;
			}
		},
		{
			title: "a file and a folder merged at the build",
			symbols: true,
			async load() {
				api = await slothlet({ base: path.join(ACCESSOR_FIXTURE, "api"), mode, runtime, silent: true });
				await api.pane.folderOnly;
			}
		}
	];

	describe.each(WAYS)("$title", (way) => {
		const keys = ["keep", "gone", "swapped", ...(way.symbols && mode === "eager" ? [SYM] : [])];

		it.each(keys)("a host write in the run to %s is decided by the accessor the run started with", async (key) => {
			await way.load();
			const read = await changedAfterOpen(
				api,
				(view) => {
					view.pane[key] = 5;
					return view.pane[key];
				},
				() => api.pane.setup()
			);
			const expected = twinPane(key, false);
			expect({ read, state: await api.pane.raw() }).toEqual(expected);
		});

		it.each(keys)("a module write in the run to %s is decided by the accessor the run started with", async (key) => {
			await way.load();
			await changedAfterOpen(
				api,
				(view) => view.pane.writeByModule(key, 5),
				() => api.pane.setup()
			);
			const expected = twinPane(key, false);
			expect({ read: api.pane[key], state: await api.pane.raw() }).toEqual({ read: expected.read, state: expected.state });
		});
	});
});

describe.each(CONFIGS)("a merged node after a reload — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Add the module "one" onto `p` and reload.
	 * @param {string} target - What is reloaded: "one" or "p".
	 * @returns {Promise<void>}
	 */
	async function loadAndReload(target) {
		api = await slothlet({
			base: path.join(FN_FIXTURE, "reload-base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: { initial: "merge", api: "merge" } } }
		});
		await api.p.baseOnly();
		await api.slothlet.api.add("p", path.join(FN_FIXTURE, "reload-add"), { id: "one" });
		await api.p.raw();
		await api.slothlet.api.reload(target);
		await api.p.raw();
	}

	describe.each(["one", "p"])("after reload(%s)", (target) => {
		describe.each(CHANGES)("$label", ({ change }) => {
			it("a host write follows the accessor the reloaded module holds", async () => {
				await loadAndReload(target);
				if (change) await api.p[change]();
				api.p.me = 5;
				expect({ read: api.p.me, state: await api.p.raw() }).toEqual(twinMe(change));
			});

			it("a write in a run follows the accessor the reloaded module holds", async () => {
				await loadAndReload(target);
				if (change) await api.p[change]();
				const read = await api.slothlet.context.run.self({}, (view) => {
					view.p.me = 5;
					return view.p.me;
				});
				expect({ read, state: await api.p.raw() }).toEqual(twinMe(change));
			});
		});
	});
});

describe.each(CONFIGS)("a write the permissions refuse, the caller alternating — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("every module write is refused whichever key or flow it comes from, and the module's state does not change", async () => {
		api = await slothlet({
			base: path.join(ACCESSOR_FIXTURE, "deny-api"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", rules: [{ caller: "**", target: "**:write", effect: "deny" }] }
		});
		await api.pane.folderOnly;
		const before = await api.pane.raw();
		const callers = [
			(key) => api.pane.writeByModule(key, 5),
			(key) => api.slothlet.context.run.self({}, () => api.pane.writeByModule(key, 5)),
			(key) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, () => api.pane.writeByModule(key, 5)))
		];
		for (let turn = 0; turn < 6; turn++) {
			const key = turn % 2 === 0 ? "keep" : "swapped";
			await expect(Promise.resolve().then(() => callers[turn % callers.length](key))).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.pane.raw()).toEqual(before);
		}
	});
});
