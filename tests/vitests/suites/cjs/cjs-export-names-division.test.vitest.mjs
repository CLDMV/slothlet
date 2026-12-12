/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/cjs/cjs-export-names-division.test.vitest.mjs
 *	@Date: 2026-12-07T00:00:00-08:00 (1796630400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T00:00:00-08:00 (1796630400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @file CommonJS export-name scan: `/` after a postfix operator or a control statement's parenthesis
 * @description
 * A CommonJS file's export names come from a static scan of its source. The scan has to tell division from a
 * regular expression literal, or it swallows the code between two slashes and misses the exports there. Each case
 * is checked against the names Node's own `require()` gives for the same file.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { scanCommonJSExports } from "#helpers/cjs-export-names";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const SOURCES = {
	"postfix-increment": "let x = 4; const h = x++ / 2; exports.hidden = 1; const q = 6 / 3; exports.visible = h + q;",
	"postfix-decrement": "let x = 4; const h = x-- / 2; exports.hidden = 1; const q = 6 / 3; exports.visible = h + q;",
	"postfix-spaced": "let x = 4; const h = x ++ / 2; exports.hidden = 1; const q = 6 / 3; exports.visible = h + q;",
	"if-regex": ["const s = 'a'; const ok = true;", "if (ok) /[/*]/.test(s);", "exports.one = 1;", "exports.two = 2;"].join("\n"),
	"while-regex": ["const s = 'a'; const ok = true;", "while (!ok) /[/*]/.test(s);", "exports.one = 1;", "exports.two = 2;"].join("\n"),
	"for-regex": [
		"const s = 'a'; const ok = true;",
		"for (let i = 0; i < 1; i++) /[/*]/.test(s);",
		"exports.one = 1;",
		"exports.two = 2;"
	].join("\n"),
	"with-regex": ["const s = 'a'; const ok = true;", "with (Math) /[/*]/.test(s);", "exports.one = 1;", "exports.two = 2;"].join("\n"),
	"division-after-call-parens": "const f = (a) => a; const d = f(4) / 2; exports.one = d; const e = f(6) / 3; exports.two = e;",
	"division-after-grouped-if-value": "const a = 8; const b = (a) / 2; exports.one = b; const c = (a) / 4; exports.two = c;"
};

describe("CommonJS export-name scan: division versus regular expression", () => {
	let root;

	beforeAll(async () => {
		root = await makeTestTmpDir("cjs-export-names-division");
		fs.writeFileSync(path.join(root, "package.json"), "{}");
		for (const [name, source] of Object.entries(SOURCES)) fs.writeFileSync(path.join(root, `${name}.cjs`), source);
	});

	afterAll(async () => {
		await fsp.rm(root, { recursive: true, force: true });
	});

	for (const name of Object.keys(SOURCES)) {
		it(`finds the same export names as Node's require(): ${name}`, () => {
			const file = path.join(root, `${name}.cjs`);
			const expected = Object.keys(createRequire(file)(file)).sort();
			expect(expected.length).toBeGreaterThan(0);
			expect([...scanCommonJSExports(SOURCES[name]).names].sort()).toEqual(expected);
		});
	}
});
