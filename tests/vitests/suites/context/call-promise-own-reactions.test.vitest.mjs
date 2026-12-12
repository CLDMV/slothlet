/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/call-promise-own-reactions.test.vitest.mjs
 *	@Date: 2026-11-30T22:07:00-08:00 (1796105220)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:02:18-08:00 (1796112138)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Slothlet's own reactions to a call's promise are registered as slothlet's own (#745).
 *
 * @description
 * A reaction slothlet registers on a call's promise without saying it is its own reads, to the engine's promise hook,
 * as a handler of the caller's, and would hide a rejection nobody handled. The files that hand a call's promise on go
 * through `ownDerive` / `ownReaction` / `handOn` / `handBack` / `ownAwaitable` in `helpers/promise-context`. This test reads
 * those files and fails on a raw `then` / `catch` / `finally` of the language's own that is not in the reviewed list
 * (tools/ci/call-promise-reactions.mjs, the list the lint rule reads too), each entry of which is a promise that is not
 * a call's (a lazy node's load, a permission gate, a view's own load). The behaviour itself is checked by
 * call-promise-handled-cases and call-promise-around-next, against a plain twin.
 * @module tests/vitests/suites/context/call-promise-own-reactions
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// The list the `slothlet/call-promise-reactions` lint rule reads, so the rule and this test share one list.
import { FILES, RAW, ALLOWED } from "../../../../tools/ci/call-promise-reactions.mjs";

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../src/lib");

describe("reactions to a call's promise in the files that hand it on", () => {
	it.each(FILES)("%s registers none of the language's own outside the list", (file) => {
		const lines = readFileSync(path.join(LIB, file), "utf8").split("\n");
		const unlisted = [];
		lines.forEach((text, index) => {
			const code = text.trim();
			if (code.startsWith("*") || code.startsWith("//") || !RAW.test(code)) return;
			if ((ALLOWED[file] ?? []).some((entry) => entry.line.test(code))) return;
			unlisted.push(`${file}:${index + 1}: ${code}`);
		});
		expect(unlisted).toEqual([]);
	});
});
