/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/listener-cleanup/reload-window-tracks-ended-flow.test.vitest.mjs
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
 * @fileoverview A listener an ended instance's leftover code registers during another instance's
 * reload window is tracked for cleanup (#1066).
 *
 * @description
 * During a reload, the runtime's own EventEmitter context checker is registered before the switch
 * to the new scope is awaited, so nothing that runs in the microtask window that switch's await
 * opens is judged by the generic fallback. On the async runtime the two disagree for code running
 * in a flow of an instance that has shut down: the fallback resolves that flow to no store (and
 * refuses the registration), while the runtime's checker reads the raw store (and tracks it). The
 * child process (`reload-window-ended-flow-child.mjs`, a plain Node run — see its header for why)
 * puts such a continuation inside the window and registers a listener there. The emitter must be
 * tracked: its wrapper is released at shutdown and the listener's own function is back in the
 * table. The raw `_events` table is read because Node's `listeners()` and the patched
 * `rawListeners()` both unwrap entries that carry `.listener`.
 *
 * @module tests/vitests/suites/listener-cleanup/reload-window-tracks-ended-flow
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const CHILD = path.resolve("tests/vitests/suites/listener-cleanup/reload-window-ended-flow-child.mjs");

describe("a listener an ended instance registers in a reload window is tracked (#1066)", () => {
	const dirs = [];

	afterEach(() => {
		for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
	});

	it("is tracked, and released at shutdown", async () => {
		const dir = path.resolve("tmp", `slothlet-1066-${Date.now()}-${Math.random().toString(36).slice(2)}`);
		dirs.push(dir);
		fs.mkdirSync(path.resolve("tmp"), { recursive: true });

		const child = spawn(process.execPath, ["--conditions=slothlet-dev", CHILD, dir], { cwd: path.resolve(".") });
		let out = "";
		child.stdout.on("data", (chunk) => (out += chunk));
		const code = await new Promise((resolve, reject) => {
			child.on("error", reject);
			child.on("close", resolve);
		});
		expect(code).toBe(0);

		// The child prints its result as the last line of its output.
		const result = JSON.parse(out.trim().split("\n").at(-1));

		// The registration landed inside the window: the hop that saw the reloading instance's new ID.
		expect(result.registered).toBe(true);
		expect(result.hops).toBeGreaterThan(0);

		// The emitter was tracked: the shutdown releases its wrapper and the listener's own
		// function is back in the table.
		expect(result.beforeShutdown).toBe("wrapped");
		expect(result.afterShutdown).toBe("plain");
	});
});
