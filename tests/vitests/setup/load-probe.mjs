/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/load-probe.mjs
 *	@Date: 2026-12-12T02:39:42-08:00 (1797071982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:43:33-08:00 (1797072213)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A load probe that answers in a child process, under a hard timeout (#1375).
 * @description
 * A composition that never finishes must fail its own row, not the run: the ask runs in a child process —
 * `spawn`'s timeout kills it even when the child is stuck in a synchronous walk — and answers with one JSON
 * line. In the child, the probe loads the fixture (base folder or `api.add`), follows the member chain the
 * spec names through the cycle, answers identity/read/write, prints `PROBE_RESULT <json>` and exits 0. A
 * hang prints nothing and is killed.
 *
 * @module tests/vitests/setup/load-probe
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

if (process.argv[2] === "--child") {
	/** @param {{ base?: string, mode: string, runtime?: string, addName?: string, addPath?: string, member: string, chain: Array<string>, leaf: string, leafValue: string, writeKey: string, writeValue: number }} spec What to load and ask. */
	const spec = JSON.parse(process.argv[3]);
	const { default: slothlet } = await import("@cldmv/slothlet");
	const config = { mode: spec.mode, silent: true };
	if (spec.base) config.base = spec.base;
	if (spec.runtime) config.runtime = spec.runtime;
	const api = await slothlet(config);
	if (spec.addPath) await api.slothlet.api.add(spec.addName, spec.addPath);
	const follow = (chain) => {
		let value = api[spec.member];
		for (const key of chain) value = value[key];
		return value;
	};
	const answers = {
		identity: follow(spec.chain) === api[spec.member],
		read: follow(spec.chain)[spec.leaf] === spec.leafValue
	};
	follow(spec.chain)[spec.writeKey] = spec.writeValue;
	answers.write = api[spec.member][spec.writeKey] === spec.writeValue;
	console.log(`PROBE_RESULT ${JSON.stringify(answers)}`);
	if (typeof api.shutdown === "function") await api.shutdown();
	process.exit(0);
}

/**
 * Run the load probe for one spec, in a child process that cannot outlive `timeoutMs`.
 * @param {{ base?: string, mode: string, runtime?: string, addName?: string, addPath?: string, member: string, chain: Array<string>, leaf: string, leafValue: string, writeKey: string, writeValue: number }} spec What to load and ask.
 * @param {number} [timeoutMs] The kill deadline, default 5s.
 * @returns {Promise<{timedOut: boolean, code: number|null, answer: object|null, stderr: string}>} What the child answered.
 */
export function runLoadProbe(spec, timeoutMs = 5000) {
	const script = fileURLToPath(import.meta.url);
	return new Promise((resolvePromise) => {
		const child = spawn(process.execPath, ["--conditions", "slothlet-dev", script, "--child", JSON.stringify(spec)], {
			timeout: timeoutMs,
			killSignal: "SIGKILL",
			stdio: ["ignore", "pipe", "pipe"]
		});
		let out = "";
		let err = "";
		child.stdout.on("data", (chunk) => {
			out += chunk;
		});
		child.stderr.on("data", (chunk) => {
			err += chunk;
		});
		child.on("exit", (code, signal) => {
			const line = out.split("\n").find((candidate) => candidate.startsWith("PROBE_RESULT "));
			resolvePromise({
				timedOut: signal === "SIGKILL",
				code,
				answer: line ? JSON.parse(line.slice("PROBE_RESULT ".length)) : null,
				stderr: err.slice(-400)
			});
		});
	});
}
