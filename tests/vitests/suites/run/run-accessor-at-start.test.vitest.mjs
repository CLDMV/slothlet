/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-accessor-at-start.test.vitest.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T21:40:13-08:00 (1798436413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write in a run under full isolation runs the getter and setter that stood when the run started (#1823).
 *
 * @description
 * Fixture `api_test_1823_accessor_at_start`: objects with an accessor `me` over a variable of their own. A getter reads the
 * object's name and the value its setter stored (`w5` after `me = 5`), an accessor put in its place reads `new5`, and a
 * plain data write reads `5`, so what a read answers says which of the three a write was decided by.
 *
 * Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/run/run-accessor-at-start
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1823_accessor_at_start");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const CHANGES = ["drop", "replace", "data", "lock"];

/**
 * Write `me` and read it back.
 * @param {object} node - The node.
 * @param {string} [key="me"] - The member.
 * @returns {*} What the member reads after the write.
 */
function written(node, key = "me") {
	node[key] = 5;
	return node[key];
}

describe.each(CONFIGS)("the accessor a run started with - $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load a fixture folder.
	 * @param {string} folder - The folder.
	 * @param {object} [options] - More options.
	 * @returns {Promise<object>} The api.
	 */
	async function load(folder, options = {}) {
		api = await slothlet({ base: path.join(FIXTURE, folder), mode, runtime, silent: true, ...options });
		return api;
	}

	/**
	 * The options of a merge mode.
	 * @param {string} collision - The mode.
	 * @returns {object} The options.
	 */
	const merging = (collision) => ({ api: { collision: { mode: { initial: collision, api: collision } } } });

	/**
	 * Load the plain fixture, with the files the rows call into loaded.
	 * @param {object} [options] - More options.
	 * @returns {Promise<object>} The api.
	 */
	async function plain(options) {
		await load("api", options);
		await api.w.ping();
		await api.other.noop();
		await api.box.ping();
		return api;
	}

	/**
	 * Open `depth` runs, one in another, make a change outside them, then run `body` in the innermost.
	 * @param {number} depth - How many runs.
	 * @param {function(): *} outside - The change.
	 * @param {function(object): *} body - What the innermost run does.
	 * @returns {Promise<*>} What `body` returned.
	 */
	async function during(depth, outside, body) {
		let opened;
		let release;
		const open = new Promise((resolve) => (opened = resolve));
		const go = new Promise((resolve) => (release = resolve));
		const nest = (left) =>
			api.slothlet.context.run.self({}, async (view) => {
				if (left > 1) return nest(left - 1);
				opened();
				await go;
				return body(view);
			});
		const running = nest(depth);
		await Promise.race([open, running]);
		try {
			await outside();
		} finally {
			release();
		}
		return running;
	}

	it.each(CHANGES)("another file changes the accessor (%s) while a run is open", async (kind) => {
		await plain();
		expect(
			await during(
				1,
				() => api.other.change("w", kind),
				(view) => written(view.w)
			)
		).toBe("w5");
	});

	describe.each(["own", "another"])("a run with a tree of its own, then a change by %s file outside it", (by) => {
		it.each(CHANGES)("keeps the accessor it started with (%s)", async (kind) => {
			await plain();
			let opened;
			let release;
			const open = new Promise((resolve) => (opened = resolve));
			const go = new Promise((resolve) => (release = resolve));
			const running = api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", path.join(FIXTURE, "extra"), { id: "extra" });
				opened();
				await go;
				return written(view.w);
			});
			await Promise.race([open, running]);
			await (by === "own" ? api.w.change(kind) : api.other.change("w", kind));
			release();
			expect(await running).toBe("w5");
		});
	});

	it.each(CHANGES)("an object first read outside after its file was saved keeps its accessor through a change (%s)", async (kind) => {
		await plain();
		await api.box.grow();
		expect(
			await during(
				1,
				async () => {
					await api.box.ping();
					void api.box.lev.late.me;
					await api.box.change("late", kind);
				},
				(view) => written(view.box.lev.late)
			)
		).toBe("late5");
	});

	it.each([
		{ before: false, after: false },
		{ before: true, after: false },
		{ before: false, after: true },
		{ before: true, after: true }
	])("a reload() in an open run leaves the run its accessor (change before: $before, after: $after)", async ({ before, after }) => {
		await plain();
		const read = await during(
			1,
			async () => {
				if (before) await api.w.change("replace");
				await api.slothlet.api.reload("w");
				if (after) {
					await api.w.ping();
					await api.w.change("replace");
				}
			},
			(view) => written(view.w)
		);
		expect(read).toBe("w5");
	});

	describe.each(["own", "another"])("%s file changes the accessor and the host reads the node while a run is open", (by) => {
		it.each(CHANGES)("the run still writes and reads the accessor it started with (%s)", async (kind) => {
			await plain();
			const read = await during(
				1,
				async () => {
					await (by === "own" ? api.w.change(kind) : api.other.change("w", kind));
					void api.w.me;
					Object.keys(api.w);
				},
				(view) => written(view.w)
			);
			expect(read).toBe("w5");
		});
	});

	it("an accessor replaced before the run is the one a write and the read after it use", async () => {
		await plain();
		await api.w.change("replace");
		expect(
			await during(
				1,
				() => {},
				(view) => written(view.w)
			)
		).toBe("new5");
	});

	it("a change by a call in the run, after another call outside, leaves the run the accessor it started with", async () => {
		await plain();
		const read = await during(
			1,
			() => api.other.noop(),
			async (view) => {
				await view.w.change("replace");
				return written(view.w);
			}
		);
		expect(read).toBe("w5");
	});

	it("an accessor put where data stood when the run started does not decide the run's write", async () => {
		await plain();
		const read = await during(
			1,
			async () => {
				await api.box.change("box", "replace", "data");
				void api.box.data;
			},
			(view) => written(view.box, "data")
		);
		expect(read).toBe(5);
	});

	describe.each([
		{ allowed: true, target: "box.**:write" },
		{ allowed: false, target: "w.me:write" }
	])("a module's write after another file's change, allowed: $allowed", ({ allowed, target }) => {
		it("is checked as a write through the accessor the run started with", async () => {
			await plain({ permissions: { policy: "allow", rules: [{ caller: "**", target, effect: "deny" }] } });
			const running = during(
				1,
				() => api.other.change("w", "drop"),
				(view) => view.w.put()
			);
			if (allowed) expect(await running).toBe("w5");
			else await expect(running).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		});
	});

	/**
	 * Load the node with data of its own at `me` and add the module with the accessor onto it.
	 * @returns {Promise<void>}
	 */
	async function replaced() {
		await load("merge-base", merging("merge-replace"));
		await api.p.z();
		await api.slothlet.api.add("p", path.join(FIXTURE, "merge-add"));
		await api.p.z();
		await api.p.none();
		await api.other.noop();
	}

	describe.each([2, 3])("an accessor a merge-replace put over data, %i runs deep", (depth) => {
		it.each(CHANGES)("is the one the run writes after its own file changes it outside (%s)", async (kind) => {
			await replaced();
			expect(
				await during(
					depth,
					() => api.p.change(kind),
					(view) => written(view.p)
				)
			).toBe("one5");
		});
	});

	it.each(CHANGES)("an accessor a merge-replace put onto a nested data object is the one a nested run writes (%s)", async (kind) => {
		await load("api", merging("merge-replace"));
		await api.other.noop();
		await api.box.grow();
		await api.slothlet.api.add("box.lev.nest", path.join(FIXTURE, "merge-add"));
		await api.box.lev.nest.none();
		await api.other.noop();
		expect(
			await during(
				2,
				async () => {
					await api.box.ping();
					await api.box.lev.nest.change(kind);
				},
				(view) => written(view.box.lev.nest)
			)
		).toBe("one5");
	});

	describe.each([
		{ shape: "an object", collision: "merge", name: "gp", objects: ["gp"] },
		{ shape: "a nested object", collision: "merge", name: "gn", objects: ["gn"] },
		{ shape: "a named export", collision: "merge", name: "gx", objects: ["gx"] },
		{ shape: "a file and a folder under merge", collision: "merge", name: "gm", objects: ["gmFile", "gmFolder"] },
		{ shape: "a file and a folder under merge-replace", collision: "merge-replace", name: "gm", objects: ["gmFile", "gmFolder"] }
	])("a getter with no setter on $shape, made data by another file", ({ collision, name, objects }) => {
		it("still refuses the module's own write in an open run", async () => {
			await load("getters", merging(collision));
			await api.other.noop();
			if (name === "gm") await api.gm.folderOnly();
			if (name === "gp") await api.gp.me;
			if (name === "gn") await api.gn.inner.me;
			if (name === "gx") await api.gx.held.me;
			if (name === "gm") await api.gm.me;
			await expect(
				during(
					1,
					async () => {
						for (const object of objects) await api.other.change(object, "data");
					},
					(view) => view[name].put()
				)
			).rejects.toThrow(TypeError);
		});
	});

	describe.each([
		{ collision: "merge", kept: "file" },
		{ collision: "merge-replace", kept: "folder" }
	])("an accessor on both sides of a $collision, after a reload of the node", ({ collision, kept }) => {
		it("is still the one the merge kept", async () => {
			await load("both", merging(collision));
			await api.pane.folderOnly();
			await api.pane.fileOnly();
			await api.slothlet.api.reload("pane");
			await api.pane.folderOnly();
			expect(written(api.pane)).toBe(`${kept}5`);
		});
	});
});
