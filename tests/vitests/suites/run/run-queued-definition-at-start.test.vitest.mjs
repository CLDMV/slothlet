/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-queued-definition-at-start.test.vitest.mjs
 *	@Date: 2026-12-11T21:05:00-08:00 (1797051900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:05:00-08:00 (1797051900)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run reads what was defined on a lazy node before it loaded as of the run's start (#1256).
 *
 * @description
 * A member the host defines on `holder.deep` while it has not loaded waits for the load. A run that starts after the
 * definition reads the member, and one that had started before does not, whenever the node loads and whichever run loads
 * it: as each reads a change made on a loaded node. It holds for a run reading the instance's tree, for one that builds a
 * tree of its own (`view.slothlet.api.add()`), and for a run nested in one that has its own tree. Eager mode, whose node
 * is there from the start, is the reference. Eager and lazy, async and live.
 *
 * Fixture: `api_tests/api_test_lazy_unloaded_write` (`holder/deep` is the unloaded node), and
 * `api_test_run_write_copies_extra` as the module a run mounts.
 *
 * @module tests/vitests/suites/run/run-queued-definition-at-start
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");
const MARK = Symbol.for("slothlet.test.i1256.mark");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** What the host defines, the key it defines it under, and what a reader that sees it finds there. */
const DEFINITIONS = [
	{ name: "a value", key: "made", descriptor: { value: 1, writable: true, enumerable: true, configurable: true }, read: 1 },
	{ name: "a hidden value", key: "made", descriptor: { value: 1, writable: true, enumerable: false, configurable: true }, read: 1 },
	{ name: "a read-only value", key: "made", descriptor: { value: 1, writable: false, enumerable: true, configurable: true }, read: 1 },
	{ name: "a getter", key: "made", descriptor: { get: () => 9, enumerable: true, configurable: true }, read: 9 },
	{ name: "a value over a file's member", key: "cfg", descriptor: { value: 5, writable: true, enumerable: true, configurable: true }, read: 5 },
	{ name: "a symbol member", key: MARK, descriptor: { value: 5, writable: true, enumerable: true, configurable: true }, read: 5 }
];

describe.each(CONFIGS)("a definition made before the load, read by a run ($mode, $runtime)", ({ mode, runtime }) => {
	/** @type {object|null} The instance under test. */
	let api;
	/** @type {Array<PromiseWithResolvers<void>>} The gates a test holds runs on, opened at the end so a failed row leaves no run waiting. */
	const gates = [];
	/** @type {Array<Promise<*>>} The runs a test left open, settled before the instance shuts down. */
	const pending = [];

	afterEach(async () => {
		for (const gate of gates.splice(0)) gate.resolve();
		await Promise.allSettled(pending.splice(0));
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the holder mounted.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, scope: { isolation: "full" } });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		return api;
	}

	/**
	 * What a reader finds under a key of `holder.deep` once it has loaded.
	 * @param {object} view - The api, or a run's view of it.
	 * @param {string|symbol} key - The key.
	 * @returns {Promise<object>} The value, the keys, and the attributes.
	 */
	async function report(view, key) {
		const deep = await view.holder.deep;
		const held = Object.getOwnPropertyDescriptor(deep, key);
		return {
			read: typeof deep[key] === "object" ? "the file's" : deep[key],
			keys: Reflect.ownKeys(deep).filter((name) => ["cfg", "ctx", "inner", "made", MARK].includes(name)),
			attributes: held && { writable: held.writable, enumerable: held.enumerable, getter: typeof held.get }
		};
	}

	/**
	 * What {@link report} answers a reader that sees a definition, and one that does not.
	 * @param {object} definition - The definition (see `DEFINITIONS`).
	 * @returns {{seen: object, unseen: object}} Both.
	 */
	function expected({ key, descriptor, read }) {
		const files = ["cfg", "ctx", "inner"];
		const over = key === "cfg";
		return {
			seen: {
				read,
				keys: over ? files : [...files, key],
				attributes: { writable: descriptor.writable, enumerable: descriptor.enumerable, getter: typeof descriptor.get }
			},
			unseen: {
				read: over ? "the file's" : undefined,
				keys: files,
				attributes: over ? { writable: true, enumerable: true, getter: "undefined" } : undefined
			}
		};
	}

	describe.each(DEFINITIONS.filter((definition) => definition.descriptor.get === undefined))("$name", (definition) => {
		const { key, descriptor } = definition;
		const define = (view) => Object.defineProperty(view.holder.deep, key, descriptor);

		it("is read by a run that starts after it, and not by one that had started before", async () => {
			await load();
			const gate = Promise.withResolvers();
			gates.push(gate);
			const before = api.slothlet.context.run.self({}, async (view) => {
				await gate.promise;
				return report(view, key);
			});
			pending.push(before);
			define(api);
			const after = await api.slothlet.context.run.self({}, (view) => report(view, key));
			gate.resolve();
			const { seen, unseen } = expected(definition);
			expect(after).toEqual(seen);
			expect(await before).toEqual(unseen);
			expect(await report(api, key)).toEqual(seen);
		});
	});

	describe.each(DEFINITIONS)("$name", (definition) => {
		const { key, descriptor } = definition;
		const define = (view) => Object.defineProperty(view.holder.deep, key, descriptor);

		it("is read in a tree the run builds for itself, and not in one a run that had started before builds", async () => {
			await load();
			const gate = Promise.withResolvers();
			gates.push(gate);
			const before = api.slothlet.context.run.self({}, async (view) => {
				await gate.promise;
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return report(view, key);
			});
			pending.push(before);
			define(api);
			const after = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return report(view, key);
			});
			gate.resolve();
			const { seen, unseen } = expected(definition);
			expect(after).toEqual(seen);
			expect(await before).toEqual(unseen);
		});

		it("is read by a run nested in the run that defined it on its own tree", async () => {
			await load();
			const inner = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				define(view);
				return view.slothlet.context.run.self({}, async (nested) => {
					await nested.slothlet.api.add("extra2", EXTRA, { id: "extra2" });
					return report(nested, key);
				});
			});
			const { seen, unseen } = expected(definition);
			expect(inner).toEqual(seen);
			expect(await report(api, key)).toEqual(unseen);
		});
	});
});
