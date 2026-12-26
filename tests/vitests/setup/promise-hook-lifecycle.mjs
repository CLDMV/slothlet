/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/promise-hook-lifecycle.mjs
 *	@Date: 2026-12-02T09:10:00-08:00 (1796231400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T17:12:23-08:00 (1796260343)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Count the promise hooks an instance's lifecycle installs and takes off, in a child of its own: it
 * stands in for `v8.promiseHooks.createHook` before importing slothlet, runs one scenario over the base it is given,
 * and prints `{"created": N, "stopped": N}`. Run with `--expose-gc`; the arguments are the scenario (`failed`, `drop`,
 * `shutdown` or `up`), the base folder, the runtime and the mode. The handled-promises patch installs the engine's
 * hook with its first holder and takes it off with the last, so a failed first load and an instance dropped without
 * `shutdown()` leave every hook it created stopped, while an instance that is up keeps at least one on.
 *
 * The count covers the hooks slothlet's own promise-context holds (`init` alone, the reaction hook of #745). Other
 * promise hooks of the process (the async-context manager's job hook, `init` with `before`/`after`/`settled`) have
 * their own lifecycles and are not this patch's to take off, so they are not counted.
 * @module tests/vitests/setup/promise-hook-lifecycle
 */
import v8 from "node:v8";
import { writeSync } from "node:fs";

const created = [];
const rawCreateHook = v8.promiseHooks.createHook;
v8.promiseHooks.createHook = (callbacks) => {
	const stop = rawCreateHook.call(v8.promiseHooks, callbacks);
	const record = { keys: Object.keys(callbacks), stopped: false };
	created.push(record);
	return () => {
		record.stopped = true;
		return stop();
	};
};

const { default: slothlet } = await import("@cldmv/slothlet");

const [scenario, base, runtime = "async", mode = "eager"] = process.argv.slice(2);

const settle = async (rounds) => {
	for (let round = 0; round < rounds; round++) {
		globalThis.gc();
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};
// What a collection releases is reported by a FinalizationRegistry, which runs on a macrotask of its own: keep
// collecting until every hook counted is stopped, or the rounds are spent.
const waitStopped = async () => {
	for (let attempt = 0; attempt < 8; attempt++) {
		await settle(10);
		if (created.every((record) => record.stopped)) return;
	}
};

// Load and return: the caller drops its result with the frame.
const dropped = async (config) => {
	const api = await slothlet(config);
	void api;
};

if (scenario === "failed") {
	// A first load whose base throws: the load's own error is the scenario.
	try {
		await slothlet({ base, runtime, mode, silent: true });
	} catch {
		// Expected: the scenario.
	}
	await waitStopped();
} else if (scenario === "drop") {
	// Dropped without `shutdown()`: nothing holds the api once this frame returns, and the collection registry
	// releases its patches.
	await dropped({ base, runtime, mode, silent: true });
	await waitStopped();
} else if (scenario === "shutdown") {
	const api = await slothlet({ base, runtime, mode, silent: true });
	await api.shutdown();
	await waitStopped();
} else {
	// "up": a control — the hook stays installed while the instance holds it. The api is kept reachable so the
	// collection cannot release anything.
	globalThis.heldApi = await slothlet({ base, runtime, mode, silent: true });
}

const own = created.filter((record) => record.keys.length === 1 && record.keys[0] === "init");
writeSync(1, JSON.stringify({ created: own.length, stopped: own.filter((record) => record.stopped).length }) + "\n");
process.exit(0);
