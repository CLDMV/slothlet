/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-full-reload-merged-accessor.test.vitest.mjs
 *	@Date: 2026-12-22T14:00:24-08:00 (1797976824)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T15:22:52-08:00 (1797981772)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Regression coverage for #2138: a full reload (`api.slothlet.api.reload()`) dropped
 * the accessor members a merge add put on a node. The base module's reload replaces the shared
 * node's content with its own fresh build, and the members the added module merged onto the node
 * survive only through the custom-property carry — which reads every member it carries as a VALUE
 * and deliberately never touches an accessor (reading one runs the module's getter). The accessor
 * was therefore wiped with the rest of the old content and never restored, while the added
 * module's data members came back. Expected: after a full reload the node has the same members it
 * had before, the accessor among them, still an accessor and still answering through its getter.
 * @module tests/vitests/suites/api-manager/api-manager-full-reload-merged-accessor
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

// base/h/box.mjs exports { plain: 1 } (the base's member);
// x/h/box.mjs exports { xonly: 3, get me() { return this.xonly; } } — the added module's data
// member and its accessor, merged onto the base's node.
const FIXTURE = path.resolve(TEST_DIRS.API_TEST, "../api_test_2138_full_reload_merge_accessor");
const BASE = path.join(FIXTURE, "base");
const XDIR = path.join(FIXTURE, "x");

describe.each([
	["eager", "async", "merge"],
	["eager", "async", "merge-replace"],
	["eager", "async", "replace"],
	["eager", "live", "merge"],
	["eager", "live", "merge-replace"],
	["eager", "live", "replace"],
	["lazy", "async", "merge"],
	["lazy", "async", "merge-replace"],
	["lazy", "async", "replace"],
	["lazy", "live", "merge"],
	["lazy", "live", "merge-replace"],
	["lazy", "live", "replace"]
])("full reload keeps a merged accessor (%s, %s, %s)", (mode, runtime, collision) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("still lists the accessor member after a full reload", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		expect(Object.keys(api.h.box).sort()).toEqual(["me", "plain", "xonly"]);

		await api.slothlet.api.reload();

		// #2138: the accessor was the one member the carry dropped.
		expect(Object.keys(api.h.box).sort()).toEqual(["me", "plain", "xonly"]);
	});

	it("answers the accessor through its getter after a full reload", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		expect(api.h.box.me).toBe(3);

		await api.slothlet.api.reload();

		expect(api.h.box.me).toBe(3);
		// Still an accessor, not the value its getter returned at collect time: the descriptor
		// carries the module's own getter (and no setter — the module wrote a getter-only one), so a
		// later write to xonly is what the getter answers.
		const described = Object.getOwnPropertyDescriptor(api.h.box, "me");
		expect(typeof described.get).toBe("function");
		expect(described.set).toBeUndefined();
	});

	it("keeps the data members the reload's module does not provide", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		await api.slothlet.api.reload();

		expect(api.h.box.plain).toBe(1);
		expect(api.h.box.xonly).toBe(3);
	});

	it("keeps the accessor across a selective reload of the added module", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(["me", "plain", "xonly"]);
		expect(api.h.box.me).toBe(3);
	});

	it("answers the getter through a write made after the reload", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		await api.slothlet.api.reload();

		// The carried getter is the module's own, so a write to xonly made after the reload is what
		// it answers.
		api.h.box.xonly = 7;
		expect(api.h.box.me).toBe(7);
	});
});

// The r2 rows: the reloading module's own file no longer exports an accessor it exported last
// time. The carry must keep only accessors a module NOT being reloaded contributed — the node has
// what the files export now, as plain JS has. The fixtures are written at runtime so each row can
// edit a file between the build and the reload.
const MUTATE_ROOT = path.join(process.cwd(), "tmp", "agents", "f2059", "2138-mutate");

const MEMBER = {
	base: {
		initial: `export default { plain: 1, get bme() { return "base-getter"; } };\n`,
		drop: `export default { plain: 1 };\n`,
		rename: `export default { plain: 1, get bme2() { return "base-getter"; } };\n`,
		convert: `export default { plain: 1, bme: "base-data" };\n`
	},
	x: {
		initial: `export default { xonly: 3, get me() { return this.xonly; }, get fn() { return "x-fn"; } };\n`,
		drop: `export default { xonly: 3 };\n`,
		rename: `export default { xonly: 3, get me2() { return this.xonly; }, get fn2() { return "x-fn"; } };\n`,
		convert: `export default { xonly: 3, me: "x-data", fn: "x-fn-data" };\n`
	}
};

let mutateSeq = 0;
const freshCase = (label) => {
	const dir = path.join(MUTATE_ROOT, `${++mutateSeq}-${label}`);
	mkdirSync(path.join(dir, "base", "h"), { recursive: true });
	mkdirSync(path.join(dir, "x", "h"), { recursive: true });
	writeFileSync(path.join(dir, "base", "h", "box.mjs"), MEMBER.base.initial);
	writeFileSync(path.join(dir, "x", "h", "box.mjs"), MEMBER.x.initial);
	return dir;
};
const writeMember = (dir, side, variant) => writeFileSync(path.join(dir, side, "h", "box.mjs"), MEMBER[side][variant]);

const asData = (node, key, value) => {
	const described = Object.getOwnPropertyDescriptor(node, key);
	expect(described.get).toBeUndefined();
	expect(described.value).toBe(value);
};

afterAll(() => {
	rmSync(MUTATE_ROOT, { recursive: true, force: true });
});

const INITIAL_BASE_KEYS = ["bme", "fn", "me", "plain", "xonly"];

describe.each([
	["eager", "async", "merge"],
	["eager", "async", "merge-replace"],
	["eager", "async", "replace"],
	["eager", "live", "merge"],
	["eager", "live", "merge-replace"],
	["eager", "live", "replace"],
	["lazy", "async", "merge"],
	["lazy", "async", "merge-replace"],
	["lazy", "async", "replace"],
	["lazy", "live", "merge"],
	["lazy", "live", "merge-replace"],
	["lazy", "live", "replace"]
])("the reloading module's own dropped accessors are not carried back (%s, %s, %s)", (mode, runtime, collision) => {
	let api;
	let restoreDebugOutput;

	const buildCase = async (label) => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = freshCase(label);
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x", collision: { mode: collision } });
		// Materialize the node before the reload so the reload restores a wrapper that holds the
		// merged members, in every mode.
		void api.h.box.plain;
		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		return dir;
	};

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("a full reload drops the accessor the base file dropped", async () => {
		const dir = await buildCase("base-drop-full");
		writeMember(dir, "base", "drop");
		await api.slothlet.api.reload();

		expect(Object.keys(api.h.box).sort()).toEqual(["fn", "me", "plain", "xonly"]);
		expect(api.h.box.bme).toBeUndefined();
		expect(api.h.box.me).toBe(3);
		expect(api.h.box.fn).toBe("x-fn");
	});

	it("a full reload drops the accessor the base file renamed", async () => {
		const dir = await buildCase("base-rename-full");
		writeMember(dir, "base", "rename");
		await api.slothlet.api.reload();

		expect(Object.keys(api.h.box).sort()).toEqual(["bme2", "fn", "me", "plain", "xonly"]);
		expect(api.h.box.bme).toBeUndefined();
		expect(api.h.box.bme2).toBe("base-getter");
		expect(api.h.box.me).toBe(3);
	});

	it("a full reload turns the accessor the base file converted into a data member", async () => {
		const dir = await buildCase("base-convert-full");
		writeMember(dir, "base", "convert");
		await api.slothlet.api.reload();

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		asData(api.h.box, "bme", "base-data");
		expect(api.h.box.me).toBe(3);
	});

	it("a selective reload keeps the accessor the base file dropped", async () => {
		const dir = await buildCase("base-drop-x");
		writeMember(dir, "base", "drop");
		await api.slothlet.api.reload("x");

		// The base did not reload, so its content is still live and the accessor stays.
		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.bme).toBe("base-getter");
		expect(api.h.box.me).toBe(3);
	});

	it("a selective reload keeps the accessor the base file renamed", async () => {
		const dir = await buildCase("base-rename-x");
		writeMember(dir, "base", "rename");
		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.bme).toBe("base-getter");
		expect(api.h.box.bme2).toBeUndefined();
	});

	it("a selective reload keeps the accessor the base file converted", async () => {
		const dir = await buildCase("base-convert-x");
		writeMember(dir, "base", "convert");
		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.bme).toBe("base-getter");
	});

	it("a path reload keeps the accessor the base file dropped", async () => {
		const dir = await buildCase("base-drop-h");
		writeMember(dir, "base", "drop");
		await api.slothlet.api.reload("h");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.bme).toBe("base-getter");
	});

	it("a path reload keeps the accessor the base file renamed", async () => {
		const dir = await buildCase("base-rename-h");
		writeMember(dir, "base", "rename");
		await api.slothlet.api.reload("h");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.bme).toBe("base-getter");
	});

	it("a path reload keeps the accessor the base file converted", async () => {
		const dir = await buildCase("base-convert-h");
		writeMember(dir, "base", "convert");
		await api.slothlet.api.reload("h");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.bme).toBe("base-getter");
	});

	it("a full reload keeps the accessors the added file dropped", async () => {
		const dir = await buildCase("x-drop-full");
		writeMember(dir, "x", "drop");
		await api.slothlet.api.reload();

		// The added module did not reload, so its content is still live and its accessors stay.
		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.me).toBe(3);
		expect(api.h.box.fn).toBe("x-fn");
	});

	it("a full reload keeps the accessors the added file renamed", async () => {
		const dir = await buildCase("x-rename-full");
		writeMember(dir, "x", "rename");
		await api.slothlet.api.reload();

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		expect(api.h.box.me).toBe(3);
		expect(api.h.box.fn).toBe("x-fn");
	});

	it("a full reload keeps the accessors the added file converted", async () => {
		const dir = await buildCase("x-convert-full");
		writeMember(dir, "x", "convert");
		await api.slothlet.api.reload();

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		const described = Object.getOwnPropertyDescriptor(api.h.box, "me");
		expect(typeof described.get).toBe("function");
		expect(api.h.box.me).toBe(3);
	});

	it("a selective reload drops the accessors the added file dropped", async () => {
		const dir = await buildCase("x-drop-x");
		writeMember(dir, "x", "drop");
		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(["bme", "plain", "xonly"]);
		expect(api.h.box.me).toBeUndefined();
		expect(api.h.box.fn).toBeUndefined();
		expect(api.h.box.bme).toBe("base-getter");
	});

	it("a selective reload drops the accessors the added file renamed", async () => {
		const dir = await buildCase("x-rename-x");
		writeMember(dir, "x", "rename");
		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(["bme", "fn2", "me2", "plain", "xonly"]);
		expect(api.h.box.me).toBeUndefined();
		expect(api.h.box.fn).toBeUndefined();
		expect(api.h.box.me2).toBe(3);
		expect(api.h.box.fn2).toBe("x-fn");
	});

	it("a selective reload turns the accessors the added file converted into data members", async () => {
		const dir = await buildCase("x-convert-x");
		writeMember(dir, "x", "convert");
		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		asData(api.h.box, "me", "x-data");
		asData(api.h.box, "fn", "x-fn-data");
	});

	it("a path reload drops the accessors the added file dropped", async () => {
		const dir = await buildCase("x-drop-h");
		writeMember(dir, "x", "drop");
		await api.slothlet.api.reload("h");

		expect(Object.keys(api.h.box).sort()).toEqual(["bme", "plain", "xonly"]);
		expect(api.h.box.me).toBeUndefined();
		expect(api.h.box.fn).toBeUndefined();
		expect(api.h.box.bme).toBe("base-getter");
	});

	it("a path reload drops the accessors the added file renamed", async () => {
		const dir = await buildCase("x-rename-h");
		writeMember(dir, "x", "rename");
		await api.slothlet.api.reload("h");

		expect(Object.keys(api.h.box).sort()).toEqual(["bme", "fn2", "me2", "plain", "xonly"]);
		expect(api.h.box.me).toBeUndefined();
		expect(api.h.box.fn).toBeUndefined();
		expect(api.h.box.me2).toBe(3);
		expect(api.h.box.fn2).toBe("x-fn");
	});

	it("a path reload turns the accessors the added file converted into data members", async () => {
		const dir = await buildCase("x-convert-h");
		writeMember(dir, "x", "convert");
		await api.slothlet.api.reload("h");

		expect(Object.keys(api.h.box).sort()).toEqual(INITIAL_BASE_KEYS);
		asData(api.h.box, "me", "x-data");
		asData(api.h.box, "fn", "x-fn-data");
	});
});
