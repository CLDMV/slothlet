/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/ci/check-types-fresh.mjs
 *	@Date: 2026-12-26T00:00:00-08:00 (1798272000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T02:44:48-08:00 (1798800288)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

/**
 * @fileoverview Fail when the committed `types/` tree is not a clean regeneration.
 *
 * @description
 * `types:check` regenerates `types/` in place (`types:build` + `build:typestubs`) before it
 * validates anything, so a stale committed tree used to pass every gate: the validation ran
 * against the freshly overwritten output, never against what is actually committed. This
 * check closes that wiring gap. Run it right after the regeneration and before the
 * declaration validation: it compares the regenerated tree against the committed one and
 * fails the build when they differ.
 *
 * A clean regeneration equals the committed tree, so any difference is drift:
 *
 * - a modified committed file means stale content (source moved on without its declarations);
 * - an untracked file (`??`) means the build produces a declaration that was never committed
 *   — including the per-file association failure where a source module has no committed
 *   `.d.mts` at all, since regeneration emits one for every source module;
 * - a deleted file means the declaration is gone from the source but still committed.
 *
 * Convention: a PR that touches types-adjacent source regenerates its own types, and the
 * committed `types/` tree must equal a clean regeneration at all times.
 *
 * @module @cldmv/slothlet/tools/ci/check-types-fresh
 * @package
 */

/**
 * Reads `git status --porcelain` for the `types/` tree.
 * @package
 * @returns {string} Porcelain status lines, empty when the tree is fresh.
 * @throws {Error} When git is unavailable or the working tree is not a repository — the
 *   comparison cannot run there, so this fails loudly instead of silently passing.
 */
function typesStatus() {
	return execFileSync("git", ["status", "--porcelain", "--", "types"], {
		cwd: repoRoot,
		encoding: "utf8"
	});
}

function main() {
	const status = typesStatus();
	if (status.trim() === "") {
		console.log("✓ types:fresh — committed types/ equals a clean regeneration");
		return;
	}
	console.error("✗ types:fresh — committed types/ does not match a clean regeneration:\n");
	console.error(status.replace(/^/gm, "    "));
	console.error(
		"\n  Convention: a PR that touches types-adjacent source regenerates its own types, and\n" +
			"  the committed types/ tree must equal a clean regeneration at all times.\n" +
			"  Fix: run `npm run build:dev` (or `npm run types:build && npm run build:typestubs`),\n" +
			"  then commit the regenerated types/ with this change."
	);
	process.exitCode = 1;
}

try {
	main();
} catch (err) {
	console.error(`✗ types:fresh — cannot compare the regenerated tree against the committed one: ${err.message}`);
	console.error("  Run this from a git checkout of the repository (CI checkouts always are).");
	process.exitCode = 1;
}
