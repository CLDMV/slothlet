/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/call-promise-own-reactions.test.vitest.mjs
 *	@Date: 2026-11-30T22:07:00-08:00 (1796105220)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:35:27-08:00 (1796106927)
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
 * those files and fails on a raw `then` / `catch` / `finally` of the language's own that is not in the list below, each
 * entry of which is a promise that is not a call's (a lazy node's load, a permission gate, a view's own load). The
 * behaviour itself is checked by call-promise-handled-cases, against a plain twin.
 * @module tests/vitests/suites/context/call-promise-own-reactions
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../src/lib");

/** The files that hand a call's promise on. */
const FILES = [
	"handlers/context-async.mjs",
	"handlers/context-live.mjs",
	"handlers/hook-manager.mjs",
	"handlers/unified-wrapper/traps.mjs",
	"handlers/unified-wrapper/waiting.mjs",
	"handlers/unified-wrapper/run.mjs",
	"handlers/unified-wrapper/membrane.mjs",
	"handlers/unified-wrapper/views.mjs",
	"handlers/unified-wrapper/rules.mjs",
	"helpers/run-snapshot.mjs"
];

/** A raw reaction of the language's own: through the captured prototype methods or a slot reader. */
const RAW =
	/PromiseMethods\.(then|catch|finally)\(|Reflect\.apply\(SLOT_READERS\.then|FunctionMethods\.call\(\s*PrototypeFunctions\.Promise\.then/;

/**
 * Raw reactions on promises that are not a call's, by file, each matched on its line, with why it is not a call's.
 * @type {Record<string, Array<{line: RegExp, why: string}>>}
 */
const ALLOWED = {
	"handlers/unified-wrapper/traps.mjs": [
		{ line: /PromiseMethods\.catch\((wrapper|cachedWrapper)\.___materialize\(\), \(\) => \{\}\)/, why: "a lazy node's own load" },
		{ line: /PromiseMethods\.catch\($/, why: "a lazy node's own load, chained below" },
		{ line: /PromiseMethods\.then\(wrapper\.___materialize\(\), \(\) => \{/, why: "a lazy node's own load" },
		{
			line: /PromiseMethods\.then\(Promises\.resolve\(wrapper\.____slothletInternal\.materializationPromise\)/,
			why: "a lazy node's own load"
		}
	],
	"handlers/unified-wrapper/waiting.mjs": [
		{ line: /PromiseMethods\.catch\((wrapper|nodeWrapper)\.___materialize\(\), /, why: "a lazy node's own load" },
		{ line: /return PromiseMethods\.then\($/, why: "awaiting a waiting proxy: the node's load, chained below" },
		{ line: /PromiseMethods\.then\(waitingProxy_thenResolve\(\), /, why: "awaiting a waiting proxy: the node's load" }
	],
	"handlers/unified-wrapper/run.mjs": [
		{ line: /const read = PromiseMethods\.then\(loaded, /, why: "a run's view of a stand-in: the node's load" },
		{ line: /return PromiseMethods\.then\(read, onFulfilled, onRejected\)/, why: "a run's view of a stand-in: the node's load" }
	],
	"handlers/unified-wrapper/rules.mjs": [{ line: /PromiseMethods\.then\(gate, /, why: "a permission gate, not the call's result" }],
	"handlers/hook-manager.mjs": [
		{ line: /PromiseMethods\.then\(adopted, undefined, \(\) => \{\}\)/, why: "a hand-written thenable's adoption" }
	]
};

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
