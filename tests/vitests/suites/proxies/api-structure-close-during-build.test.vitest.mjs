/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-during-build.test.vitest.mjs
 *	@Date: 2026-12-12T13:20:02-08:00 (1797110402)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T21:13:51-08:00 (1797225231)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing api structure is refused while an `api.add`, the reload of a module or a full reload waits at a file's
 * top-level `await`: the host and a module close the root, a folder, a file with several exports and a callable folder, or define
 * a fixed member on them, and every one answers `API_STRUCTURE_CLOSE_REFUSED` as at any other time. Nothing is half done, and the mount
 * or reload finishes normally. A file's own top-level code is held to the same rule during a mount.
 * @module tests/vitests/suites/proxies/api-structure-close-during-build
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_structure_close_build/api");
const MOUNT = resolve("api_tests/api_test_structure_close_build/mount");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const TARGETS = [
	["the root", ""],
	["a folder", "folder"],
	["a file with several exports", "pair"],
	["a callable folder", "callable"]
];
const WAYS = ["freeze", "seal", "preventExtensions", "define"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";

const at = (root, path) => (path === "" ? root : path.split(".").reduce((node, key) => node[key], root));

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answerOf = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

/**
 * A gate the slow file waits at: open (nothing waits) or closed until `release`.
 * @param {boolean} open - Whether nothing waits.
 * @returns {object} The gate.
 */
function makeGate(open) {
	const gate = { top: [] };
	gate.reached = new Promise((done) => {
		gate.reach = () => {
			gate.done = true;
			done();
		};
	});
	gate.promise = open
		? Promise.resolve()
		: new Promise((done) => {
				gate.release = done;
			});
	return gate;
}

/**
 * Wait until the slow file has reached its `await`.
 * @param {object} gate - The gate.
 * @returns {Promise<void>}
 */
async function reached(gate) {
	await gate.reached;
}

describe.each(CONFIGS)("closing api structure while a load waits ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	let gate;

	afterEach(async () => {
		gate?.release?.();
		delete globalThis.__structureCloseGate;
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	const load = async () => {
		globalThis.__structureCloseGate = gate = makeGate(true);
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		gate.api = api;
	};

	/** Every closing and fixed definition, by the host and by a module, as `who | target | way`: what each answered. */
	const attempts = async () => {
		const seen = {};
		for (const [label, path] of TARGETS) {
			for (const way of WAYS) {
				seen[`host | ${label} | ${way}`] = answerOf(() =>
					way === "define" ? Object.defineProperty(at(api, path), "fixedA", { value: 1, configurable: false }) : Object[way](at(api, path))
				);
				seen[`module | ${label} | ${way}`] = await api.leaves.closer.close(path, way);
			}
		}
		return seen;
	};

	const allRefused = () => {
		const expected = {};
		for (const [label] of TARGETS)
			for (const way of WAYS) for (const who of ["host", "module"]) expected[`${who} | ${label} | ${way}`] = REFUSED;
		return expected;
	};

	const stillOpen = async () => {
		for (const [, path] of TARGETS) {
			const node = at(api, path);
			expect([Object.isExtensible(node), Object.isSealed(node), Object.isFrozen(node), "fixedA" in node]).toEqual([
				true,
				false,
				false,
				false
			]);
		}
		expect([await api.folder.a(), await api.pair.one(), await api.callable(), await api.slow.ping()]).toEqual([
			"a",
			"one",
			"callable",
			"ping"
		]);
	};

	/**
	 * Reach a lazy folder so that it loads: awaiting a folder that has not loaded loads it. Not there yet is retried by the caller.
	 * @param {string} path - The folder.
	 * @returns {Promise<void>}
	 */
	const reach = async (path) => {
		const node = at(api, path.split(".")[0]) === undefined ? undefined : at(api, path);
		if (node === undefined) throw new Error("not there yet");
		await node;
	};

	/** Run a load that waits at the slow file's await, try every closing meanwhile, let it finish. */
	const during = async (start, touch) => {
		const pending = start();
		// A lazy file loads when something reaches it, and a reload resets a node that has loaded to load again on its next access:
		// keep reaching it until the file has started.
		const touched = touch
			? (async () => {
					// The mount registers its lazy nodes as it goes: keep reaching the folder until the load has started (the
					// gate's own event), yielding to the instance's task turns between tries. Once the touch starts the load it
					// does not come back until the gate releases, and the gate's event decides the wait — no timed waits.
					while (gate.done !== true) {
						try {
							await touch();
						} catch {
							// Not there yet.
						}
						if (gate.done !== true) await Promise.race([gate.reached, new Promise((done) => setImmediate(done))]);
					}
				})()
			: undefined;
		await reached(gate);
		const seen = await attempts();
		gate.release();
		await pending;
		await touched;
		return seen;
	};

	it("an api.add", async () => {
		await load();
		globalThis.__structureCloseGate = gate = makeGate(false);
		gate.api = api;
		const seen = await during(() => api.slothlet.api.add("mnt", MOUNT, { id: "mnt" }), mode === "lazy" ? () => reach("mnt.slow") : null);
		expect(seen).toEqual(allRefused());
		expect(gate.top).toEqual([REFUSED]);
		expect(await api.mnt.slow.ping()).toBe("ping");
		await stillOpen();
	});

	it("the reload of a module", async () => {
		await load();
		globalThis.__structureCloseGate = gate = makeGate(true);
		gate.api = api;
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt" });
		await api.mnt.slow.ping();
		globalThis.__structureCloseGate = gate = makeGate(false);
		gate.api = api;
		const seen = await during(() => api.slothlet.api.reload("mnt"), mode === "lazy" ? () => reach("mnt.slow") : null);
		expect(seen).toEqual(allRefused());
		expect(gate.top).toEqual([REFUSED]);
		expect(await api.mnt.slow.ping()).toBe("ping");
		await stillOpen();
	});

	it("a full reload", async () => {
		await load();
		globalThis.__structureCloseGate = gate = makeGate(false);
		gate.api = api;
		const seen = await during(() => api.slothlet.reload(), mode === "lazy" ? () => reach("slow") : null);
		expect(seen).toEqual(allRefused());
		await stillOpen();
	});
});
