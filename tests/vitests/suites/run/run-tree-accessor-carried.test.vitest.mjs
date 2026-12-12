/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-tree-accessor-carried.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T19:07:41-08:00 (1797044861)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's tree holds an accessor a node held as the run started: a getter a module's node holds
 * (one returning a node it keeps) answers through the copy's own accessor, so a read of the node it returns is
 * the node, in the run that got the tree and in the ones opened in it (#1273). Before the fix the copy's walk
 * took the accessor for a member the node did not hold then (the run-start version leaves accessors to be read
 * live) and removed it, so the getter answered `undefined` once the copy was built — three runs deep the node
 * a getter returns read `undefined` where eager read the node.
 *
 * A getter the host defined (on a module's node, on a node the host gave the api, on the root) is one too: the copy,
 * built from the modules, holds none of its own there, so it takes the accessor as it was and every read runs it, as
 * plain JS does. Before, the copy dropped it when the instance had changed the node since the run started, and
 * otherwise ran it once while being built and kept what it answered then.
 *
 * Fixture: `api_tests/api_test_936_borrow` (`data.lent.node` is the getter; `extra` is mounted in the runs, as
 * `run-borrow-routing` does).
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests", "api_test_936_borrow");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a run's tree holds an accessor a node held as the run started — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture and capture, as `run-borrow-routing` sets a scenario up.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.calls.capture();
		return api;
	}

	it("a node a getter returns reads as the node, three runs deep, once the innermost run has a tree of its own", async () => {
		await load();
		const nested = (fn) => api.slothlet.context.run.self({}, fn);
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			const deep = await nested(async () =>
				nested(async (inner3) => {
					await api.slothlet.api.add("extra3", EXTRA);
					inner3.data.lent.node.z = 19;
					// The write reads back through the node the getter returned, as plain JS reads it.
					return inner3.data.lent.node.z;
				})
			);
			// The nested run's write stays in it: the run outside reads the node as it was, and the instance
			// holds nothing of it.
			const outer = view.data.lent.node.z ?? null;
			const instance = api.data.obj2.z ?? null;
			return [deep, outer, instance];
		});
		expect(seen).toEqual([19, null, null]);
	});

	it("a read of the node a getter returns through the run's tree answers the node, not nothing", async () => {
		await load();
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			const deep = await api.slothlet.context.run.self({}, async () =>
				api.slothlet.context.run.self({}, async (inner3) => {
					await api.slothlet.api.add("extra3", EXTRA);
					const node = inner3.data.lent.node;
					return node === undefined || node === null ? "missing" : typeof node;
				})
			);
			const outer = view.data.lent.node;
			return [deep, outer === undefined || outer === null ? "missing" : typeof outer];
		});
		expect(seen).toEqual(["object", "object"]);
	});

	/**
	 * Open a run that forks its tree, letting the instance change `data` between the run's start and the fork when
	 * `changed` is set, so the fork carries `data` from the run-start version of it.
	 * @param {boolean} changed - Whether the instance changes `data` after the run started.
	 * @param {Function} fn - Called with the run's view once its tree is forked.
	 * @param {Function} [touch] - The instance's change, made after the run started when `changed` is set.
	 * @returns {Promise<*>} What `fn` returns.
	 */
	async function forked(changed, fn, touch = () => (api.data.later = 1)) {
		let started;
		const startedP = new Promise((resolve) => (started = resolve));
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		const runP = api.slothlet.context.run.self({}, async (view) => {
			started();
			await gate;
			await api.slothlet.api.add("extra", EXTRA);
			return fn(view);
		});
		await startedP;
		if (changed) touch();
		release();
		return runP;
	}

	for (const changed of [false, true]) {
		it(`a getter the host defined on a module's node reads live in a run's tree (instance changed the node after the start: ${changed})`, async () => {
			await load();
			await api.data;
			// Plain JS: the getter is the host's, so every read runs it and answers what it reads now.
			const state = { v: 1 };
			Object.defineProperty(api.data, "hg", { get: () => state.v, configurable: true, enumerable: true });
			const seen = await forked(changed, (view) => {
				const first = view.data.hg;
				state.v = 2;
				const descriptor = Object.getOwnPropertyDescriptor(view.data, "hg");
				return [first, view.data.hg, typeof descriptor?.get, "hg" in view.data];
			});
			expect(seen).toEqual([1, 2, "function", true]);
		});

		it(`a getter the host defined reads the run's node as \`this\` in a run's tree (instance changed the node after the start: ${changed})`, async () => {
			await load();
			await api.data;
			// Plain JS: a getter runs with the object it is read from as `this`, so in the run it reads the run's `n`.
			Object.defineProperty(api.data.cfg, "twice", {
				get() {
					return this.n * 2;
				},
				configurable: true,
				enumerable: true
			});
			const seen = await forked(
				changed,
				(view) => {
					view.data.cfg.n = 5;
					return view.data.cfg.twice;
				},
				() => (api.data.cfg.later = 1)
			);
			expect(seen).toBe(10);
			// The run's write stays in it: the instance's node, read once the run is over, holds its own `n`.
			expect([api.data.cfg.n, api.data.cfg.twice]).toEqual([1, 2]);
		});

		it(`a getter on a node the host gave the api reads live in a run's tree (instance changed the node after the start: ${changed})`, async () => {
			await load();
			const state = { v: 1 };
			api.given = {
				get g() {
					return state.v;
				}
			};
			let started;
			const startedP = new Promise((resolve) => (started = resolve));
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			const runP = api.slothlet.context.run.self({}, async (view) => {
				started();
				await gate;
				await api.slothlet.api.add("extra", EXTRA);
				const first = view.given.g;
				state.v = 2;
				return [first, view.given.g];
			});
			await startedP;
			if (changed) api.given.later = 1;
			release();
			expect(await runP).toEqual([1, 2]);
		});
		it(`a getter the host defined on the api root reads live in a run's tree (instance changed the root after the start: ${changed})`, async () => {
			await load();
			const state = { v: 1 };
			Object.defineProperty(api, "rootGetter", { get: () => state.v, configurable: true, enumerable: true });
			let started;
			const startedP = new Promise((resolve) => (started = resolve));
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			const runP = api.slothlet.context.run.self({}, async (view) => {
				started();
				await gate;
				await api.slothlet.api.add("extra", EXTRA);
				const first = view.rootGetter;
				state.v = 2;
				return [first, view.rootGetter];
			});
			await startedP;
			if (changed) api.laterRoot = 1;
			release();
			expect(await runP).toEqual([1, 2]);
		});
	}
});
