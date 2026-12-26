/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/listener-cleanup/reload-window-ended-flow-child.mjs
 *	@Date: 2026-12-08T01:24:09-08:00 (1796721849)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T01:24:09-08:00 (1796721849)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The child process behind reload-window-tracks-ended-flow.test.vitest.mjs: a
 * plain Node run, because the repro must place a registration inside the microtask window a
 * reload's awaited scope switch opens, and the runner's own transformed imports make every
 * dynamic import of the framework's components a real await the window's microtask chase
 * cannot cross. Run with the `slothlet-dev` condition, from the repo root:
 * `node --conditions=slothlet-dev <this file> <fixture dir>`. Prints one JSON line.
 *
 * A shut-down instance's leftover continuation — code running in a flow of an instance that
 * has ended, which the fallback checker resolves to no store and the runtime's own checker
 * still sees — registers an emitter listener inside another instance's reload window. It
 * chases the reload build's microtask chain with await-null hops, probing the reloading
 * instance's ID: the ID rotates inside #switchToPendingScope, in the same synchronous stretch
 * that ends at the awaited switch's yield, so the hop that first sees the new ID runs inside
 * the window. The raw `_events` table is read because Node's `listeners()` and the patched
 * `rawListeners()` both unwrap entries that carry `.listener`.
 *
 * @module tests/vitests/suites/listener-cleanup/reload-window-ended-flow-child
 */

import fs from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const MODULE_A = `
import { EventEmitter } from "node:events";

export const conn = new EventEmitter();

export async function listen(gate) {
	await gate;
	// Chase the other instance's reload build: each await-null hop runs after exactly one build
	// continuation, so the hops interleave with it all the way into the window.
	const start = globalThis.__reloadWindowProbe();
	let hops = 0;
	for (; hops < 20000; hops++) {
		await null;
		if (globalThis.__reloadWindowProbe() !== start) {
			const h = () => {};
			conn.on("x", h);
			return { conn, h, registered: true, hops };
		}
	}
	return { conn, h: null, registered: false, hops };
}
`;

const MODULE_B = `
export function ping() { return 1; }
`;

const dir = process.argv[2];
if (!dir) {
	console.error("usage: node --conditions=slothlet-dev reload-window-ended-flow-child.mjs <fixture dir>");
	process.exit(2);
}
const dirA = path.join(dir, "a");
const dirB = path.join(dir, "b");
fs.mkdirSync(dirA, { recursive: true });
fs.mkdirSync(dirB, { recursive: true });
fs.writeFileSync(path.join(dirA, "mod.mjs"), MODULE_A);
fs.writeFileSync(path.join(dirB, "mod.mjs"), MODULE_B);

// Instance A: a call suspends on the gate, then A shuts down. The call's continuation is left
// running in a flow of an ended instance.
const apiA = await slothlet({ base: dirA, runtime: "async", silent: true });
let resolveGate;
const gate = new Promise((resolve) => (resolveGate = resolve));
const call = apiA.mod.listen(gate);
await new Promise((resolve) => setImmediate(resolve)); // the call is suspended on the gate
await apiA.slothlet.shutdown();

// Instance B: up, then reloaded. Its reload window is where A's continuation registers.
const apiB = await slothlet({ base: dirB, runtime: "async", silent: true });
await apiB.mod.ping();
globalThis.__reloadWindowProbe = () => apiB.slothlet.instance.id;

resolveGate(); // queues A's continuation
await apiB.slothlet.reload();
const { conn, registered, hops } = await call;

const classify = () => {
	const entry = conn._events?.x;
	if (entry === undefined) return "empty";
	if (Array.isArray(entry)) return "multiple";
	return entry?.____slothletOriginal !== undefined ? "wrapped" : "plain";
};
const beforeShutdown = classify();
await apiB.slothlet.shutdown();
const afterShutdown = classify();

process.stdout.write(`${JSON.stringify({ registered, hops, beforeShutdown, afterShutdown })}\n`);
fs.rmSync(dir, { recursive: true, force: true });
