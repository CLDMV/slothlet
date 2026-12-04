/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/brand-internals-guarded.test.vitest.mjs
 *	@Date: 2026-12-01T00:08:31-08:00 (1796112511)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:20:45-08:00 (1796113245)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The record kit's and the registry adapter's exports answer slothlet's own files and the host only:
 * module code handed one of them is refused when it uses it, as with every other internal export, and `internals()`
 * hands the raw bindings only to the files listed for them.
 *
 * @description
 * Without this, module code holding `enrollFront` could add fronts of its own to this copy's front → record map, which
 * slothlet's delegates accept as forward targets, and `recordOf`/`forwardCall` would call records directly.
 * @module tests/vitests/suites/builtins/brand-internals-guarded
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import * as brandRecord from "#handlers/unified-wrapper/brand-record";
import * as builtinsJoin from "#helpers/builtins-join";

const ROOT = path.join(process.cwd(), "tmp", `brand-internals-guarded-${process.pid}`);
const KEY = Symbol.for("brand-internals-guarded.exports");
const REFUSED = "MODULE_INTERNAL_NOT_IMPORTABLE";

/** Each guarded export, with a use of it that would work for slothlet's own code. */
const USES = {
	enrollFront: () => brandRecord.enrollFront({}, {}, { forward: () => null }),
	delegateFront: () => brandRecord.delegateFront({}, {}, () => null),
	recordOf: () => brandRecord.recordOf({}),
	forwardCall: () => brandRecord.forwardCall({}, {}, "Map.prototype.get", []),
	forwardConstruct: () => brandRecord.forwardConstruct({}, {}, "Uint8Array", [], Uint8Array),
	recordKit: () => brandRecord.recordKit(null, {}),
	objectRoute: () => brandRecord.objectRoute({ raw: () => undefined }),
	heldResult: () => brandRecord.heldResult(1, {}, undefined, (value) => value),
	heldArguments: () => brandRecord.heldArguments([], {}, undefined, (value) => value),
	engineOf: () => builtinsJoin.engineOf(Map.prototype.get),
	front: () => builtinsJoin.front({}, {}, {}),
	ACCESS: () => builtinsJoin.ACCESS["Map.prototype.get"]
};

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/base/base.mjs", ["export function ping() {", '\treturn "pong";', "}"]);
	write("user/user.mjs", [
		"// Each export used directly by this module's own code, with arguments that would work for slothlet's own.",
		"const USES = {",
		"\tenrollFront: (x) => x.enrollFront({}, {}, { forward: () => null }),",
		"\tdelegateFront: (x) => x.delegateFront({}, {}, () => null),",
		"\trecordOf: (x) => x.recordOf({}),",
		'\tforwardCall: (x) => x.forwardCall({}, {}, "Map.prototype.get", []),',
		'\tforwardConstruct: (x) => x.forwardConstruct({}, {}, "Uint8Array", [], Uint8Array),',
		"\trecordKit: (x) => x.recordKit(null, {}),",
		"\tobjectRoute: (x) => x.objectRoute({ raw: () => undefined }),",
		"\theldResult: (x) => x.heldResult(1, {}, undefined, (value) => value),",
		"\theldArguments: (x) => x.heldArguments([], {}, undefined, (value) => value),",
		"\tengineOf: (x) => x.engineOf(Map.prototype.get),",
		"\tfront: (x) => x.front({}, {}, {}),",
		'\tACCESS: (x) => x.ACCESS["Map.prototype.get"]',
		"};",
		"export function useEach() {",
		`\tconst exported = globalThis[Symbol.for("brand-internals-guarded.exports")];`,
		"\tconst out = {};",
		"\tfor (const [name, use] of Object.entries(USES)) {",
		"\t\ttry {",
		"\t\t\tuse(exported);",
		'\t\t\tout[name] = "used";',
		"\t\t} catch (error) {",
		"\t\t\tout[name] = error.code ?? error.name;",
		"\t\t}",
		"\t}",
		"\treturn out;",
		"}"
	]);
	globalThis[KEY] = { ...brandRecord, ...builtinsJoin };
});

afterAll(() => {
	delete globalThis[KEY];
	rmSync(ROOT, { recursive: true, force: true });
});

describe("builtins > record kit internals", () => {
	it("the host uses every export", () => {
		for (const [name, use] of Object.entries(USES)) expect(() => use(), name).not.toThrow();
	});

	it("module code is refused every export, whoever handed it over", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), silent: true });
		try {
			await api.slothlet.api.add("user", path.join(ROOT, "user"), { id: "user" });
			const out = await api.user.useEach();
			for (const name of Object.keys(USES)) expect(out[name], name).toBe(REFUSED);
		} finally {
			await api.shutdown();
		}
	});

	it("internals() answers only the files listed for it", () => {
		expect(() => brandRecord.internals("lib/handlers/unified-wrapper/not-listed")).toThrow();
		expect(() => builtinsJoin.internals("lib/handlers/unified-wrapper/not-listed")).toThrow();
	});
});
