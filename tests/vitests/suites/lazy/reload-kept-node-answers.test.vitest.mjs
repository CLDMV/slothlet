/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-node-answers.test.vitest.mjs
 *	@Date: 2026-12-13T02:20:00-08:00 (1797157200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T16:24:30-08:00 (1797207870)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node kept across a reload answers as eager mode's does (#1302): the same keep, the same reload and
 * the same steps run on a lazy api and on an eager twin built from the same files, and the answers compare.
 *
 * @description
 * Fixture (written at run time): `ns/a.mjs` (a file with named exports), `deep/inner/a.mjs` (a file in a folder in a
 * folder), `callf/index.mjs` (a callable folder), `def.mjs` (a default object), `arr.mjs` (a default array),
 * `inst.mjs` (a default class instance), `flat/x.mjs` (a flattened function leaf), `change/later.mjs` and
 * `members/moving.mjs` (rewritten between the load and the reload). Eager mode is the reference: whatever it answers
 * after the same reload, lazy mode answers too.
 * @module tests/vitests/suites/lazy/reload-kept-node-answers
 */

import path from "node:path";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-node-answers");
const BASE = path.join(ROOT, "api");

/** The files, as `<path>: <content>`. */
const FILES = {
	"ns/a.mjs": 'export function f() {\n\treturn "ns-f";\n}\nexport const v = "ns-v";\n',
	"ns/b.mjs": 'export function g() {\n\treturn "b1";\n}\n',
	"flat/x.mjs": 'export function x() {\n\treturn "flat-x";\n}\n',
	"deep/inner/a.mjs": 'export function f() {\n\treturn "deep-f";\n}\nexport const v = "deep-v";\n',
	"callf/index.mjs": 'export default () => "callf-call";\n',
	"def.mjs": 'export default {\n\tf() {\n\t\treturn "def-f";\n\t},\n\tv: "def-v"\n};\n',
	"arr.mjs": "export default [10, 20, 30];\n",
	"inst.mjs":
		'class Holder {\n\tf() {\n\t\treturn "inst-f";\n\t}\n\tget v() {\n\t\treturn "inst-v";\n\t}\n}\nexport default new Holder();\n',
	"made.mjs": 'export const m = "made";\n',
	"change/later.mjs": 'export function f() {\n\treturn "old-f";\n}\n',
	"members/moving.mjs": 'export function f() {\n\treturn "moving-f";\n}\nexport function gone() {\n\treturn "gone-f";\n}\n'
};

/** The rewritten contents for the change and gained/lost rows. */
const REWRITTEN = {
	"change/later.mjs": 'export function f() {\n\treturn "new-f";\n}\n',
	"members/moving.mjs": 'export function f() {\n\treturn "moving-f";\n}\nexport function added() {\n\treturn "added-f";\n}\n'
};

/** The file a run's own tree is made from: outside the api dir, so the add's path is a new one. */
const OWN_TREE_FILE = path.join(ROOT, "own-tree.mjs");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [name, content] of Object.entries(FILES)) {
		mkdirSync(path.dirname(path.join(BASE, name)), { recursive: true });
		writeFileSync(path.join(BASE, name), content);
	}
	writeFileSync(OWN_TREE_FILE, 'export const m = "own";\n');
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} What it answered, or the error's constructor name.
 */
function attempt(step) {
	try {
		return step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

/**
 * Run an async step and report its outcome.
 * @param {function(): Promise<*>} step - The step.
 * @returns {Promise<*>} What it answered, or the error's constructor name.
 */
async function attemptAsync(step) {
	try {
		return await step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

/**
 * One answer, comparable across two apis: primitives as they are, a function by its call, an object by its `mark`.
 * @param {*} value - What a step answered.
 * @returns {string} The comparable form.
 */
function classify(value) {
	if (value === undefined) return "undefined";
	if (typeof value === "function") {
		try {
			return `fn:${JSON.stringify(value())}`;
		} catch (error) {
			return `fn-throws:${error?.constructor?.name ?? String(error)}`;
		}
	}
	if (value !== null && typeof value === "object") {
		try {
			return `obj:${JSON.stringify(value.mark ?? "unmarked")}`;
		} catch {
			return "obj-unreadable";
		}
	}
	return JSON.stringify(value);
}

/**
 * The kept-node shapes: the api path, how the node is kept, and the steps that read it.
 * @returns {Array<{name: string, path: string, parent: string|null, walk: (api: object) => Promise<*>, steps: (node: object) => object}>}
 *   Each shape.
 */
const SHAPES = [
	{
		name: "a file in a folder",
		path: "ns.a",
		parent: "ns",
		walk: async (api) => api.ns.a,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node.f())),
				awaited: await attemptAsync(async () => {
					await node;
					return classify(node.f());
				}),
				read: attempt(() => classify(node.v)),
				write: attempt(() => {
					node.v = "written";
					return classify(node.v);
				}),
				keys: attempt(() => JSON.stringify(Object.keys(node)))
			};
		}
	},
	{
		name: "a file in a folder in a folder",
		path: "deep.inner.a",
		parent: "deep.inner",
		walk: async (api) => api.deep.inner.a,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node.f())),
				awaited: await attemptAsync(async () => {
					await node;
					return classify(node.f());
				}),
				read: attempt(() => classify(node.v)),
				write: attempt(() => {
					node.v = "written";
					return classify(node.v);
				}),
				keys: attempt(() => JSON.stringify(Object.keys(node)))
			};
		}
	},
	{
		name: "a callable folder",
		path: "callf",
		parent: null,
		walk: async (api) => api.callf,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node())),
				awaited: await attemptAsync(async () => {
					await node;
					return classify(node());
				}),
				read: "no member to read",
				write: "no member to write",
				keys: attempt(() => JSON.stringify(Object.keys(node)))
			};
		}
	},
	{
		name: "a file with a default object",
		path: "def",
		parent: null,
		walk: async (api) => api.def,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node.f())),
				awaited: await attemptAsync(async () => {
					await node;
					return classify(node.f());
				}),
				read: attempt(() => classify(node.v)),
				write: attempt(() => {
					node.v = "written";
					return classify(node.v);
				}),
				keys: attempt(() => JSON.stringify(Object.keys(node)))
			};
		}
	},
	{
		name: "a file with a default array",
		path: "arr",
		parent: null,
		walk: async (api) => api.arr,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node[1])),
				awaited: await attemptAsync(async () => {
					await node;
					return classify(node[1]);
				}),
				read: attempt(() => classify(node.length)),
				write: attempt(() => {
					node[1] = 99;
					return classify(node[1]);
				}),
				keys: attempt(() => JSON.stringify(Object.keys(node)))
			};
		}
	},
	{
		name: "a file with a default class instance",
		path: "inst",
		parent: null,
		walk: async (api) => api.inst,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node.f())),
				awaited: await attemptAsync(async () => {
					await node;
					return classify(node.f());
				}),
				read: attempt(() => classify(node.v)),
				write: attempt(() => {
					node.v = "written";
					return classify(node.v);
				}),
				keys: attempt(() => JSON.stringify(Object.keys(node)))
			};
		}
	},
	{
		name: "a flattened function leaf",
		path: "flat.x",
		parent: "flat",
		walk: async (api) => api.flat.x,
		steps: async (node) => {
			await node;
			return {
				call: attempt(() => classify(node()))
			};
		}
	}
];

/** The shapes for the rows about files rewritten between the load and the reload. */
const CHANGE_SHAPE = {
	name: "a changed file",
	path: "change.later",
	parent: "change",
	walk: async (api) => api.change.later,
	steps: async (node) => {
		await node;
		return {
			call: attempt(() => classify(node.f())),
			awaited: await attemptAsync(async () => {
				await node;
				return classify(node.f());
			})
		};
	}
};

/** The shape for the gained/lost-member rows. */
const MEMBERS_SHAPE = {
	name: "a file that gained and lost members",
	path: "members.moving",
	parent: "members",
	walk: async (api) => api.members.moving,
	steps: async (node) => {
		await node;
		return {
			call: attempt(() => classify(node.f())),
			gained: attempt(() => classify(node.added?.())),
			lost: attempt(() => classify(node.gone?.())),
			keys: attempt(() => JSON.stringify(Object.keys(node)))
		};
	}
};

/** The second content of ns/a.mjs and deep/inner/a.mjs: the same exports, fresh values. */

const V2 = 'export function f() {\n\treturn "v2";\n}\nexport const v = 2;\n';

/** The modes the rows run: eager is the reference every answer compares against. */
const CONFIGS = [
	{ mode: "eager", runtime: "async", name: "eager async" },
	{ mode: "eager", runtime: "live", name: "eager live" },
	{ mode: "lazy", runtime: "async", name: "lazy async" },
	{ mode: "lazy", runtime: "live", name: "lazy live" }
];

describe.each(CONFIGS)("a node kept across a reload answers as eager mode's does (#1302) > $name", ({ mode, runtime }) => {
	/** @type {object|undefined} The api under test. */
	let api;
	/** @type {object|undefined} The eager twin the answers compare against. */
	let twin;
	/** @type {object|undefined} The eager twin's kept node. */
	let twinNode;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		await twin?.slothlet.shutdown();
		api = null;
		twin = null;
		twinNode = null;
	});

	/**
	 * Load the api under test and the eager twin of the same files.
	 * @returns {Promise<object>} The api under test.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		twin = await slothlet({ base: BASE, mode: "eager", runtime, silent: true });
		return api;
	}

	/**
	 * Keep a node on both apis the way the row names, then compare the steps after the reloads.
	 * @param {object} shape - The kept-node shape.
	 * @param {string} how - "after" (await the load, then keep) or "before" (keep, then await).
	 * @returns {Promise<{node: object, twinNode: object}>} Both kept nodes.
	 */
	async function keep(shape, how) {
		if (how === "after") {
			await shape.walk(api);
			await shape.walk(twin);
		}
		const node = await shape.walk(api);
		twinNode = await shape.walk(twin);
		if (how === "before") {
			await node;
			await twinNode;
		}
		return { node, twinNode };
	}

	/**
	 * Reload both apis the same way and compare the steps on the kept nodes.
	 * @param {object} shape - The kept-node shape.
	 * @param {object} kept - Both kept nodes.
	 * @param {string|null} target - The reload path, or null for everything.
	 * @returns {Promise<void>} The rows assert inside.
	 */
	async function reloadAndCompare(shape, kept, target) {
		if (target === null) await api.slothlet.reload();
		else await api.slothlet.api.reload(target);
		if (target === null) await twin.slothlet.reload();
		else await twin.slothlet.api.reload(target);
		const answers = await shape.steps(kept.node);
		const twinAnswers = await shape.steps(kept.twinNode);
		for (const field of Object.keys(answers)) {
			expect(answers[field], `${field} after reload ${target ?? "everything"}`).toEqual(twinAnswers[field]);
		}
	}

	for (const shape of SHAPES) {
		it(`${shape.name}: kept after the load, the reload of the path, its parent and everything answer as eager's does`, async () => {
			await load();
			const kept = await keep(shape, "after");
			await reloadAndCompare(shape, kept, shape.path);
			await reloadAndCompare(shape, kept, shape.parent);
			await reloadAndCompare(shape, kept, null);
		});

		it(`${shape.name}: kept before the load survives the reload as eager's does`, async () => {
			await load();
			const kept = await keep(shape, "before");
			await reloadAndCompare(shape, kept, shape.path);
		});

		it(`${shape.name}: kept through two reloads answers as eager's does`, async () => {
			await load();
			const kept = await keep(shape, "after");
			await reloadAndCompare(shape, kept, shape.path);
			await reloadAndCompare(shape, kept, shape.path);
		});
	}

	it("a file that changed between the load and the reload answers as eager's does", async () => {
		await load();
		const kept = await keep(CHANGE_SHAPE, "after");
		writeFileSync(path.join(BASE, "change/later.mjs"), REWRITTEN["change/later.mjs"]);
		await reloadAndCompare(CHANGE_SHAPE, kept, "change.later");
	});

	// #1427 is the eager reload's bug: the eager twin's kept node keeps members the file no longer exports, so
	// the rows only fail lazy, where the lazy kept node answers the current set the eager reference does not.
	(mode === "lazy" ? it.fails : it)("a file that gained a member and a file that lost one answer as eager's does (#1427)", async () => {
		// Fails for its own reason, not this fix's (#1427): the eager reference's kept node keeps members across
		// reloads — the eager reload reuses the wrapper and never re-derives the member set, so a removed member
		// survives and an added one persists past its removal (after the rewrite's reload the eager kept node
		// still answers gone, and after the restore's reload it still answers added). The lazy kept node answers
		// the current set, which is what following the successor means, so the lazy configs differ from the
		// eager reference and fail on it.
		await load();
		const kept = await keep(MEMBERS_SHAPE, "after");
		writeFileSync(path.join(BASE, "members/moving.mjs"), REWRITTEN["members/moving.mjs"]);
		await reloadAndCompare(MEMBERS_SHAPE, kept, "members.moving");
		writeFileSync(path.join(BASE, "members/moving.mjs"), FILES["members/moving.mjs"]);
		await reloadAndCompare(MEMBERS_SHAPE, kept, "members.moving");
	});
});

/**
 * What a kept file node answers: its call awaited and its read, or the throw's constructor name — the shape the
 * eager reference and the rows compare.
 * @param {object} node - The node.
 * @returns {Promise<{call: string, read: string}>} Both answers.
 */
async function keptAnswers(node) {
	await node;
	let call;
	let v;
	try {
		call = JSON.stringify(await node.f());
	} catch (error) {
		call = `throw:${error?.constructor?.name}`;
	}
	try {
		v = JSON.stringify(node.v);
	} catch (error) {
		v = `throw:${error?.constructor?.name}`;
	}
	return { call, v };
}

/** The places a kept reference is read in, as the run-tree rows name them. */
const RUN_PLACES = [
	{ name: "outside a run", run: null },
	{ name: "in a full run", run: "plain" },
	{ name: "in a full run with a tree of its own", run: "ownTree" },
	{ name: "in a full run nested in another", run: "nested" }
];

/** The reloads the kept reference follows: of the path, of the parent, of everything. */
const KEPT_RELOADS = [
	{ name: "a reload of the path", target: "ns.a" },
	{ name: "a reload of the parent", target: "ns" },
	{ name: "a reload of everything", target: null }
];

describe.each(CONFIGS)("a kept reference follows a changed file into every run (#1302) > $name", ({ mode, runtime }) => {
	/** @type {object|undefined} The api under test. */
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the api and keep its ns.a.
	 * @returns {Promise<object>} The kept node.
	 */
	async function loadKept() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.a;
		const node = api.ns.a;
		await node;
		return node;
	}

	/**
	 * Where the kept reference is read in `place`: outside a run the reference itself; inside one, the run's own
	 * view of its path (`self: true` hands `fn` the run's view), which is the run's copy of the node — what the
	 * run's tree holds for it once the run has a tree of its own. The add's path is one the api does not hold, so
	 * the add gives the run a tree of its own (a path the api already holds does not).
	 * @param {object} node - The kept node.
	 * @param {object} place - The place, from RUN_PLACES.
	 * @returns {Promise<{call: string, read: string}>} Both answers.
	 */
	async function answersAt(node, place) {
		if (place.run === null) return keptAnswers(node);
		const open = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn });
		const inRun = async (view) => {
			await api.slothlet.api.add("runmade", OWN_TREE_FILE);
			return keptAnswers(view.ns.a);
		};
		if (place.run === "nested") return open(async () => open(inRun));
		return open(inRun);
	}

	for (const reload of KEPT_RELOADS) {
		for (const place of RUN_PLACES) {
			it(`after ${reload.name}, the kept reference answers the fresh file ${place.name}`, async () => {
				const node = await loadKept();
				writeFileSync(path.join(BASE, "ns/a.mjs"), V2);
				if (reload.target === null) await api.slothlet.reload();
				else await api.slothlet.api.reload(reload.target);
				const answers = await answersAt(node, place);
				const fresh = await keptAnswers(api.ns.a);
				expect(answers).toEqual(fresh);
			});
		}
	}
});

describe.each(CONFIGS)("a kept reference at every level follows a file changed deep down (#1302) > $name", ({ mode, runtime }) => {
	/** @type {object|undefined} The api under test. */
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/** The levels a kept reference is held at, from the top folder down to the file, each captured before the load below it is awaited. */
	const LEVELS = [
		{ name: "the top folder", get: (instance) => instance.deep },
		{ name: "the inner folder", get: (instance) => instance.deep.inner },
		{ name: "the file", get: (instance) => instance.deep.inner.a }
	];

	for (const reload of [
		{ name: "a reload of the top folder", target: "deep" },
		{ name: "a reload of the inner folder", target: "deep.inner" },
		{ name: "a reload of everything", target: null }
	]) {
		it(`after ${reload.name}, every level kept answers what the fresh read of its path does`, async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			// The references are captured before any of them is awaited, the way module code holds a folder it is
			// walking down: the leaf is what the module awaits, the folders are stand-ins it holds on to.
			const keptLevels = {};
			for (const level of LEVELS) keptLevels[level.name] = level.get(api);
			await keptLevels["the file"];
			writeFileSync(path.join(BASE, "deep/inner/a.mjs"), V2);
			if (reload.target === null) await api.slothlet.reload();
			else await api.slothlet.api.reload(reload.target);
			for (const level of LEVELS) {
				expect(await keptAnswers(keptLevels[level.name]), `${level.name} after reload ${reload.target ?? "everything"}`).toEqual(
					await keptAnswers(level.get(api))
				);
			}
		});
	}
});

describe.each(CONFIGS)(
	"a kept reference to a file the reload removed answers as one api.remove left (#1302) > $name",
	({ mode, runtime }) => {
		/**
		 * Load an api of the mode, keep its ns.a, and answer what the kept reference holds once the file is gone and
		 * either a reload ran or the node was removed.
		 * @param {string} how - "reload path", "reload parent" or "remove".
		 * @returns {Promise<{call: string, read: string}>} What the kept reference answers.
		 */
		async function keptAfter(how) {
			const instance = await slothlet({ base: BASE, mode, runtime, silent: true });
			await instance.ns.a;
			const node = instance.ns.a;
			await node;
			rmSync(path.join(BASE, "ns/a.mjs"));
			if (how === "reload path") await instance.slothlet.api.reload("ns.a");
			else if (how === "reload parent") await instance.slothlet.api.reload("ns");
			else await instance.slothlet.api.remove("ns.a");
			const answers = await keptAnswers(node);
			await instance.slothlet.shutdown();
			// The file is back for the rows after this one: the fixture is the suite's own, shared by every row.
			writeFileSync(path.join(BASE, "ns/a.mjs"), FILES["ns/a.mjs"]);
			return answers;
		}

		for (const [name, how] of [
			["a reload of the path", "reload path"],
			["a reload of the parent", "reload parent"]
		]) {
			// The comparison is within the mode: what a reload leaves the kept reference must be what api.remove
			// leaves it. Eager mode fails for its own reason, not this fix's (#1427): the eager reload reuses the
			// wrapper and never re-derives the tree from the folder, so a file the reload no longer finds keeps
			// answering as it did — the same wrapper-reuse gap that keeps members past their removal there.
			(mode === "eager" ? it.fails : it)(`after ${name}, the kept reference answers what api.remove leaves`, async () => {
				const removeAnswer = await keptAfter("remove");
				const reloadAnswer = await keptAfter(how);
				expect(reloadAnswer).toEqual(removeAnswer);
			});
		}
	}
);

/**
 * The run-view repro for a held re-pointed reference: it runs alone in a plain node process with the dev condition,
 * from a temp copy of the fixture (the probe rewrites the fixture's files, and the copy keeps the committed ones
 * intact). Inside the test runner a read of the same paths answers fresh even before the fix — the runner's module
 * environment differs — so the rows over it are the ones that fail while the repro's answers are stale.
 */
const RUNVIEW_FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_kept_runview");
const RUNVIEW_ROOT = path.join(process.cwd(), "tmp", "reload-kept-runview");
const RUNVIEW_PROBE = path.join(RUNVIEW_ROOT, "runview.mjs");

describe.each(CONFIGS)(
	"a kept reference read in a run answers the fresh file as a plain process answers (#1302) > $name",
	({ mode, runtime }) => {
		beforeAll(() => {
			rmSync(RUNVIEW_ROOT, { recursive: true, force: true });
			mkdirSync(path.dirname(RUNVIEW_ROOT), { recursive: true });
			cpSync(RUNVIEW_FIXTURE, RUNVIEW_ROOT, { recursive: true });
		});

		afterAll(() => {
			rmSync(RUNVIEW_ROOT, { recursive: true, force: true });
		});

		it("the kept reference answers the fresh file in every run place, at every kept depth", async () => {
			const run = spawnSync(process.execPath, ["--conditions=slothlet-dev", RUNVIEW_PROBE, mode, runtime], {
				encoding: "utf8",
				timeout: 300_000
			});
			expect(run.stderr).toBe("");
			const report = JSON.parse(
				run.stdout
					.trim()
					.split(/\r?\n/)
					.filter((line) => line.startsWith("{"))
					.pop()
			);
			for (const [reload, places] of Object.entries(report.b1)) {
				// A reload of the path or the parent must leave the kept reference answering the fresh file wherever it
				// is read. A full reload orphans the kept reference outside runs in both modes — eager mode's kept
				// reference keeps the value it held too — so those two places answer what it held before; inside a run
				// (the run's own tree reads the tree as it is now) it answers the fresh file in both modes.
				for (const place of ["outside", "plain", "ownTree", "nested"]) {
					const want = reload === "full" && (place === "outside" || place === "plain") ? places.before : places.fresh;
					expect(places[place], `a kept ns.a reference after reload(${reload}) read ${place}`).toEqual(want);
				}
			}
			for (const [reload, levels] of Object.entries(report.b2)) {
				// The kept leaf follows the fresh file after a reload of the top folder or the inner one; a full reload
				// orphans it in both modes (eager mode's kept leaf keeps its value too), so it answers what it held.
				const wantLeaf = reload === "full" ? levels.beforeLeaf : levels.freshLeaf;
				expect(levels.top, `a kept deep reference after reload(${reload})`).toEqual(levels.freshTop);
				expect(levels.inner, `a kept deep.inner reference after reload(${reload})`).toEqual(levels.freshInner);
				expect(levels.leaf, `a kept deep.inner.a reference after reload(${reload})`).toEqual(wantLeaf);
			}
		}, 300_000);
	}
);

/**
 * The release probe for a held re-pointed child: it runs alone with `--expose-gc` and the dev condition, from a
 * temp copy of the fixture (the probe rewrites the fixture's file, and the copy keeps the committed one intact).
 */
const COLLECTED_FIXTURE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_reload_kept_collected"
);
const COLLECTED_ROOT = path.join(process.cwd(), "tmp", "reload-kept-collected");
const COLLECTED_PROBE = path.join(COLLECTED_ROOT, "collected.mjs");

describe("a held re-pointed child releases the replaced wrapper's module-object records (#1302)", () => {
	beforeAll(() => {
		rmSync(COLLECTED_ROOT, { recursive: true, force: true });
		mkdirSync(path.dirname(COLLECTED_ROOT), { recursive: true });
		cpSync(COLLECTED_FIXTURE, COLLECTED_ROOT, { recursive: true });
	});

	afterAll(() => {
		rmSync(COLLECTED_ROOT, { recursive: true, force: true });
	});

	it.each(["async", "live"])(
		"lazy %s: the replaced wrapper is collected once the reference is dropped",
		(runtime) => {
			const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", COLLECTED_PROBE, runtime, "lazy"], {
				encoding: "utf8",
				timeout: 60_000
			});
			expect(run.stderr).toBe("");
			// The re-point's contract is to release what an invalidation releases; at the record level that is the
			// replaced wrapper's module-object records. In this lazy shape no node fronts the module object (a lazy
			// node is built before its file loads), so the release has no record to give up here and the wrapper is
			// collected however the release answers — measured: with the release itself stubbed the wrapper is
			// collected all the same, and in eager mode the replaced tree stays answering for the orphaned reference
			// on both paths alike. The row therefore guards that the kept node is dropped; a row that fails on a
			// mutant with the release deleted needs the module-object map read, which no exported surface offers yet.
			// The module object itself is registered and reported but not asserted: the
			// loader keeps it. The old plain object members (box, its inner, the old direct export) are kept on both
			// paths — the re-point and the invalidation retain them alike — so that pre-existing retention is its own
			// item, not this row's assertion.
			const report = run.stdout.trim().split(/\s+/);
			const released = report.find((part) => part.startsWith("released:"))?.slice("released:".length) ?? "";
			expect(released.split(",")).toContain("wrapper");
		},
		70_000
	);
});
