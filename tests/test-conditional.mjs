/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/test-conditional.mjs
 *	@Date: 2025-09-09T08:06:19-07:00 (1757430379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:30:55-08:00 (1795869055)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Conditional test runner that skips Vitest on Node.js < 18
 * @module scripts/test-conditional
 */

import { execSync } from "child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Get the current Node.js major version
 * @returns {number} Major version number
 */
function getNodeMajorVersion() {
	return parseInt(process.version.slice(1).split(".")[0], 10);
}

/**
 * Build an environment object safe for running test:node.
 * When src/ has been deleted (post-build), strips the slothlet-dev
 * condition from NODE_OPTIONS so that imports resolve to dist/ instead.
 *
 * Uses the same token-aware stripping as run-all-tests.mjs to handle all
 * NODE_OPTIONS formats used in CI, including combined conditions such as
 * `--conditions=slothlet-dev,other` and the space-separated form
 * `--conditions slothlet-dev`.  A simple exact-token match would silently
 * fail for those cases and leave slothlet-dev active, causing every
 * `@cldmv/slothlet/*` sub-path import to resolve to the (deleted) src/
 * tree instead of dist/.
 *
 * @returns {NodeJS.ProcessEnv} Environment object to pass to execSync.
 */
function buildTestNodeEnv() {
	const srcExists = existsSync(path.resolve(__dirname, "../src/slothlet.mjs"));
	if (srcExists) {
		// Pre-build: inherit everything as-is
		return process.env;
	}

	// Post-build: src/ was removed by ci-cleanup-src — strip slothlet-dev
	// from NODE_OPTIONS so package exports resolve to dist/ correctly.
	console.log("ℹ️  src/ not found — running test:node against dist/ (stripping slothlet-dev condition)");

	const tokens = (process.env.NODE_OPTIONS ?? "").split(/\s+/u).filter(Boolean);
	const cleaned = [];
	let i = 0;
	while (i < tokens.length) {
		const token = tokens[i];
		if (token === "--conditions" && i + 1 < tokens.length) {
			// Space-separated form: --conditions slothlet-dev
			const conditions = tokens[i + 1].split(/[|,]/u).filter((c) => c !== "slothlet-dev");
			if (conditions.length > 0) cleaned.push(`--conditions=${conditions.join(",")}`);
			i += 2;
		} else if (token.startsWith("--conditions=")) {
			// Equals form: --conditions=slothlet-dev or --conditions=slothlet-dev,other
			const conditions = token
				.slice("--conditions=".length)
				.split(/[|,]/u)
				.filter((c) => c !== "slothlet-dev");
			if (conditions.length > 0) cleaned.push(`--conditions=${conditions.join(",")}`);
			i += 1;
		} else {
			cleaned.push(token);
			i += 1;
		}
	}

	// Do NOT use `|| undefined` — in some Node.js versions (notably Node 16) an
	// undefined env value is stringified to the literal string "undefined", which
	// is an invalid NODE_OPTIONS flag.  Delete the key entirely when nothing remains.
	const env = { ...process.env };
	const cleanedStr = cleaned.join(" ");
	if (cleanedStr) {
		env.NODE_OPTIONS = cleanedStr;
	} else {
		delete env.NODE_OPTIONS;
	}
	return env;
}

/**
 * Read the shard flags CI appends (`--shard=k/n --blobs-dir=<dir>`, the `=` forms only) so they can be
 * forwarded to the Vitest runner. Anything else is ignored.
 * @param {string[]} argv - Arguments after the script path.
 * @returns {{ forwarded: string[], index: number | null }} The flags to forward and the shard number (null when not sharded).
 * @throws {TypeError} When a shard flag has a value that is not `k/n` or a plain relative folder, or is given without `=`.
 * @example
 * parseShardArgs(["--shard=2/4", "--blobs-dir=shard-blobs"]); // { forwarded: [...], index: 2 }
 */
export function parseShardArgs(argv) {
	const forwarded = [];
	let index = null;
	for (const arg of argv) {
		if (arg === "--shard" || arg === "--blobs-dir") throw new TypeError(`Use the = form: ${arg}=<value>`);
		if (arg.startsWith("--shard=")) {
			const match = /^--shard=(\d+)\/(\d+)$/u.exec(arg);
			if (!match) throw new TypeError(`Bad shard flag "${arg}", expected --shard=k/n`);
			index = Number(match[1]);
			forwarded.push(arg);
		} else if (arg.startsWith("--blobs-dir=")) {
			if (!/^--blobs-dir=[\w./-]+$/u.test(arg)) throw new TypeError(`Bad blobs folder "${arg}"`);
			forwarded.push(arg);
		}
	}
	return { forwarded, index };
}

/**
 * Decide what a run does from its arguments: the Vitest command, and whether the unsplit work (the native
 * tests and the API structure debug) runs with it.
 * @param {string[]} argv - Arguments after the script path.
 * @returns {{ vitestCommand: string, runsUnsplit: boolean }} The command to run and whether this run also does the unsplit work.
 * @example
 * planRun(["--shard=3/4", "--blobs-dir=shard-blobs"]); // { vitestCommand: "npm run vitest -- --shard=3/4 --blobs-dir=shard-blobs", runsUnsplit: false }
 */
export function planRun(argv) {
	const { forwarded, index } = parseShardArgs(argv);
	return {
		vitestCommand: forwarded.length > 0 ? `npm run vitest -- ${forwarded.join(" ")}` : "npm run vitest",
		runsUnsplit: index === null || index === 1
	};
}

/**
 * Run tests conditionally based on Node.js version
 *
 * With `--shard=k/n` (CI's test sharding) only that shard's share of the Vitest files runs. The native
 * tests and the API structure debug are not split, so they run once, with shard 1.
 * @async
 * @param {string[]} [argv=process.argv.slice(2)] - Arguments after the script path.
 * @returns {Promise<void>}
 */
async function runConditionalTests(argv = process.argv.slice(2)) {
	const nodeMajorVersion = getNodeMajorVersion();
	const { vitestCommand, runsUnsplit } = planRun(argv);

	console.log(`Running tests on Node.js ${process.version} (major: ${nodeMajorVersion})`);

	try {
		if (nodeMajorVersion >= 18) {
			console.log("✅ Node.js >= 18: Running full test suite including Vitest");
			execSync(vitestCommand, { stdio: "inherit" });
		} else {
			console.log("⚠️  Node.js < 18: Skipping Vitest tests due to compatibility issues");
			console.log("   (Vitest requires Node.js >= 18 for proper operation)");
		}

		if (!runsUnsplit) {
			console.log(`ℹ️  Sharded run: the native tests and the API structure debug run with shard 1`);
			console.log("✅ Shard completed successfully");
			return;
		}

		// Always run the Node.js native tests
		console.log("🚀 Running Node.js native tests");
		execSync("npm run test:node", { stdio: "inherit", env: buildTestNodeEnv() });

		// API structure debug: the eager/lazy composition parity checks (base, collision base, mounted
		// collision base, underscore surface). It inspects src/ internals, so it runs only from a source
		// checkout. It used to run only in the local precommit, which let a parity regression ship
		// unnoticed for several releases (#462).
		if (existsSync(path.resolve(__dirname, "../src/slothlet.mjs"))) {
			console.log("🔍 Running API structure debug (eager/lazy parity)");
			execSync("npm run debug", { stdio: "inherit" });
		}

		console.log("✅ All compatible tests completed successfully");
	} catch (error) {
		console.error("❌ Tests failed:", error.message);
		process.exit(1);
	}
}

// Run if this script is executed directly
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	runConditionalTests();
}

export { runConditionalTests, getNodeMajorVersion };
