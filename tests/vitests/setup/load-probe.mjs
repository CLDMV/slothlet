/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/load-probe.mjs
 *	@Date: 2026-12-12T02:39:42-08:00 (1797071982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:10:10-08:00 (1797127810)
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
	/** @param {{ base?: string, mode: string, runtime?: string, permissions?: object, adds?: Array<{name: string, path: string}>, reloads?: {path: string, rounds: number}, release?: {file: string, rounds: number, member?: string}, member?: string, chain?: Array<string>, target?: Array<string>, leaf?: string, leafValue?: string, writeKey?: string, writeValue?: number, invoke?: {member: string, method: string, withMember: string}, run?: {member: Array<string>, chain: Array<string>, target?: Array<string>, leaf: string, leafValue: string, writeKey: string, writeValue: number} }} spec What to load and ask. */
	const spec = JSON.parse(process.argv[3]);
	const { default: slothlet } = await import("@cldmv/slothlet");
	// A release ask runs where the collection can be forced: the child is started with `--expose-gc` (the parent
	// asks for it), so `globalThis.gc` is here and the answer is the count of nodes nothing let go of.
	if (spec.release) {
		const { resolveWrapper } = await import("#handlers/unified-wrapper");
		const api = await slothlet({ mode: "eager", runtime: "live", silent: true });
		const references = [];
		for (let round = 0; round < spec.release.rounds; round++) {
			await api.slothlet.api.add(spec.release.member ?? "made", spec.release.file);
			references.push(new WeakRef(resolveWrapper(api[spec.release.member ?? "made"])));
			await api.slothlet.api.remove(spec.release.member ?? "made");
		}
		await api.shutdown();
		// The finalizer and weak-cell jobs the removals and the shutdown scheduled get a macrotask, then the
		// collection is forced twice: nothing of the removed mounts may be left (#1375).
		await new Promise((resolve) => setImmediate(resolve));
		globalThis.gc();
		globalThis.gc();
		let kept = 0;
		for (const reference of references) if (reference.deref() !== undefined) kept++;
		process.stdout.write(`PROBE_RESULT ${JSON.stringify({ kept, rounds: references.length })}\n`);
		// The answer is on a pipe: a macrotask lets it flush before the child ends.
		await new Promise((resolve) => setImmediate(resolve));
		process.exit(0);
	}
	const config = { mode: spec.mode, silent: true };
	if (spec.base) config.base = spec.base;
	if (spec.runtime) config.runtime = spec.runtime;
	if (spec.permissions) config.permissions = spec.permissions;
	const api = await slothlet(config);
	for (const { name, path } of spec.adds ?? []) await api.slothlet.api.add(name, path);
	// A reload ask runs its rounds before anything is answered, so the row asks through the reloaded tree.
	if (spec.reloads) for (let round = 0; round < spec.reloads.rounds; round++) await api.slothlet.api.reload(spec.reloads.path);
	const followFrom = (start, chain) => {
		let value = start;
		for (const key of chain) value = value[key];
		return value;
	};
	const answers = {};
	if (spec.member) {
		const targetValue = followFrom(api, spec.target ?? [spec.member]);
		answers.identity = followFrom(api[spec.member], spec.chain) === targetValue;
		answers.read = followFrom(api[spec.member], spec.chain)[spec.leaf] === spec.leafValue;
		followFrom(api[spec.member], spec.chain)[spec.writeKey] = spec.writeValue;
		answers.write = targetValue[spec.writeKey] === spec.writeValue;
	}
	if (spec.invoke) {
		const reader = api[spec.invoke.member];
		answers.invoked = await (typeof reader === "function"
			? reader(api[spec.invoke.withMember])
			: reader[spec.invoke.method](api[spec.invoke.withMember]));
	}
	if (spec.run) {
		answers.run = await api.slothlet.context.run({}, async () => {
			const member = followFrom(api, spec.run.member);
			const target = followFrom(api, spec.run.target ?? spec.run.member);
			const through = followFrom(member, spec.run.chain);
			// The read is answered before the write lands, so a write to the read leaf is still the write's answer.
			const read = through[spec.run.leaf] === spec.run.leafValue;
			through[spec.run.writeKey] = spec.run.writeValue;
			return {
				identity: through === member,
				read,
				write: target[spec.run.writeKey] === spec.run.writeValue
			};
		});
	}
	process.stdout.write(`PROBE_RESULT ${JSON.stringify(answers)}\n`);
	if (typeof api.shutdown === "function") await api.shutdown();
	process.exit(0);
}

/**
 * Run the load probe for one spec, in a child process that cannot outlive `timeoutMs`.
 * @param {{ base?: string, mode: string, runtime?: string, permissions?: object, adds?: Array<{name: string, path: string}>, reloads?: {path: string, rounds: number}, release?: {file: string, rounds: number, member?: string}, member?: string, chain?: Array<string>, target?: Array<string>, leaf?: string, leafValue?: string, writeKey?: string, writeValue?: number, invoke?: {member: string, method: string, withMember: string}, run?: {member: Array<string>, chain: Array<string>, target?: Array<string>, leaf: string, leafValue: string, writeKey: string, writeValue: number} }} spec What to load and ask.
 * @param {number} [timeoutMs] The kill deadline, default 5s.
 * @returns {Promise<{timedOut: boolean, code: number|null, answer: object|null, stderr: string}>} What the child answered.
 */
export function runLoadProbe(spec, timeoutMs = 5000) {
	const script = fileURLToPath(import.meta.url);
	return new Promise((resolvePromise) => {
		// `--expose-gc` so a release ask can force the collection it counts; every other ask ignores it.
		const child = spawn(process.execPath, ["--expose-gc", "--conditions", "slothlet-dev", script, "--child", JSON.stringify(spec)], {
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
				stderr: err.slice(-2000)
			});
		});
	});
}
