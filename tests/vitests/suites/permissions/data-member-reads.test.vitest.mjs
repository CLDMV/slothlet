/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/data-member-reads.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:54-08:00 (1797751434)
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
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURE = path.resolve("api_tests/api_test_data_member_reads");

/** Grants the writer every write in the owner's subtree. */
const WRITER_RULES = [
	{ caller: "writer.**", target: "owner.**:write", effect: "allow" },
	{ caller: "writer.**", target: "owner:write", effect: "allow" }
];

/** The refusal a change a reader without the write may not make is answered with. */
const REFUSED = { error: "LOOSE_SET_NOT_OWNED" };

/** The map the twin's getter returns, so the twin's getter hands the same map each read. */
const twinMap = new Map([["a", 1]]);

/**
 * A plain-JS twin of the owner's exports.
 * @returns {object} The twin.
 */
const twin = () => ({
	cfg: Object.freeze({ map: new Map([["a", 1]]), when: new Date(0), bytes: new Uint8Array(4) }),
	open: { map: new Map([["a", 1]]), when: new Date(0), bytes: new Uint8Array(4) },
	re: /x/g,
	reY: /x/y,
	plain: /x/,
	withGetter: Object.freeze({
		get map() {
			return twinMap;
		}
	}),
	protoMap: Object.freeze(Object.create(new Map([["a", 1]])))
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
const REGEXP_MEMBER_CHANGES = ["gExec", "gTest", "gSymbolMatch", "gReplace", "gStringMatch", "gStringReplace", "yExec", "yTest"];

/** The reader's uses of the global expression through a brand call or a string method called with the view. */
const REGEXP_BRAND_CHANGES = [
	"brandGExec",
	"brandGTest",
	"brandGMatch",
	"brandGReplace",
	"brandGStringMatch",
	"brandGStringReplace",
	"brandYExec"
];

describe.each(getMatrixConfigs({}))("data member reads: a reader without a write rule > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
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

	it("reads the uses of a global expression that never change it, on both paths", async () => {
		await load();
		const t = twin();
		const reads = {
			gSearch: attempt(() => t.re[Symbol.search]("xaxb")),
			gSplit: attempt(() => t.re[Symbol.split]("xaxb")),
			gMatchAll: attempt(() => [...t.re[Symbol.matchAll]("axb")].length),
			gStringSearch: attempt(() => "xaxb".search(t.re)),
			gStringSplit: attempt(() => "xaxb".split(t.re)),
			gStringMatchAll: attempt(() => [..."axb".matchAll(t.re)].length),
			brandGSplit: attempt(() => RegExp.prototype[Symbol.split].call(t.re, "xaxb")),
			brandGSearch: attempt(() => RegExp.prototype[Symbol.search].call(t.re, "xaxb")),
			brandGMatchAll: attempt(() => [...RegExp.prototype[Symbol.matchAll].call(t.re, "axb")].length),
			brandGStringSearch: attempt(() => String.prototype.search.call("xaxb", t.re)),
			brandGStringSplit: attempt(() => String.prototype.split.call("xaxb", t.re)),
			brandGStringMatchAll: attempt(() => [...String.prototype.matchAll.call("axb", t.re)].length)
		};
		const initial = await api.owner.state();
		for (const [name, expected] of Object.entries(reads)) {
			expect(await api.reader[name]()).toEqual(expected);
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

	it("cannot change a frozen member through a method or a getter it puts on the map's prototype, and the twin does", async () => {
		await load();
		const t = twin();
		const initial = await api.owner.state();
		expect(await api.reader.frozenMapProtoMethod()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
		expect(await api.reader.frozenMapProtoGetter()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
		// the twin's own use of a method it puts there changes the member, as plain JS does
		const before = [...t.cfg.map.keys()].join(",");
		const changed = attempt(() => {
			Map.prototype.__probeMethod = function () {
				this.set("twin", 1);
				return "ran";
			};
			try {
				return t.cfg.map.__probeMethod();
			} finally {
				delete Map.prototype.__probeMethod;
			}
		});
		expect(changed).toEqual({ value: "ran" });
		expect([...t.cfg.map.keys()].join(",")).toBe(before + ",twin");
	});

	it("lets a module the write rule grant change a frozen member through a method it puts on the map's prototype", async () => {
		await load({ rules: WRITER_RULES });
		const t = twin();
		const changed = attempt(() => {
			Map.prototype.__probeMethod = function () {
				this.set("writer", 1);
				return "ran";
			};
			try {
				return t.cfg.map.__probeMethod();
			} finally {
				delete Map.prototype.__probeMethod;
			}
		});
		expect(await api.writer.frozenMapProtoMethod()).toEqual(changed);
		expect(await api.owner.state()).toEqual(twinState(t));
	});

	it("answers a frozen member handed over by a module the write rule grants as it answers a read of it", async () => {
		await load({ rules: WRITER_RULES });
		const t = twin();
		const initial = await api.owner.state();
		expect(await api.reader.viaWriterFrozenSet()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
		expect(await api.reader.viaWriterOpenSet()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
		// the writer's own use of what it handed over changes it, as plain JS does
		expect(await api.writer.handFrozenSet()).toEqual(attempt(() => t.cfg.map.set("writer", 1)));
		expect(await api.owner.state()).toEqual(twinState(t));
	});

	it("answers a frozen member for the rules of the moment, as an unfrozen one does", async () => {
		await load({ rules: WRITER_RULES });
		const t = twin();
		// granted, a change through a read made under the grant goes through
		const grant = api.slothlet.permissions.rules.add({ caller: "reader.**", target: "owner.**:write", effect: "allow" });
		expect(await api.reader.frozenMapSet()).toEqual(attempt(() => t.cfg.map.set("added", 1)));
		api.slothlet.permissions.rules.remove(grant);
		// the grant gone, a fresh read answers as a read without it does
		expect(await api.reader.frozenMapSet()).toEqual(REFUSED);
		expect(await api.reader.openMapSet()).toEqual(REFUSED);
		// a read made before the grant keeps answering for the rules of the moment too
		const grantAgain = api.slothlet.permissions.rules.add({ caller: "reader.**", target: "owner.**:write", effect: "allow" });
		expect(await api.reader.frozenMapSet()).toEqual(attempt(() => t.cfg.map.set("added", 1)));
		api.slothlet.permissions.rules.remove(grantAgain);
		expect(await api.owner.state()).toEqual(twinState(t));
	});

	it("hands a frozen holder's own prototype out as a view under the same rules", async () => {
		await load();
		const t = twin();
		const initial = await api.owner.state();
		expect(await api.reader.protoMapGet()).toEqual({ value: 1 });
		expect(await api.reader.protoMapIsMap()).toEqual({ value: true });
		expect(await api.reader.protoMapSet()).toEqual(REFUSED);
		expect(await api.reader.protoMapKeys()).toEqual({ value: "a" });
		expect(await api.owner.state()).toEqual(initial);
		// the twin's write to the prototype lands, as plain JS does
		expect(attempt(() => Object.getPrototypeOf(t.protoMap).set("twin", 1))).toEqual({ value: expect.anything() });
	});

	it("lets a reader define a frozen member with the view it holds of it, and refuses a definition that would change it", async () => {
		await load();
		const t = twin();
		const initial = await api.owner.state();
		expect(await api.reader.defineSameView()).toEqual({ value: "ok" });
		expect(await api.reader.defineSameViewAttrs()).toEqual({ value: "ok" });
		expect(await api.reader.defineEnumOnly()).toEqual({ value: "ok" });
		expect(await api.reader.defineOther()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
		// the twin's definitions that change nothing succeed, as plain JS does; one that would change the member throws
		expect(attempt(() => Object.defineProperty(t.cfg, "map", { value: t.cfg.map }) && "ok")).toEqual({ value: "ok" });
		expect(
			attempt(
				() => Object.defineProperty(t.cfg, "map", { value: t.cfg.map, writable: false, enumerable: true, configurable: false }) && "ok"
			)
		).toEqual({
			value: "ok"
		});
		expect(attempt(() => Object.defineProperty(t.cfg, "map", { value: new Map() }))).toEqual({ error: "TypeError" });
	});

	it("hands a map a getter on the holder returns out as it hands a member out", async () => {
		await load();
		const t = twin();
		const initial = await api.owner.state();
		expect(await api.reader.getterMapGet()).toEqual({ value: 1 });
		expect(await api.reader.getterMapSet()).toEqual(REFUSED);
		expect(await api.reader.getterMapKeys()).toEqual({ value: "a" });
		expect(await api.reader.openGetterMapGet()).toEqual({ value: 1 });
		expect(await api.reader.openGetterMapSet()).toEqual(REFUSED);
		expect(await api.owner.state()).toEqual(initial);
		// the twin's write to the map the getter returns lands, as plain JS does
		expect(attempt(() => t.withGetter.map.set("twin", 1))).toEqual({ value: expect.anything() });
	});

	it("refuses a reader without the write the same changes in a run of its own, and keeps a module the write grants its writes in the run", async () => {
		await load({ rules: WRITER_RULES });
		const initial = await api.owner.state();
		await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				expect(await api.reader.frozenMapSet()).toEqual(REFUSED);
				expect(await api.reader.openMapSet()).toEqual(REFUSED);
				expect(await api.reader.getterMapSet()).toEqual(REFUSED);
				// a module the write rule grants keeps its writes in the run: it reads them back, and the instance is as it was
				const t = twin();
				expect(await api.writer.frozenMapSet()).toEqual(attempt(() => t.cfg.map.set("writer", 1)));
				expect(await api.writer.openMapSet()).toEqual(attempt(() => t.open.map.set("writer", 1)));
			}
		});
		expect(await api.owner.state()).toEqual(initial);
	});
});
