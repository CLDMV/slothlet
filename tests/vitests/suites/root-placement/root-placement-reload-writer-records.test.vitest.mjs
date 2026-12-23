/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-reload-writer-records.test.vitest.mjs
 *	@Date: 2026-12-23T03:48:39-08:00 (1798026519)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T04:54:22-08:00 (1798030462)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a write to the api root keeps through what follows it (#1717): a host or module write over an
 * added member survives a path, module-id or `"."` reload and the full reload after it; an add over a written member
 * and its removal leave the writer's owner and history as they were, in each collision mode; and a member's user
 * metadata survives its delete, the put-back after it, and a reload.
 *
 * Fixture: `api_tests/api_test_root_placement` (`base/act.mjs` is root-module code; `m1/box.mjs` and `m2/box.mjs` are
 * the modules added at the root as `box`).
 */
process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "off", permissions: undefined },
			{ name: "on", permissions: { mode: "on", policy: "allow" } }
		].map((perm) => ({ mode, runtime, perm: perm.name, permissions: perm.permissions }))
	)
);

describe.each(CONFIGS)("what a write to the api root keeps — $mode / $runtime / permissions $perm", ({ mode, runtime, permissions }) => {
	let api;
	let boxID = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		boxID = null;
	});

	async function load() {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		return api;
	}

	/**
	 * Add one of the fixture modules at the api root as `box`.
	 * @param {string} id - The module's id (`"m1"` or `"m2"`).
	 * @param {string} [collisionMode] - The add's collision mode, when not the default.
	 * @returns {Promise<string>} The add's module id.
	 */
	async function addBox(id, collisionMode) {
		boxID = await api.slothlet.api.add("box", path.join(FIXTURE, id, "box.mjs"), {
			id,
			...(collisionMode ? { collision: { mode: collisionMode } } : {})
		});
		return boxID;
	}

	/**
	 * Write `box` from the host or from root-module code.
	 * @param {string} writer - `"host"` or `"module"`.
	 * @param {*} value - The value written.
	 * @returns {Promise<void>}
	 */
	async function writeBox(writer, value) {
		if (writer === "host") api.box = value;
		else expect(api.act.change("assign", "box", value)).toBe("done");
	}

	/**
	 * The module that owns the api root's `box` now.
	 * @returns {string|null} Its module id, or null.
	 */
	function ownerOf() {
		return resolveWrapper(api.box)?.____slothlet?.handlers?.ownership?.getCurrentOwner("box")?.moduleID ?? null;
	}

	/**
	 * The ownership history of the api root's `box`, top first.
	 * @returns {string[]} The entries' module ids.
	 */
	function historyOf() {
		return resolveWrapper(api.box)
			.____slothlet.handlers.ownership.getPathHistory("box")
			.map((entry) => entry.moduleID);
	}

	const WRITE_KINDS = [
		["object", { host: 1 }, (box) => box?.host === 1],
		["function", Object.assign(() => "fn", { tag: "fn" }), (box) => typeof box === "function" && box.tag === "fn"],
		["array", [1, 2], (box) => Array.isArray(box) && box[0] === 1]
	];

	const RELOADS = [
		["a path", () => api.slothlet.api.reload("box")],
		["the module id", () => api.slothlet.api.reload("m1")],
		[`"."`, () => api.slothlet.api.reload(".")]
	];

	// A: the write survives the reload, and the full reload after it. An array write runs with the `"."` reload only: a
	// path or module-id reload of the added module rebuilds its members into the written node (#1993).
	for (const writer of ["host", "module"]) {
		for (const [kind, value, holds] of WRITE_KINDS) {
			for (const [reloadName, runReload] of RELOADS) {
				if (kind === "array" && reloadName !== `"."`) continue;
				it(`a ${writer} write of a ${kind} over an added member survives ${reloadName} reload and the full reload after it`, async () => {
					await load();
					await addBox("m1");
					await writeBox(writer, value);
					await runReload();
					await api.slothlet.reload();
					expect(holds(api.box)).toBe(true);
				});
			}
		}
	}

	// The same write over a member the base folder loads. An array stands as an array after a path or `"."` reload,
	// though the rebuild takes its elements, so the row pins what it is, not what it holds.
	for (const writer of ["host", "module"]) {
		for (const [kind, value, holds] of WRITE_KINDS) {
			for (const [reloadName, target] of [
				["a path", "seed"],
				[`"."`, "."]
			]) {
				it(`a ${writer} write of a ${kind} over a loaded member survives ${reloadName} reload and the full reload after it`, async () => {
					await load();
					if (writer === "host") api.seed = value;
					else expect(api.act.change("assign", "seed", value)).toBe("done");
					await api.slothlet.api.reload(target);
					await api.slothlet.reload();
					expect(kind === "array" ? Array.isArray(api.seed) : holds(api.seed)).toBe(true);
				});
			}
		}
	}

	// A function and an array keep what they are through the add and its remove, as an object keeps its members.
	for (const collisionMode of ["merge", "merge-replace", "replace"]) {
		for (const writer of ["host", "module"]) {
			for (const [kind, value, holds] of WRITE_KINDS) {
				it(`a ${writer} write of a ${kind} stands after an add over it and its removal (${collisionMode})`, async () => {
					await load();
					await writeBox(writer, value);
					const writerOwner = ownerOf();
					await addBox("m1", collisionMode);
					await api.slothlet.api.remove("m1");
					expect(holds(api.box)).toBe(true);
					expect(ownerOf()).toBe(writerOwner);
				});
			}
		}
	}

	// B: owner and history after an add over the write, then the remove.
	for (const collisionMode of ["merge", "merge-replace", "replace"]) {
		for (const writer of ["host", "module"]) {
			it(`an add over a ${writer} write stacks above it and its removal gives the write's owner and history back (${collisionMode})`, async () => {
				await load();
				await writeBox(writer, { made: 1 });
				const writerOwner = ownerOf();
				const historyBefore = historyOf();
				await addBox("m1", collisionMode);
				await api.slothlet.api.remove("m1");
				expect(api.box.made).toBe(1);
				expect(ownerOf()).toBe(writerOwner);
				expect(historyOf()).toEqual(historyBefore);
			});
		}
	}

	it("a write over an added member keeps the writer's owner through an add and its remove over it", async () => {
		await load();
		await addBox("m2");
		await writeBox("module", { w: 1 });
		const writerOwner = ownerOf();
		await addBox("m1", "merge");
		await api.slothlet.api.remove("m1");
		expect(ownerOf()).toBe(writerOwner);
	});

	it("a write of 105 over an added member stands after the adds and removes over it are gone", async () => {
		await load();
		await addBox("m2");
		await writeBox("module", { first: 1 });
		await addBox("m1", "merge");
		await api.slothlet.api.remove("m1");
		await writeBox("module", 105);
		await api.slothlet.api.remove("m2");
		expect(api.box).toBe(105);
	});

	it("a function written over an added member after a path reload keeps its own member and its owner through an add and its remove", async () => {
		await load();
		await addBox("m1", "replace");
		await api.slothlet.api.reload("box");
		const fn = Object.assign(() => "fn", { tag: "fn" });
		await writeBox("module", fn);
		const writerOwner = ownerOf();
		await addBox("m2", "replace");
		await api.slothlet.api.remove("m2");
		expect(typeof api.box).toBe("function");
		expect(api.box.tag).toBe("fn");
		expect(ownerOf()).toBe(writerOwner);
	});

	it("re-adding the module a write replaced keeps the writer as the owner", async () => {
		await load();
		await addBox("m2");
		await writeBox("module", { w: 2 });
		const writerOwner = ownerOf();
		await addBox("m2");
		expect(ownerOf()).toBe(writerOwner);
	});

	it("a path reload of a written member keeps the writer as the owner through an add and its remove", async () => {
		await load();
		await writeBox("module", { w: 3 });
		const writerOwner = ownerOf();
		await api.slothlet.api.reload("box");
		await addBox("m1", "merge");
		await api.slothlet.api.remove("m1");
		expect(ownerOf()).toBe(writerOwner);
	});

	// D: user metadata after the delete, the put-back and the reload.
	const NOTE = { note: "kept" };

	async function noteSeed() {
		await load();
		api.slothlet.metadata.set("seed", NOTE);
	}

	for (const writer of ["host", "module"]) {
		it(`a ${writer} delete of a member keeps its user metadata for the put-back`, async () => {
			await noteSeed();
			if (writer === "host") delete api.seed;
			else expect(api.act.change("delete", "seed")).toBe("done");
			api.seed = { v: 1 };
			expect(await api.slothlet.metadata.get("seed")).toEqual(NOTE);
		});

		it(`a ${writer} delete of a member keeps its user metadata through the reload after it`, async () => {
			await noteSeed();
			if (writer === "host") delete api.seed;
			else expect(api.act.change("delete", "seed")).toBe("done");
			await api.slothlet.api.reload(".");
			expect(await api.slothlet.metadata.get("seed")).toEqual(NOTE);
		});
	}
});
