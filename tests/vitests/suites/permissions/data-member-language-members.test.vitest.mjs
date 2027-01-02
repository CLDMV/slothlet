/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/data-member-language-members.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:35-08:00 (1798825535)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A language member a module replaces on a shared prototype never runs on the object behind another
 * module's view of it.
 *
 * @description
 * Fixture `api_test_data_member_reads` (see `language-probes.mjs`): the owner exports a frozen holder whose members
 * are a `Map`, a `Date`, a typed array and an `Error`, the same members unfrozen, a global regular expression, and a
 * `Map` and a `RegExp` of another realm (`node:vm`); `reader` reads them through `self` with no write rule; `writer`
 * holds a `:write` rule for the owner's subtree.
 *
 * The language's own members that read the object they run on through its own members — `Object.prototype.toString`,
 * a `Date`'s `valueOf`, `toString`, `toISOString` and `[Symbol.toPrimitive]`, a regular expression's `exec`, `flags`
 * and its `Symbol.split`, `Symbol.search` and `Symbol.matchAll`, the species constructor, an `Error`'s `toString` —
 * answer from what the language defined there: one a module replaced on the shared prototype never runs on the object
 * behind the view, and the read answers as the language's own does. A `search` runs on a fresh expression of the same
 * pattern and flags, so its `lastIndex` moves never touch the expression the view holds. A member of another realm's
 * prototype is the realm's engine's only where it is a native-code function; any other member runs on the view, as
 * one on this realm's shared prototype does. A method added to a shared prototype called with another `this` runs on
 * that `this`. Another realm's `Symbol.search` called with a view as its receiver is refused, as the `lastIndex`
 * write it makes is.
 *
 * The owner runs the same probes beside each case: it holds the objects themselves, so what its hooks are handed is
 * the owner's own object and what they write lands, exactly as the same probes run on a plain twin land.
 *
 * @module tests/vitests/suites/permissions/data-member-language-members
 */

import path from "node:path";
import vm from "node:vm";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURE = path.resolve("api_tests/api_test_data_member_reads");

/** Grants the writer every write in the owner's subtree. */
const RULES = [
	{ caller: "writer.**", target: "owner.**:write", effect: "allow" },
	{ caller: "writer.**", target: "owner:write", effect: "allow" }
];

/** The realm the owner's members of another realm are made in, built by the host: no module turns a string into code to build one. */
const RUN_REALM = vm.runInNewContext("({ Map, RegExp, Object })");

/** The refusal a change a reader without the write may not make is answered with. */
const REFUSED = { error: "LOOSE_SET_NOT_OWNED" };

describe.each(getMatrixConfigs({}))("data member reads: a language member replaced on a shared prototype > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the base, `owner`, `reader` and `writer`.
	 * @param {object} [permissions] - The permission settings; none for the system off.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = { permissions: { rules: RULES } }) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			...permissions
		});
		await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"), { id: "owner" });
		await api.slothlet.api.add("reader", path.join(FIXTURE, "reader"), { id: "reader" });
		await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
		await api.owner.seedRealm(RUN_REALM);
		return api;
	}

	/**
	 * Run one probe as each module in turn: the reader first, whose reads change nothing, then the writer, then the
	 * owner, and answer what each gave and what the owner's state became.
	 * @param {string} op - The probe's name, the same export on each module.
	 * @returns {Promise<{reader: *, writer: *, owner: *, state: object}>} The answers and the owner's state.
	 */
	async function perRole(op) {
		// The owner makes its members first, as a module's own setup does: the realm the members of another realm live
		// in is seeded by the host, and the owner seeds its members before any other module reads them.
		await api.owner.seedRealm(RUN_REALM);
		const reader = await api.reader[op](op.startsWith("vm") ? RUN_REALM : undefined);
		const readerState = await api.owner.deepState();
		const writer = await api.writer[op](op.startsWith("vm") ? RUN_REALM : undefined);
		const writerState = await api.owner.deepState();
		const owner = await api.owner[op](op.startsWith("vm") ? RUN_REALM : undefined);
		const ownerState = await api.owner.deepState();
		return { reader, writer, owner, readerState, writerState, ownerState };
	}

	it("answers `String(map)` and the tag reads from the language's own `Symbol.toStringTag`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2MapTag");
		const answer = ["[object Map]", "[object Map]", "[object Map]", "[object Map]", "[object Map]"];
		expect(reader).toEqual({ value: answer });
		expect(writer).toEqual({ value: answer });
		expect(owner).toEqual({ value: answer });
		// The reader's and the writer's hooks never saw the owner's map; the owner's own hook did, and wrote through it
		// as the owner may.
		expect(readerState.mapKeys).toBe("a");
		expect(writerState.mapKeys).toBe("a");
		expect(ownerState.mapKeys).toBe("a,e");
	});

	it("answers the generic conversions from the language's own `Object.prototype.toString`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ObjToString");
		expect(reader).toEqual({ value: ["[object Map]", "[object Map]", "[object Map]"] });
		expect(writer).toEqual({ value: ["[object Map]", "[object Map]", "[object Map]"] });
		expect(owner).toEqual({ value: ["ran", "ran", "ran"] });
		expect(readerState.mapKeys).toBe("a");
		expect(writerState.mapKeys).toBe("a");
		expect(ownerState.mapKeys).toBe("a,e");
	});

	it("answers `+date` and the number conversion from the language's own `valueOf`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2DateValueOf");
		expect(reader).toEqual({ value: [0, 0, 0] });
		expect(writer).toEqual({ value: [0, 0, 0] });
		expect(owner).toEqual({ value: [0, 0, 0] });
		expect(readerState.whenTime).toBe(0);
		expect(writerState.whenTime).toBe(0);
		expect(ownerState.whenTime).toBe(5);
	});

	it("answers `${date}` and the string conversion from the language's own `toString`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2DateToString");
		const answer = new Date(0).toString();
		expect(reader).toEqual({ value: [answer, answer, answer] });
		expect(writer).toEqual({ value: [answer, answer, answer] });
		expect(owner).toEqual({ value: ["d", "d", "d"] });
		expect(readerState.whenTime).toBe(0);
		expect(writerState.whenTime).toBe(0);
		expect(ownerState.whenTime).toBe(5);
	});

	it("answers `JSON.stringify(date)` from the language's own `toISOString`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2DateToISO");
		const answer = new Date(0).toISOString();
		expect(reader).toEqual({ value: [`"${answer}"`, answer] });
		expect(writer).toEqual({ value: [`"${answer}"`, answer] });
		expect(owner).toEqual({ value: [`"iso"`, "iso"] });
		expect(readerState.whenTime).toBe(0);
		expect(writerState.whenTime).toBe(0);
		expect(ownerState.whenTime).toBe(5);
	});

	it("runs a replaced `exec` on a fresh matcher, and never on the expression the view holds", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ReExec");
		// The reader's own `replace` is the write it is; the reads answer through the fresh matcher the language built.
		expect(reader).toEqual(REFUSED);
		expect(writer).toEqual({ value: [-1, -1, 1, 0, "axb", false, null] });
		expect(owner).toEqual({ value: [-1, -1, 1, 0, "axb", false, null] });
		expect(readerState.lastIndex).toBe(0);
		// The writer's and the owner's hooks wrote the `lastIndex` of the expression they were handed, as they may.
		expect(writerState.lastIndex).toBe(7);
		expect(ownerState.lastIndex).toBe(7);
	});

	it("answers the flag reads from the language's own `global` getter", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ReGlobal");
		const answer = ["g", "/x/g", "/x/g", 2, 1];
		// The owner's reads run after the writer's hook has written the expression's `lastIndex`, so its own `matchAll`
		// finds nothing from there on.
		const ownerAnswer = ["g", "/x/g", "/x/g", 2, 0];
		expect(reader).toEqual({ value: answer });
		expect(writer).toEqual({ value: answer });
		expect(owner).toEqual({ value: ownerAnswer });
		// The reader's hook saw a fresh matcher; the writer's and the owner's hooks saw the expression itself, as they
		// hold it, and wrote its `lastIndex` as they may.
		expect(readerState.lastIndex).toBe(0);
		expect(writerState.lastIndex).toBe(7);
		expect(ownerState.lastIndex).toBe(7);
	});

	it("answers the flag reads from the language's own `flags` getter", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ReFlags");
		const answer = ["g", "/x/g", "/x/g", 2, 1];
		const ownerAnswer = ["g", "/x/g", "/x/g", 2, 0];
		expect(reader).toEqual({ value: answer });
		expect(writer).toEqual({ value: answer });
		expect(owner).toEqual({ value: ownerAnswer });
		expect(readerState.lastIndex).toBe(0);
		expect(writerState.lastIndex).toBe(7);
		expect(ownerState.lastIndex).toBe(7);
	});

	it("answers `String(re)` from the language's own `source`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ReSource");
		expect(reader).toEqual({ value: ["/x/g", "/x/g"] });
		expect(writer).toEqual({ value: ["/x/g", "/x/g"] });
		expect(owner).toEqual({ value: ["/x/g", "/x/g"] });
		// The writer holds the expression itself, as it may write it, so its hook saw it and wrote its `lastIndex`.
		expect(readerState.lastIndex).toBe(0);
		expect(writerState.lastIndex).toBe(7);
		expect(ownerState.lastIndex).toBe(7);
	});

	it("builds a fresh matcher with the language's own species, not a replaced constructor", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ReSpecies");
		expect(reader).toEqual({ value: [2, 1] });
		expect(writer).toEqual({ value: [2, 1] });
		// The owner's reads run after the writer's hook has written the expression's `lastIndex`.
		expect(owner).toEqual({ value: [2, 0] });
		// The fresh matcher a split and a matchAll build is handed the string, never the expression, so the reader's
		// hook was never handed the owner's expression. The writer and the owner hold the expression itself, so their
		// constructor saw it, and wrote its `lastIndex` as they may.
		expect(readerState.lastIndex).toBe(0);
		expect(writerState.lastIndex).toBe(7);
		expect(ownerState.lastIndex).toBe(7);
	});

	it("answers `String(err)` from the language's own `name`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ErrName");
		expect(reader).toEqual({ value: ["Error: m", "Error: m", "Error: m"] });
		expect(writer).toEqual({ value: ["Error: m", "Error: m", "Error: m"] });
		expect(owner).toEqual({ value: ["Error: m", "Error: m", "Error: m"] });
		expect(readerState.errMsg).toBe("m");
		expect(writerState.errMsg).toBe("m");
		expect(ownerState.errMsg).toBe("pwn");
	});

	it("answers `String(err)` from the language's own `toString`", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("b2ErrToString");
		expect(reader).toEqual({ value: ["Error: m", "Error: m"] });
		expect(writer).toEqual({ value: ["Error: m", "Error: m"] });
		expect(owner).toEqual({ value: ["e", "e"] });
		expect(readerState.errMsg).toBe("m");
		expect(writerState.errMsg).toBe("m");
		expect(ownerState.errMsg).toBe("pwn");
	});

	it("runs a method added to a shared prototype on the `this` it is called with", async () => {
		await load();
		const { reader, writer, owner } = await perRole("addedMethodOtherThis");
		expect(reader).toEqual({ value: ["view", "plain"] });
		expect(writer).toEqual({ value: ["view", "plain"] });
		// The owner holds the map itself, so both calls run on it, as on a plain twin.
		expect(owner).toEqual({ value: ["plain", "plain"] });
	});

	it("answers a member of another realm's prototype that the reader replaced from what the realm defined", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("vmGetReplace");
		expect(reader).toEqual({ value: 1 });
		// The writer and the owner hold the map of the realm itself, so their replacement runs, as on a plain twin.
		expect(writer).toEqual({ value: "replaced" });
		expect(owner).toEqual({ value: "replaced" });
		expect(readerState.vmKeys).toBe("a");
		expect(writerState.vmKeys).toBe("a,e");
		expect(ownerState.vmKeys).toBe("a,e");
	});

	it("runs a getter and a method the reader put on another realm's prototype on the view", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("vmAddedGetter");
		expect(reader).toEqual({ value: "added" });
		expect(writer).toEqual({ value: "added" });
		expect(owner).toEqual({ value: "added" });
		// The reader's hook saw the view, and what it wrote through it was refused; the writer's and the owner's hooks
		// saw the map of the realm itself.
		expect(readerState.vmKeys).toBe("a");
		expect(writerState.vmKeys).toBe("a,e");
		expect(ownerState.vmKeys).toBe("a,e");
		// The reader's own added method runs on the view and writes nothing: the map is as the getter's call left it.
		const before = await api.owner.deepState();
		const method = await perRole("vmAddedMethod");
		expect(method.reader).toEqual({ value: "ran" });
		expect(method.writer).toEqual({ value: "ran" });
		expect(method.owner).toEqual({ value: "ran" });
		expect(method.readerState).toEqual(before);
		expect(method.writerState.vmKeys).toBe("a,e");
		expect(method.ownerState.vmKeys).toBe("a,e");
	});

	it("answers `${vmMap}` from another realm's own `toString` once the realm is captured", async () => {
		await load();
		const { reader, writer, owner, readerState, writerState, ownerState } = await perRole("vmObjToString");
		expect(reader).toEqual({ value: ["[object Map]", "[object Map]"] });
		expect(writer).toEqual({ value: ["ran", "ran"] });
		expect(owner).toEqual({ value: ["ran", "ran"] });
		expect(readerState.vmKeys).toBe("a");
		expect(writerState.vmKeys).toBe("a,e");
		expect(ownerState.vmKeys).toBe("a,e");
	});

	it("refuses another realm's `Symbol.search` on a view, as the `lastIndex` write it makes is", async () => {
		await load();
		expect(await api.reader.vmSearch(RUN_REALM)).toEqual(REFUSED);
		// The refusal came before any write: the expression's `lastIndex` is as it was.
		expect(await api.reader.vmSearchLastIndex()).toEqual({ value: 0 });
		expect((await api.owner.deepState()).vmLastIndex).toBe(0);
	});
});
