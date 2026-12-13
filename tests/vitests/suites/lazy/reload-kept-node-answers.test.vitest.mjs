/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-node-answers.test.vitest.mjs
 *	@Date: 2026-12-13T02:20:00-08:00 (1797142800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T02:20:00-08:00 (1797142800)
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
 * `inst.mjs` (a default class instance), `change/later.mjs` and `members/moving.mjs` (rewritten between the load and
 * the reload). Eager mode is the reference: whatever it answers after the same reload, lazy mode answers too.
 * @module tests/vitests/suites/lazy/reload-kept-node-answers
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-node-answers");
const BASE = path.join(ROOT, "api");

/** The files, as `<path>: <content>`. */
const FILES = {
	"ns/a.mjs": 'export function f() {\n\treturn "ns-f";\n}\nexport const v = "ns-v";\n',
	"deep/inner/a.mjs": 'export function f() {\n\treturn "deep-f";\n}\nexport const v = "deep-v";\n',
	"callf/index.mjs": 'export default () => "callf-call";\n',
	"def.mjs": 'export default {\n\tf() {\n\t\treturn "def-f";\n\t},\n\tv: "def-v"\n};\n',
	"arr.mjs": "export default [10, 20, 30];\n",
	"inst.mjs":
		'class Holder {\n\tf() {\n\t\treturn "inst-f";\n\t}\n\tget v() {\n\t\treturn "inst-v";\n\t}\n}\nexport default new Holder();\n',
	"change/later.mjs": 'export function f() {\n\treturn "old-f";\n}\n',
	"members/moving.mjs": 'export function f() {\n\treturn "moving-f";\n}\nexport function gone() {\n\treturn "gone-f";\n}\n'
};

/** The rewritten contents for the change and gained/lost rows. */
const REWRITTEN = {
	"change/later.mjs": 'export function f() {\n\treturn "new-f";\n}\n',
	"members/moving.mjs": 'export function f() {\n\treturn "moving-f";\n}\nexport function added() {\n\treturn "added-f";\n}\n'
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [name, content] of Object.entries(FILES)) {
		mkdirSync(path.dirname(path.join(BASE, name)), { recursive: true });
		writeFileSync(path.join(BASE, name), content);
	}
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

/** The modes the rows run: eager is the reference, lazy is the shape the brief names. */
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

	it("a file that gained a member and a file that lost one answer as eager's does", async () => {
		// Red by its own reason, not this fix's (#1302 ruling): the eager reference's kept node ACCUMULATES
		// members across reloads — the eager reload reuses the wrapper (___setImpl preserves the proxy) and
		// never re-derives the member set, so a removed member survives and an added one persists past its
		// removal (after the rewrite's reload the eager kept node still answers gone, and after the restore's
		// reload it still answers added). The lazy kept node answers the current set, which is what following
		// the successor means; the eager side's accumulation is its own fix item, not this one's.
		await load();
		const kept = await keep(MEMBERS_SHAPE, "after");
		writeFileSync(path.join(BASE, "members/moving.mjs"), REWRITTEN["members/moving.mjs"]);
		await reloadAndCompare(MEMBERS_SHAPE, kept, "members.moving");
		writeFileSync(path.join(BASE, "members/moving.mjs"), FILES["members/moving.mjs"]);
		await reloadAndCompare(MEMBERS_SHAPE, kept, "members.moving");
	});
});
