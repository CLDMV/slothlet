/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/run-lifecycle-refused.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T14:43:26-08:00 (1797979406)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `reload()`, `restart()`, `shutdown()`, and the root `shutdown()` / `destroy()` asked for inside a
 * `run()` / `scope()` are refused with `RUN_LIFECYCLE_REFUSED`: a run is a snapshot of the instance as of its start,
 * and none of them may rebuild, start over or tear down a copy of it. The refusal covers the run's callback, its
 * `run.self` view, a full scope, a nested run, and work the run left behind that still carries its context (a timer
 * the run set, a listener still on its emitter, a promise chain the host holds, each answered after the callback
 * settled). The same calls from the host outside any run still work. A refused call leaves the instance as it is: its
 * ID is unchanged, it announces no lifecycle event, and the run's own tree keeps what it added.
 *
 * Fixture (written at run time): `math/math.mjs`, whose `add()` answers a sum, so every refused call can be followed
 * by the instance still answering; `extra/extra.mjs`, which a run adds to its own tree.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-lifecycle-refused");
const BASE = path.join(ROOT, "api");
const ROUTINE_BASE = path.join(ROOT, "routine-api");
const CALLS = "__runLifecycleRefusedCalls";

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "math"), { recursive: true });
	writeFileSync(path.join(BASE, "math", "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	mkdirSync(path.join(BASE, "extra"), { recursive: true });
	writeFileSync(path.join(BASE, "extra", "extra.mjs"), 'export function mark() {\n\treturn "kept";\n}\n');
	mkdirSync(path.join(ROUTINE_BASE, "math"), { recursive: true });
	writeFileSync(path.join(ROUTINE_BASE, "math", "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	// A root shutdown export is a contribution to the shutdown routine; it records every call it gets.
	writeFileSync(
		path.join(ROUTINE_BASE, "shutdown.mjs"),
		`export function shutdown() {\n\t(globalThis.${CALLS} ??= []).push("root.shutdown");\n}\n`
	);
});

afterAll(() => {
	delete globalThis[CALLS];
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * A promise with its resolve function.
 * @returns {{promise: Promise<*>, release: Function}} The gate.
 */
function gate() {
	let release;
	const promise = new Promise((resolve) => {
		release = resolve;
	});
	return { promise, release };
}

/**
 * The five surfaces a run refuses: the framework's own three, and the two root dispose builtins. Each takes the api
 * or the run's own self view the call goes through.
 * @type {Record<string, function(object): Promise<*>>}
 */
const SURFACES = {
	reload: (target) => target.slothlet.reload(),
	restart: (target) => target.slothlet.restart(),
	shutdown: (target) => target.slothlet.shutdown(),
	"root shutdown": (target) => target.shutdown(),
	"root destroy": (target) => target.destroy()
};

/**
 * Where a refused call can be asked from. Each place runs the work inside the run's context and answers the work's
 * promise (its rejection is the refusal): the run's callback, the `run.self` view (a call through the view answers the
 * run's record), a full scope, a nested run, and a timer the run left behind, answered after the callback has settled
 * while the run's work still counts.
 * @type {Record<string, function(object, function(object): Promise<*>): Promise<*>>}
 */
const PLACES = {
	run: (api, work) => api.slothlet.context.run({}, () => work(api)),
	"run.self": (api, work) => api.slothlet.context.run.self({}, (view) => work(view)),
	scope: (api, work) => api.slothlet.context.scope({ context: { user: "u" }, fn: () => work(api) }),
	nested: (api, work) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => work(api))),
	late: (api, work) => {
		const done = gate();
		/** @type {Promise<*>} */
		let answer;
		api.slothlet.context.run({}, () => {
			// Work the run leaves behind: the timer is still to come when the callback settles, so the run's record
			// stays alive until the call it makes has settled.
			setTimeout(() => {
				answer = work(api);
				done.release();
			}, 5);
		});
		return done.promise.then(() => answer);
	}
};

describe.each([["async"], ["live"]])("lifecycle calls inside a run are refused — %s runtime", (runtime) => {
	describe.each([["none"], ["off"], ["disabled"], ["on"]])("permissions %s", (permissionMode) => {
		describe.each([["eager"], ["lazy"]])("%s mode", (loadMode) => {
			/**
			 * Make an instance the rows read `math.add()` from.
			 * @returns {Promise<object>} The api.
			 */
			const make = () =>
				slothlet({
					base: BASE,
					runtime,
					mode: loadMode,
					silent: true,
					...(permissionMode === "none" ? {} : { permissions: permissionMode })
				});

			/**
			 * The refusal a surface answers in a place, judged by the code the run refuses with.
			 * @param {object} api - The api.
			 * @param {string} place - Where the call is asked from.
			 * @param {string} surface - What is called.
			 * @returns {Promise<void>} Settles once the call is refused with `RUN_LIFECYCLE_REFUSED`.
			 */
			const refused = (api, place, surface) =>
				expect(PLACES[place](api, (target) => SURFACES[surface](target))).rejects.toMatchObject({
					code: "RUN_LIFECYCLE_REFUSED"
				});

			/**
			 * What the instance is before a refused call: its ID, and the lifecycle events it announces (a rebuild or a
			 * teardown announces some).
			 * @param {object} api - The api.
			 * @returns {{id: string, events: string[]}} The ID and the events listener.
			 */
			const watched = (api) => {
				const events = [];
				for (const event of ["init", "restarted", "restart", "shutdown"]) api.slothlet.lifecycle.on(event, () => events.push(event));
				return { id: api.slothlet.instance.id, events };
			};

			/**
			 * A refused call left the instance as it was: its ID unchanged, no lifecycle event announced, and it still answers.
			 * @param {object} api - The api.
			 * @param {{id: string, events: string[]}} before - What the instance was before the call.
			 * @returns {Promise<void>} Settles once the checks ran.
			 */
			const unchanged = async (api, before) => {
				expect(api.slothlet.instance.id).toBe(before.id);
				expect(before.events).toEqual([]);
				expect(await api.math.add(1, 2)).toBe(3);
			};

			it.each(Object.keys(SURFACES))("%s in the run's callback is refused and leaves the instance as it is", async (surface) => {
				const api = await make();
				try {
					const before = watched(api);
					await refused(api, "run", surface);
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it.each(Object.keys(SURFACES))("%s through the run's own self is refused and leaves the instance as it is", async (surface) => {
				const api = await make();
				try {
					const before = watched(api);
					await refused(api, "run.self", surface);
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it.each(Object.keys(SURFACES))("%s in a full scope is refused and leaves the instance as it is", async (surface) => {
				const api = await make();
				try {
					const before = watched(api);
					await refused(api, "scope", surface);
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it.each(Object.keys(SURFACES))("%s in a nested run is refused and leaves the instance as it is", async (surface) => {
				const api = await make();
				try {
					const before = watched(api);
					await refused(api, "nested", surface);
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it.each(Object.keys(SURFACES))("%s from work the run left behind is refused and leaves the instance as it is", async (surface) => {
				const api = await make();
				try {
					const before = watched(api);
					await refused(api, "late", surface);
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it.each(Object.keys(SURFACES))("a refused %s leaves the run's own tree with its add", async (surface) => {
				const api = await make();
				try {
					/** @type {string|null} */
					let kept = null;
					await api.slothlet.context.run({}, async () => {
						await api.slothlet.api.add("extra", path.join(BASE, "extra"));
						await expect(SURFACES[surface](api)).rejects.toMatchObject({ code: "RUN_LIFECYCLE_REFUSED" });
						kept = await api.extra.mark();
					});
					expect(kept).toBe("kept");
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("shutdown() in a run is refused before any shutdown routine runs", async () => {
				delete globalThis[CALLS];
				const api = await slothlet({
					base: ROUTINE_BASE,
					runtime,
					mode: loadMode,
					silent: true,
					routines: { auto: true },
					...(permissionMode === "none" ? {} : { permissions: permissionMode })
				});
				try {
					await expect(api.slothlet.context.run({}, () => api.slothlet.shutdown())).rejects.toMatchObject({
						code: "RUN_LIFECYCLE_REFUSED"
					});
					expect(globalThis[CALLS] ?? []).toEqual([]);
					expect(await api.math.add(1, 2)).toBe(3);
				} finally {
					await api.slothlet.shutdown();
					delete globalThis[CALLS];
				}
			});

			it("reload() from a listener the run left behind is refused after the run's callback settled", async () => {
				const api = await make();
				try {
					const before = watched(api);
					const done = gate();
					const emitter = new EventEmitter();
					/** @type {Promise<*>} */
					let answer;
					await api.slothlet.context.run({}, () => {
						// The listener stays on the emitter once the run's callback has settled, and the run's work counts
						// until it fires: it still carries the run's context, so the call is still refused.
						emitter.once("tick", () => {
							answer = SURFACES.reload(api).catch((error) => error.code);
							done.release();
						});
					});
					emitter.emit("tick");
					expect(await done.promise.then(() => answer)).toBe("RUN_LIFECYCLE_REFUSED");
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("reload() from a promise chain the host releases after the run ended is refused", async () => {
				const api = await make();
				try {
					const before = watched(api);
					/** @type {Promise<*>} */
					let chain;
					await api.slothlet.context.run({}, () => {
						// The run's callback settles at once and the chain it left is the host's to release; it still carries
						// the run's context, so the call is still refused.
						chain = Promise.resolve().then(() => SURFACES.reload(api));
					});
					await expect(chain).rejects.toMatchObject({ code: "RUN_LIFECYCLE_REFUSED" });
					await unchanged(api, before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("reload() outside any run re-reads the files and the instance keeps answering", async () => {
				const api = await make();
				try {
					await api.slothlet.reload();
					expect(await api.math.add(1, 2)).toBe(3);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("restart() outside any run starts the instance over and it keeps answering", async () => {
				const api = await make();
				try {
					await api.slothlet.restart();
					expect(await api.math.add(1, 2)).toBe(3);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("shutdown() outside any run shuts the instance down", async () => {
				const api = await make();
				try {
					await api.slothlet.shutdown();
					expect(() => api.slothlet.context.get()).toThrow(expect.objectContaining({ code: "INSTANCE_SHUT_DOWN" }));
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("root shutdown() outside any run shuts the instance down", async () => {
				const api = await make();
				try {
					await api.shutdown();
					expect(() => api.slothlet.context.get()).toThrow(expect.objectContaining({ code: "INSTANCE_SHUT_DOWN" }));
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("root destroy() outside any run destroys the instance", async () => {
				const api = await make();
				try {
					await api.destroy();
					// destroy() clears the api root's members and takes its own teardown with it.
					expect(api.math).toBeUndefined();
				} finally {
					await api.slothlet?.shutdown?.();
				}
			});
		});
	});
});
