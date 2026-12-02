/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/data-member-reads.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:13:32-08:00 (1796199212)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member of a frozen data object, and a global or sticky regular expression's `lastIndex`, answer
 * a reader without a write rule the same as they answer one with it.
 *
 * @description
 * Fixture `api_test_data_member_reads`: `owner` exports a frozen object holding a `Map`, a `Date` and a typed
 * array, the same members unfrozen, and a global, a sticky and a flagless regular expression; `reader` reads them
 * through `self` with no write rule; `writer` holds a `:write` rule for the owner's subtree.
 *
 * A reader without the write is handed a member of a frozen object as the view it would be handed unfrozen, so
 * every change a read of it could make — a `Map`'s `set`, `delete` and `clear`, a `Date`'s setters, a typed array's
 * writes — is refused as the same change to an unfrozen member is, and `Object.isFrozen` and the member's descriptor
 * answer as plain JS answers them. A global or sticky regular expression moves `lastIndex` as `exec`, `test` and
 * the `Symbol` methods the language's string methods hand to it run, so through a view they are refused exactly as
 * a `lastIndex` write is — through the member path, through a brand call, and through the string methods called
 * with the view — while an expression with neither flag stays a read. The owner, and a module the write rule
 * grants, still change everything as plain JS does; a plain-JS twin runs the same operations beside each case.
 *
 * @module tests/vitests/suites/permissions/data-member-reads
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_data_member_reads");

/** Grants the writer every write in the owner's subtree. */
const WRITER_RULES = [
	{ caller: "writer.**", target: "owner.**:write", effect: "allow" },
	{ caller: "writer.**", target: "owner:write", effect: "allow" }
];

/** The refusal a change a reader without the write may not make is answered with. */
const REFUSED = { error: "LOOSE_SET_NOT_OWNED" };

/**
 * A plain-JS twin of the owner's exports.
 * @returns {object} The twin.
 */
const twin = () => ({
	cfg: Object.freeze({ map: new Map([["a", 1]]), when: new Date(0), bytes: new Uint8Array(4) }),
	open: { map: new Map([["a", 1]]), when: new Date(0), bytes: new Uint8Array(4) },
	re: /x/g,
	reY: /x/y,
	plain: /x/
});

/**
 * Run a change on the twin, reporting what it gave or threw, as the fixture's modules report.
 * @param {Function} change - The change.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (change) => {
	try {
		return { value: change() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * The owner's changes, run on the twin.
 * @param {object} t - The twin.
 * @returns {Record<string, {value?: unknown, error?: string}>} The outcome of each.
 */
const twinWriteOwn = (t) => ({
	mapSet: attempt(() => t.cfg.map.set("writer", 1)),
	dateSet: attempt(() => t.cfg.when.setTime(7)),
	bytesIndex: attempt(() => {
		t.cfg.bytes[0] = 9;
	}),
	openMapSet: attempt(() => t.open.map.set("writer", 1)),
	lastIndexWrite: attempt(() => {
		t.re.lastIndex = 2;
	}),
	exec: attempt(() => t.re.exec("axb"))
});

/**
 * The writer module's changes, run on the twin.
 * @param {object} t - The twin.
 * @returns {Record<string, {value?: unknown, error?: string}>} The outcome of each.
 */
const twinWriterChanges = (t) => ({
	frozenMapSet: attempt(() => t.cfg.map.set("writer", 1)),
	frozenMapDelete: attempt(() => t.cfg.map.delete("a")),
	frozenDateSet: attempt(() => t.cfg.when.setTime(7)),
	frozenBytesIndex: attempt(() => {
		t.cfg.bytes[0] = 9;
	}),
	gLastIndexWrite: attempt(() => {
		t.re.lastIndex = 2;
	}),
	gExec: attempt(() => t.re.exec("axb")),
	gTest: attempt(() => t.re.test("x"))
});

/**
 * What the owner holds, on the twin (the fixture's `state()` answers the same keys).
 * @param {object} t - The twin.
 * @returns {Record<string, *>} The twin's state.
 */
const twinState = (t) => ({
	mapKeys: [...t.cfg.map.keys()].join(","),
	mapA: t.cfg.map.get("a"),
	whenTime: t.cfg.when.getTime(),
	bytes0: t.cfg.bytes[0],
	lastIndex: t.re.lastIndex,
	lastIndexY: t.reY.lastIndex,
	lastIndexPlain: t.plain.lastIndex,
	openKeys: [...t.open.map.keys()].join(",")
});

/** The reader's changes to the frozen member, each its own call. */
const FROZEN_CHANGES = ["frozenMapSet", "frozenMapDelete", "frozenMapClear", "frozenDateSet", "frozenBytesIndex", "frozenBytesFill"];

/** The reader's changes to the unfrozen member, each its own call. */
const OPEN_CHANGES = ["openMapSet", "openDateSet"];

/** The reader's uses of the global and sticky expressions that move `lastIndex`, through the member path. */
const REGEXP_MEMBER_CHANGES = [
	"gExec",
	"gTest",
	"gSymbolMatch",
	"gMatchAll",
	"gReplace",
	"gSearch",
	"gSplit",
	"gStringMatch",
	"gStringReplace",
	"gStringSearch",
	"gStringSplit",
	"gStringMatchAll",
	"yExec",
	"yTest"
];

/** The reader's uses of the global expression through a brand call or a string method called with the view. */
const REGEXP_BRAND_CHANGES = [
	"brandGExec",
	"brandGTest",
	"brandGMatch",
	"brandGMatchAll",
	"brandGReplace",
	"brandGSearch",
	"brandGSplit",
	"brandGStringMatch",
	"brandGStringReplace",
	"brandGStringSearch",
	"brandGStringSplit",
	"brandGStringMatchAll",
	"brandYExec"
];

describe.each(getMatrixConfigs({}))("data member reads: a reader without a write rule > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base, `owner`, `reader` and `writer`.
	 * @param {object} [permissions={}] - The permission settings.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = {}) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions
		});
		await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"), { id: "owner" });
		await api.slothlet.api.add("reader", path.join(FIXTURE, "reader"), { id: "reader" });
		await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
		return api;
	}

	it("reads the owner's state as the plain twin holds it", async () => {
		await load();
		expect(await api.owner.state()).toEqual(twinState(twin()));
	});

	it("cannot change a member of a frozen data object, and reads it as an unfrozen one", async () => {
		await load();
		const initial = await api.owner.state();
		for (const name of FROZEN_CHANGES) {
			expect(await api.reader[name]()).toEqual(REFUSED);
			expect(await api.owner.state()).toEqual(initial);
		}
	});

	it("cannot change an unfrozen member either, so a frozen one answers no differently", async () => {
		await load();
		const initial = await api.owner.state();
		for (const name of OPEN_CHANGES) {
			expect(await api.reader[name]()).toEqual(REFUSED);
			expect(await api.owner.state()).toEqual(initial);
		}
	});

	it("reads a frozen member as plain JS answers it", async () => {
		await load();
		const t = twin();
		expect(await api.reader.frozenMapGet()).toEqual({ value: 1 });
		expect(await api.reader.frozenMapIsMap()).toEqual({ value: true });
		expect(await api.reader.frozenIsFrozen()).toEqual({ value: Object.isFrozen(t.cfg) });
		expect(await api.reader.frozenDescriptor()).toEqual({
			value: { same: true, writable: false, configurable: false, enumerable: true }
		});
		const descriptor = Object.getOwnPropertyDescriptor(t.cfg, "map");
		expect(descriptor).toEqual({ value: expect.anything(), writable: false, configurable: false, enumerable: true });
	});

	it("cannot move a global or sticky expression's lastIndex through the member path", async () => {
		await load();
		const initial = await api.owner.state();
		for (const name of REGEXP_MEMBER_CHANGES) {
			expect(await api.reader[name]()).toEqual(REFUSED);
			expect(await api.owner.state()).toEqual(initial);
		}
		expect(await api.reader.gLastIndexWrite()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
	});

	it("cannot move a global or sticky expression's lastIndex through a brand call or a string method", async () => {
		await load();
		const initial = await api.owner.state();
		for (const name of REGEXP_BRAND_CHANGES) {
			expect(await api.reader[name]()).toEqual(REFUSED);
			expect(await api.owner.state()).toEqual(initial);
		}
	});

	it("reads an expression with neither flag as it reads one with them, on both paths", async () => {
		await load();
		const t = twin();
		expect(await api.reader.plainExec()).toEqual(attempt(() => t.plain.exec("x")));
		expect(await api.reader.plainTest()).toEqual(attempt(() => t.plain.test("x")));
		expect(await api.reader.brandPlainExec()).toEqual(attempt(() => RegExp.prototype.exec.call(t.plain, "x")));
		expect(await api.reader.brandPlainTest()).toEqual(attempt(() => RegExp.prototype.test.call(t.plain, "x")));
	});

	it("leaves the owner, and a module the write rule grants, everything plain JS gives them", async () => {
		await load({ rules: WRITER_RULES });
		const t = twin();
		expect(await api.owner.writeOwn()).toEqual(twinWriteOwn(t));
		expect(await api.owner.state()).toEqual(twinState(t));
		const expected = twinWriterChanges(t);
		const outcomes = {};
		for (const name of Object.keys(expected)) outcomes[name] = await api.writer[name]();
		expect(outcomes).toEqual(expected);
		expect(await api.owner.state()).toEqual(twinState(t));
	});
});
