/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-records-freed.test.vitest.mjs
 *	@Date: 2026-12-19T23:41:56-08:00 (1797752516)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T04:39:44-08:00 (1797770384)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run that stores or writes keeps no view once it has ended: the views `run.self` handed its callback
 * are collectable after the run's work is done and its copy is torn down, whether or not the instance is shut down.
 * A view something holds keeps answering the run's writes after the run, in every shape a run hands a view out in.
 *
 * @description
 * Plain JS is the reference: the callback of a finished run holds nothing, and the run's own record — which holds its
 * views — is dropped once the run's copy is torn down. Nothing of the instance or the runtime may keep a run's views
 * after that, and `shutdown()` must leave nothing behind either.
 *
 * The rows run the shapes a run hands a view out in — a returned view, a returned member of it, a closure the run
 * left, the views of a nested run, a run that threw, a run nobody awaited, an object made with `new` through a
 * view, `scope({ self: true })`, a run that got a tree of its own, and one that borrowed a top key — across eager and
 * lazy mode, the async and live runtime, and `caller.attribution` "precise" and "fast". A shape whose view something
 * holds answers the run's writes after the run (a run's own tree and a borrowed key answer as the host reads the path
 * once the run's copy is torn down); the same shape with nothing holding its view is collected, a WeakRef and forced
 * gc deciding. A kept view answers with the same views it handed out before, whatever it reads after the run, and a
 * nested run that outlives its parent keeps the parent's writes when it builds a tree of its own.
 *
 * Fixture (written at run time): `api/data.mjs`, `box` (an object the run reads and writes into), `api/thing.mjs`
 * (a class the run makes instances of), `api/own/leaf.mjs` (a node a run mounts to get a tree of its own),
 * `api/loop.mjs` (a node holding itself as a member).
 */
import path from "node:path";
import vm from "node:vm";
import v8 from "node:v8";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { snapshotCounts } from "#helpers/run-snapshot";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";

const ROOT = path.join(process.cwd(), "tmp", "run-records-freed");
const BASE = path.join(ROOT, "api");
const OWN = path.join(BASE, "own");

/**
 * How many storing runs the sample takes its views from.
 * @type {number}
 */
const RUNS = 40;

/**
 * The host's own scheduler, taken before any instance patches the globals.
 */
const rawSetImmediate = globalThis.setImmediate;
const rawSetTimeout = globalThis.setTimeout;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "own"), { recursive: true });
	writeFileSync(path.join(BASE, "data.mjs"), ["export const box = { inner: { n: 0 } };", ""].join("\n") + "\n");
	writeFileSync(path.join(BASE, "thing.mjs"), ["export class Thing { constructor() { this.made = true; } }", ""].join("\n") + "\n");
	writeFileSync(path.join(OWN, "leaf.mjs"), ["export const mark = { v: 0 };", ""].join("\n") + "\n");
	writeFileSync(path.join(BASE, "loop.mjs"), ["export const loop = { me: null };", "loop.me = loop;", ""].join("\n") + "\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Let the work queued now run, then collect garbage several times.
 * @returns {Promise<void>}
 */
async function collect() {
	v8.setFlagsFromString("--expose-gc");
	const gc = globalThis.gc ?? vm.runInNewContext("gc");
	for (let round = 0; round < 8; round++) {
		for (let step = 0; step < 3; step++) await new Promise((resolve) => rawSetImmediate(resolve));
		gc();
		await new Promise((resolve) => rawSetTimeout(resolve, 10));
	}
}

/**
 * Wait for the runs closed to be torn down until `count` run snapshots are open, then assert the count: a run's
 * snapshot closes when its copy is torn down (see `Slothlet#teardownRun`), a few turns after the run has returned and
 * its work is done. The wait is on that signal itself, not on a guess of how many turns it takes, and a count that
 * never arrives fails the row instead of coming back silent.
 * @param {number} count - The open-snapshot count to wait for.
 * @returns {Promise<void>}
 */
async function settledTo(count) {
	for (let turn = 0; turn < 200 && snapshotCounts().runs !== count; turn++) await new Promise((resolve) => rawSetImmediate(resolve));
	expect(snapshotCounts().runs).toBe(count);
}

/**
 * Wait for every run closed to be torn down (see {@link settledTo}).
 * @returns {Promise<void>}
 */
async function settled() {
	await settledTo(0);
}

/**
 * A promise with its resolve function: work a test holds back until it releases it.
 * @returns {{promise: Promise<void>, release: Function}} The gate.
 */
function gate() {
	let release;
	const promise = new Promise((resolve) => {
		release = resolve;
	});
	return { promise, release };
}

/**
 * How many of the sampled views are still alive.
 * @param {Array<WeakRef<object>>} refs - The sampled views.
 * @returns {number} The count.
 */
function aliveOf(refs) {
	let alive = 0;
	for (let index = 0; index < refs.length; index++) if (refs[index].deref() !== undefined) alive++;
	return alive;
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a run that stores or writes keeps no view once it has ended — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it(`views handed to a finished run's callback are collected while the instance lives on`, async () => {
			api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
			await api.data.box;
			await collect();
			const refs = [];
			for (let index = 0; index < RUNS; index++) {
				await api.slothlet.context.run.self({}, (view) => {
					view.x = view.data.box;
					view.ns = {};
					view.ns.p = { q: index };
					view.x.inner.n = index;
					if (index % 5 === 0) refs.push(new WeakRef(view));
				});
			}
			await settled();
			await collect();
			expect(aliveOf(refs)).toBe(0);
		}, 60000);

		it(`views handed to finished runs are collected once the instance has shut down`, async () => {
			api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
			await api.data.box;
			await collect();
			const refs = [];
			for (let index = 0; index < RUNS; index++) {
				await api.slothlet.context.run.self({}, (view) => {
					view.x = view.data.box;
					view.ns = {};
					view.ns.p = { q: index };
					view.x.inner.n = index;
					if (index % 5 === 0) refs.push(new WeakRef(view));
				});
			}
			await api.slothlet.shutdown();
			await settled();
			await collect();
			expect(aliveOf(refs)).toBe(0);
			// Shut down: afterEach would shut the ended instance down a second time.
			api = null;
		}, 60000);
	}
);

/**
 * The permission configs the rows run under: the system on, with the caller attributed `precise` (the default) and
 * `fast`.
 * @type {Record<string, object>}
 */
const PERMISSIONS = {
	precise: { policy: "allow" },
	fast: { policy: "allow", caller: { attribution: "fast" } }
};

/** Every config the rows run under: loading mode × runtime × caller attribution. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const attribution of Object.keys(PERMISSIONS)) CONFIGS.push({ mode, runtime, attribution });

describe.each(CONFIGS)("a view a run handed out answers it after the run has ended — $mode $runtime $attribution", (settings) => {
	let api;
	let borrowWasOn;

	beforeEach(async () => {
		api = await slothlet({
			base: BASE,
			mode: settings.mode,
			runtime: settings.runtime,
			permissions: PERMISSIONS[settings.attribution],
			silent: true
		});
		await api.data.box;
		// The node the own-tree row reads after its run: loaded, so a lazy instance answers it as an eager one does.
		await api.own.leaf.mark;
		// The node the node-itself row reads after its run: loaded, so a lazy instance answers it as an eager one does.
		await api.loop;
	});

	afterEach(async () => {
		if (borrowWasOn !== undefined) {
			setTreeBorrow(borrowWasOn);
			borrowWasOn = undefined;
		}
		await api?.slothlet.shutdown();
		api = null;
	});

	it(`a returned view and a returned member of it answer the run's writes after the run`, async () => {
		const result = await api.slothlet.context.run.self({}, (view) => {
			view.data.box.inner.n = 7;
			view.added = { v: 2 };
			return { v: view, obj: view.data.box };
		});
		await settled();
		expect([result.v.data.box.inner.n, result.v.added.v, result.obj.inner.n]).toEqual([7, 2, 7]);
	}, 60000);

	it(`a kept view keeps the identity of everything it handed out after the run`, async () => {
		const result = await api.slothlet.context.run.self({}, (view) => {
			view.data.box.inner.n = 7;
			view.added = { v: 2 };
			return { v: view, obj: view.data.box, d: view.data, a: view.added, T: view.thing.Thing, ns: view.slothlet };
		});
		await settled();
		const v = result.v;
		// What the view handed out in the run is what it hands out now: the same view of the same thing, whoever reads
		// it and however often (docs/CONTEXT-PROPAGATION.md, "A write through a node read from `self`").
		expect(v.data).toBe(result.d);
		expect(v.data).toBe(v.data);
		expect(v.data.box).toBe(result.obj);
		expect(v.data.box).toBe(v.data.box);
		expect(new Set([v.data.box, v.data.box]).size).toBe(1);
		expect(v.added).toBe(result.a);
		expect(v.added.v).toBe(v.added.v);
		expect(v.thing.Thing).toBe(result.T);
		expect(v.slothlet).toBe(result.ns);
	}, 60000);

	it(`a member that is the node itself answers the view the reader came through after the run`, async () => {
		const result = await api.slothlet.context.run.self({}, (view) => {
			return { v: view, l: view.loop };
		});
		await settled();
		// `loop.me` holds the node itself, so it answers the view of `loop` the reader came through (#1304) — also once
		// the run is torn down, not a fresh view of it. Compared as booleans: a failing diff would walk the view of a
		// node that holds itself, and the walk never ends.
		expect(result.v.loop === result.l).toBe(true);
		expect(result.v.loop.me === result.v.loop).toBe(true);
	}, 60000);

	it(`a closure the run left reads the run's writes after the run`, async () => {
		let read = null;
		const fired = gate();
		let held = null;
		await api.slothlet.context.run.self({}, (view) => {
			view.data.box.inner.n = 7;
			view.added = { v: 2 };
			// The closure the run left: it reads the run's writes once the test's gate releases it.
			held = async () => {
				await fired.promise;
				read = [view.data.box.inner.n, view.added.v];
			};
		});
		// The run is torn down before the closure reads: the test starts it, and the release is what lets it read.
		await settled();
		const work = held();
		fired.release();
		await work;
		expect(read).toEqual([7, 2]);
	}, 60000);

	it(`the views of a nested run answer after both runs are torn down`, async () => {
		const result = await api.slothlet.context.run.self({}, (outer) => {
			outer.mark = 42;
			return api.slothlet.context.run.self({}, (inner) => {
				inner.fromInner = 1;
				return { outer, inner };
			});
		});
		await settled();
		expect([result.outer.mark, result.inner.fromInner, result.outer.mark, result.inner.fromInner]).toEqual([42, 1, 42, 1]);
	}, 60000);

	it(`a nested run that outlives its parent keeps the parent's writes when it builds a tree of its own`, async () => {
		const fired = gate();
		let work = null;
		let read = null;
		await api.slothlet.context.run.self({}, async (outer) => {
			outer.data.box.inner.n = 42;
			await api.slothlet.context.run.self({}, (inner) => {
				// The inner run's work is held by the test's gate, so it is still open when the outer run's own work
				// has ended and its copy is torn down.
				work = (async () => {
					await fired.promise;
					await api.slothlet.api.add("extra", OWN);
					read = inner.data.box.inner.n;
				})();
			});
		});
		// The outer run is torn down before the add fires: its snapshot is closed, the inner run's is not.
		await settledTo(1);
		fired.release();
		await work;
		// The add rebuilt the tree and the inner run built one of its own: what the parent wrote goes in with it.
		expect(read).toBe(42);
	}, 60000);

	it(`a nested run that outlives its parent is refused the parent's namespace writes`, async () => {
		const fired = gate();
		let work = null;
		let read = null;
		await api.slothlet.context.run.self({}, async (outer) => {
			expect(() => {
				outer.slothlet.mark = { q: 1 };
			}).toThrow(expect.objectContaining({ code: "SLOTHLET_NAMESPACE_READ_ONLY" }));
			await api.slothlet.context.run.self({}, (inner) => {
				work = (async () => {
					await fired.promise;
					await api.slothlet.api.add("extra", OWN);
					read = inner.slothlet.mark?.q;
				})();
			});
		});
		await settledTo(1);
		fired.release();
		await work;
		expect(read).toBeUndefined();
	}, 60000);

	it(`a run that threw answers its writes through a view something holds, and is collected once dropped`, async () => {
		const held = [];
		const refs = [];
		await api.slothlet.context.run
			.self({}, (view) => {
				view.data.box.inner.n = 7;
				held.push(view);
				refs.push(new WeakRef(view));
				throw new Error("boom");
			})
			.catch(() => {});
		await settled();
		expect(held[0].data.box.inner.n).toBe(7);
		const refs2 = [];
		await api.slothlet.context.run
			.self({}, (view) => {
				view.data.box.inner.n = 8;
				refs2.push(new WeakRef(view));
				throw new Error("boom");
			})
			.catch(() => {});
		await settled();
		await collect();
		expect(refs2[0].deref()).toBeUndefined();
		expect(refs[0].deref()).not.toBeUndefined();
	}, 60000);

	it(`a run nobody awaited answers its writes through a view something holds, and is collected once dropped`, async () => {
		const held = [];
		const refs = [];
		api.slothlet.context.run
			.self({}, (view) => {
				view.data.box.inner.n = 7;
				held.push(view);
				refs.push(new WeakRef(view));
			})
			.catch(() => {});
		await settled();
		expect(held[0].data.box.inner.n).toBe(7);
		const refs2 = [];
		api.slothlet.context.run
			.self({}, (view) => {
				view.data.box.inner.n = 8;
				refs2.push(new WeakRef(view));
			})
			.catch(() => {});
		await settled();
		await collect();
		expect(refs2[0].deref()).toBeUndefined();
		expect(refs[0].deref()).not.toBeUndefined();
	}, 60000);

	it(`an object made with new through a view answers after the run, and is collected once dropped`, async () => {
		const refs = [];
		const result = await api.slothlet.context.run.self({}, (view) => {
			const made = new view.thing.Thing();
			made.extra = 5;
			refs.push(new WeakRef(made));
			return { made };
		});
		await settled();
		expect([result.made.made, result.made.extra]).toEqual([true, 5]);
		const refs2 = [];
		await api.slothlet.context.run.self({}, (view) => {
			const made = new view.thing.Thing();
			made.extra = 6;
			refs2.push(new WeakRef(made));
		});
		await settled();
		await collect();
		expect(refs2[0].deref()).toBeUndefined();
		expect(refs[0].deref()).not.toBeUndefined();
	}, 60000);

	it(`a scope({ self: true }) view answers the scope's writes after it, and is collected once dropped`, async () => {
		const refs = [];
		const result = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => {
				view.data.box.inner.n = 7;
				view.added = { v: 2 };
				refs.push(new WeakRef(view));
				return { v: view };
			}
		});
		await settled();
		expect([result.v.data.box.inner.n, result.v.added.v]).toEqual([7, 2]);
		const refs2 = [];
		await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => {
				view.data.box.inner.n = 8;
				view.added = { v: 3 };
				refs2.push(new WeakRef(view));
			}
		});
		await settled();
		await collect();
		expect(refs2[0].deref()).toBeUndefined();
		expect(refs[0].deref()).not.toBeUndefined();
	}, 60000);

	it(`a view of a run that got a tree of its own answers the path as the host reads it, and is collected once dropped`, async () => {
		const refs = [];
		const result = await api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("own", OWN);
			view.own.leaf.mark.v = 42;
			refs.push(new WeakRef(view));
			return { v: view, saw: view.own.leaf.mark.v };
		});
		await settled();
		expect(result.saw).toBe(42);
		// The run's own copy is torn down with the run: a view of it answers the path as the host reads it now.
		expect(result.v.own.leaf.mark.v).toBe(0);
		const refs2 = [];
		await api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("own", OWN);
			view.own.leaf.mark.v = 43;
			refs2.push(new WeakRef(view));
		});
		await settled();
		await collect();
		expect(refs2[0].deref()).toBeUndefined();
		expect(refs[0].deref()).not.toBeUndefined();
	}, 60000);

	it(`a run that borrowed a top key answers its borrowed writes in the run, and is collected once dropped`, async () => {
		borrowWasOn = setTreeBorrow(true);
		const refs = [];
		const result = await api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("extra", OWN);
			borrowKeys(view, ["data"]);
			view.data.box.inner.n = 7;
			refs.push(new WeakRef(view));
			return { v: view, saw: view.data.box.inner.n };
		});
		await settled();
		expect(result.saw).toBe(7);
		// The borrowed key is the instance's again once the run is torn down: the view answers it as the host reads it.
		expect(result.v.data.box.inner.n).toBe(0);
		const refs2 = [];
		await api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("extra", OWN);
			borrowKeys(view, ["data"]);
			view.data.box.inner.n = 8;
			refs2.push(new WeakRef(view));
		});
		await settled();
		await collect();
		expect(refs2[0].deref()).toBeUndefined();
		expect(refs[0].deref()).not.toBeUndefined();
	}, 60000);
});
