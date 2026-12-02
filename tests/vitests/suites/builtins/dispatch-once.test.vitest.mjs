/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/dispatch-once.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:58:29-08:00 (1796119109)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A brand call on another module's node runs each underlying operation once, and the caller sees the
 * first error.
 *
 * @description
 * Fixture `api_test_builtin_brand_enroll`: the owner exports a global `RegExp` subclass that counts `exec`, a `Date`
 * subclass that counts `toISOString` and a `String` subclass that counts `toString` (`lib/values.mjs`). Each row runs
 * on the owner's values through `api` (the host) and through `self` from the reader, and on a plain-JS twin built by
 * the same function: `RegExp.prototype.exec.call(re, "aaa")` (then `lastIndex`), `Date.prototype.toJSON.call(date)`
 * (generic, so not wrapped), `String.prototype.slice.call(str, 1)`, a `replace` whose replacer throws, and
 * `RegExp.prototype[Symbol.replace].call(re, "aaa", "b")`. The answer, the error, the replacer's call count and the
 * owner's counters and `lastIndex` afterwards must equal the twin's.
 *
 * For the reader with permissions on, `RegExp.prototype[Symbol.replace].call(re, …)` writes `lastIndex` on the node,
 * and `RegExp.prototype.exec.call(re, …)` moves `lastIndex` on the global expression: both get the same error the
 * reader's own `lastIndex` write gets (the first error; the owner is unchanged). The replace `String.prototype.replace`
 * hands to the node's own `Symbol.replace` gets what the node's own member call gets (`re[Symbol.replace](…)`): the
 * same rule and error (design B4.3). `RegExp.prototype.exec.call(re, …)` still runs the language's `exec`, never the
 * subclass's own `exec` (which `re.exec(…)` would run).
 *
 * Contract assumptions: none beyond the design; the rows touch no registry member directly.
 * @module tests/vitests/suites/builtins/dispatch-once
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");

/** The fixture's shared values file, imported as the plain-JS twin. */
let lib;

/**
 * The twin's answer for one row: a fresh set of values, the row, then the values' state.
 * @param {string} name - The row.
 * @returns {{outcome: object, state: object}} The twin's answer.
 */
function twin(name) {
	const values = lib.makeValues();
	const outcome = lib.runRow(name, values);
	return { outcome, state: values.state() };
}

/**
 * The twin's untouched state.
 * @returns {object} The state of a fresh set of values.
 */
function freshState() {
	return lib.makeValues().state();
}

beforeAll(async () => {
	lib = await import(`${pathToFileURL(path.join(FIXTURE, "lib", "values.mjs")).href}?plain-twin`);
});

const ROW_NAMES = ["exec", "toJSON", "slice", "replaceThrows", "symbolReplace"];
/**
 * Rows whose expected answer for a reader is the node's own member call: the replace `String.prototype.replace` hands to
 * the node's `Symbol.replace`. `exec` is not one: `.call` runs the language's `exec`, where `re.exec(…)` runs the
 * subclass's.
 */
const OWN_MEMBER = new Set(["replaceThrows"]);
/**
 * The rows a reader without a write rule is refused: the native `Symbol.replace` writes `lastIndex` on the node,
 * and the language's `exec` moves `lastIndex` on a global expression as using it does — both held to the reader's
 * write rules, as the reader's own `lastIndex` write is (the first error; the owner is unchanged).
 */
const REFUSED_TO_READER = new Set(["symbolReplace", "exec"]);

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const PERMISSIONS = [
	{ name: "permissions off", permissions: null },
	{ name: "on, precise", permissions: { policy: "allow", caller: { attribution: "precise" } } },
	{ name: "on, fast", permissions: { policy: "allow", caller: { attribution: "fast" } } }
];

const matrix = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => PERMISSIONS.map((entry) => ({ mode, runtime, ...entry }))));

describe.each(matrix)("brand calls run each operation once > $mode / $runtime / $name", ({ mode, runtime, permissions }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"), { id: "owner" });
		await api.slothlet.api.add("reader", path.join(FIXTURE, "reader"), { id: "reader" });
	});

	afterAll(async () => {
		await api?.shutdown?.();
		api = null;
	});

	beforeEach(async () => {
		await api.owner.reset();
	});

	it("checks the twin's premise: each row's operation ran once", () => {
		expect(lib.ROWS).toEqual(ROW_NAMES);
		expect(twin("exec").state.exec).toBe(0);
		expect(twin("exec").state.lastIndex).toBe(1);
		expect(twin("toJSON").state.toISOString).toBe(1);
		expect(twin("slice").state.toString).toBe(1);
		expect(twin("replaceThrows").outcome.replacer).toBe(1);
	});

	it.each(ROW_NAMES)("host: %s runs once, as the plain twin", async (name) => {
		const outcome = lib.runRow(name, api.owner);
		const state = await api.owner.state();
		expect({ outcome, state }).toEqual(twin(name));
	});

	it.each(ROW_NAMES)("reader through self: %s runs once and reports the first error", async (name) => {
		const reach = await api.reader.writeLastIndex();
		await api.owner.reset();
		let expected;
		if (permissions === null) {
			expected = twin(name);
		} else if (OWN_MEMBER.has(name)) {
			// Same rule and error as the node's own member call.
			const own = await api.reader.ownRow(name);
			const ownState = await api.owner.state();
			await api.owner.reset();
			expected = { outcome: own, state: ownState };
		} else if (REFUSED_TO_READER.has(name) && !reach.written) {
			expected = { outcome: { error: reach.error, replacer: 0 }, state: freshState() };
		} else {
			expected = twin(name);
		}
		const outcome = await api.reader.row(name);
		const state = await api.owner.state();
		expect({ outcome, state }).toEqual(expected);
	});

	it("refuses the reader's lastIndex write with a coded error when permissions are on", async () => {
		const reach = await api.reader.writeLastIndex();
		if (permissions === null) expect(reach).toEqual({ written: true });
		else expect(reach.error?.code).toBeTypeOf("string");
	});
});
