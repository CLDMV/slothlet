/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-tree-copy-members.test.vitest.mjs
 *	@Date: 2026-12-10T21:46:23-08:00 (1796967983)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:00:00-08:00 (1797112800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's own tree holds every member the instance held when the run started (#1269).
 * @description
 * Once a run has a tree of its own (its first tree change), the copy differs from the instance in three ways:
 *
 * - A member a module added under a `Symbol.for` key (through its `self`, and on an object it exports) is missing from
 *   the run's copy.
 * - A member the host added with `Object.defineProperty` on a folder is missing from the run's copy, whatever
 *   attributes the definition gave it.
 * - An object a module keeps privately and returns from a call is the same object inside and outside the run, so a
 *   write to it inside the run is visible outside.
 *
 * - A member a module created at runtime (`self.made = { … }`) is missing from the run's copy.
 * - A getter the host defined on a folder or the root is carried as the value it read once.
 *
 * Expected: the run's copy holds every member the instance held when the run started, and changes inside the run stay
 * inside it. A call hands back what the caller gave it as itself (`echo(x) === x`, `box(x).x === x`), as plain
 * JavaScript does, before and after the run has a tree of its own.
 *
 * Fixture: `api_tests/api_test_run_tree_copy_members`, and `api_tests/api_test_run_write_copies_extra` as the module a
 * run mounts to get a tree of its own.
 * @module tests/vitests/suites/run/run-tree-copy-members
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_tree_copy_members/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const KEY = Symbol.for("slothlet.test.1269");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a run's own tree holds what the instance held ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the instance, and warm its `data` module (the module's own code has run once it is read).
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.addSymbolMember();
		return api;
	}

	/**
	 * Open a run, mount the extra module so it has a tree of its own, and run `fn` with the run's view.
	 * @param {object} api - The api.
	 * @param {function(object): Promise<*>} fn - Gets the run's view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	function openRun(api, fn) {
		return api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra1269", EXTRA, { id: "extra1269" });
			return fn(view);
		});
	}

	it("holds the members a module added under a Symbol.for key", async () => {
		const api = await load();
		// The module wrote one at the root (`self[KEY]`) and one on its own node (`self.data[KEY]`).
		expect(api[KEY]).toBe("module-symbol");
		expect(api.data[KEY]).toBe("module-symbol-on-data");
		await openRun(api, async (view) => {
			expect(view[KEY]).toBe("module-symbol");
			expect(view.data[KEY]).toBe("module-symbol-on-data");
			expect(await view.data.readSymbolMember()).toBe("module-symbol");
			// The one the module's own code put on an object it exports, as the module ran.
			expect(view.data.plain[KEY]).toBe("plain-symbol");
		});
		// The instance keeps what it held.
		expect(api[KEY]).toBe("module-symbol");
		expect(api.data[KEY]).toBe("module-symbol-on-data");
	});

	it("holds the members the host added with Object.defineProperty", async () => {
		const api = await load();
		Object.defineProperty(api.data, "tag", { value: 1 });
		Object.defineProperty(api.data, "openTag", { value: 2, writable: true, enumerable: true, configurable: true });
		expect(api.data.tag).toBe(1);
		expect(api.data.openTag).toBe(2);
		await openRun(api, async (view) => {
			expect(view.data.tag).toBe(1);
			expect(view.data.openTag).toBe(2);
		});
		// The instance keeps what it held.
		expect(api.data.tag).toBe(1);
		expect(api.data.openTag).toBe(2);
	});

	it("hands a call the run's own view of an object the module keeps privately", async () => {
		const api = await load();
		const outside = api.data.getPriv();
		await openRun(api, async (view) => {
			const inside = view.data.getPriv();
			// The run reads its own handle of it, not the object itself.
			expect(Object.is(inside, outside)).toBe(false);
			inside.n = 5;
			expect(inside.n).toBe(5);
			// The write stays inside the run.
			expect(outside.n).toBe(1);
			expect(api.data.getPriv().n).toBe(1);
		});
		expect(outside.n).toBe(1);
	});

	it("hands back what the caller gave a call, before and after the run has a tree of its own", async () => {
		const api = await load();
		const given = { p: 1 };
		// Plain JavaScript: a function that returns or keeps its argument hands back the argument itself.
		expect(api.data.echo(given)).toBe(given);
		expect(api.data.box(given).x).toBe(given);
		await api.slothlet.context.run.self({}, async (view) => {
			expect(view.data.echo(given)).toBe(given);
			expect(view.data.box(given).x).toBe(given);
			await view.slothlet.api.add("extra1269", EXTRA, { id: "extra1269" });
			expect(view.data.echo(given)).toBe(given);
			expect(view.data.box(given).x).toBe(given);
		});
	});

	it("carries a getter the host defined as a getter", async () => {
		const api = await load();
		let reads = 0;
		Object.defineProperty(api.data, "counted", { get: () => ++reads, configurable: true });
		let rootReads = 0;
		Object.defineProperty(api, "rootCounted", { get: () => ++rootReads, configurable: true });
		await openRun(api, async (view) => {
			// Plain JavaScript: each read runs the getter.
			const first = view.data.counted;
			expect(view.data.counted).toBe(first + 1);
			const rootFirst = view.rootCounted;
			expect(view.rootCounted).toBe(rootFirst + 1);
		});
	});

	it("holds a member a module created at runtime", async () => {
		const api = await load();
		await api.data.makeOwned();
		await openRun(api, async (view) => {
			expect(view.made.x).toBe(1);
			expect(view.made[KEY]).toBe("made-symbol");
			// The module writes the member it created, and the write stays inside the run.
			expect(await view.data.writeMade(2)).toBe(2);
			expect(view.made.x).toBe(2);
		});
		expect(api.made.x).toBe(1);
	});
});

describe.each(CONFIGS)("a run's own tree keeps who created a member, permissions on ($mode, $runtime)", ({ mode, runtime }) => {
	it("lets the module write the member it created at runtime", async () => {
		const api = await slothlet({
			api: { mutations: { freeze: true } },
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { rules: [] }
		});
		try {
			await api.data.makeOwned();
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra1269", EXTRA, { id: "extra1269" });
				expect(await view.data.writeMade(2)).toBe(2);
				expect(view.made[KEY]).toBe("made-symbol");
			});
			expect(api.made.x).toBe(1);
			expect(await api.data.writeMade(3)).toBe(3);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
