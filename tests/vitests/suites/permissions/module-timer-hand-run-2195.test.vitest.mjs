/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-timer-hand-run-2195.test.vitest.mjs
 *	@Date: 2026-12-26T00:00:00-08:00 (1798272000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:00:00-08:00 (1798272000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run opened outside every run is the host's, unless it is opened in a callback Node runs that a
 * module's code registered (#1979): a host function a denied module hands to a timer opens no run of the host's, so
 * the work it starts in that run is held to every module of the instance, and a denied one among them refuses the
 * read, call and write it makes. The host's own timers, immediates, microtasks and event handlers keep opening runs
 * of the host's — a server that opens a run per request is the normal case — and so does the handed function's run
 * when it opens it after an `await` of its own: the mark the registration records travels with the job's flow. The
 * host's own read in a run the handed function opens, and every answer on the async runtime, belong to #2309 and
 * are printed in `files/2309-rows.md` rather than pinned here.
 *
 * Fixture (written at run time): `api/math.mjs`; `data/sec.mjs` (`val`, `peek`); `ga/` mounted under `ga`
 * (`outs()` handing out `kit` with the plain `call` and `timeout` handers, and `put`, a leaf that writes the store
 * itself); `gb/` mounted under `gb` (`outs()` handing out the plain `late`, `own`, a leaf whose own deferred write
 * of its node lands, and `store`).
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-timer-hand-run-2195");
const BASE = path.join(ROOT, "api");

const D = "PERMISSION_DENIED";

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	globalThis.__timer = {};
	const write = (file, lines) => {
		const target = path.join(ROOT, file);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, lines.join("\n") + "\n");
	};
	write("api/math.mjs", ["export function add(a, b) { return a + b; }"]);
	write("data/sec.mjs", ["export const val = 5;", "export function peek() { return 5; }"]);
	write("ga/ga.mjs", [
		"export function outs() { return { k: { call: (h) => { h(); }, timeout: (h) => { setTimeout(h, 1); } } }; }",
		"export function put(v) { v.gb.store.x = 1; }"
	]);
	write("gb/gb.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const act = (v, a) => {",
		'	if (a === "read") return v.data.sec.val;',
		'	if (a === "call") return v.data.sec.peek();',
		"	v.gb.store.x = 1;",
		'	return "wrote";',
		"};",
		"const tell = (slot, f) => { try { globalThis.__timer[slot] = f(); } catch (e) { globalThis.__timer[slot] = 'ERR:' + (e.code ?? e); } };",
		"const late = async (v, a, slot) => { await null; tell(slot, () => act(v, a)); };",
		"export function outs() { return { d: { late } }; }",
		"export function own(slot) { void (async () => { await null; tell(slot, () => { self.gb.store.x = 2; return self.gb.store.x; }); })(); }",
		"export const store = { x: 0 };"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__timer;
});

/**
 * The act a slot reports, waited for.
 * @param {string} slot - The slot the act reports into.
 * @returns {Promise<*>} What the act answered, or "never".
 */
async function slotOf(slot) {
	const until = Date.now() + 5000;
	while (!(slot in globalThis.__timer) && Date.now() < until) await new Promise((resolve) => setImmediate(resolve));
	return slot in globalThis.__timer ? globalThis.__timer[slot] : "never";
}

for (const mode of ["eager", "lazy"]) {
	describe(`a run a host function a denied module handed to a timer opens, live runtime, ${mode} mode`, () => {
		const apis = {};
		let slots = 0;

		beforeAll(async () => {
			const instance = await slothlet({
				base: BASE,
				runtime: "live",
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution: "precise" },
					rules: [
						{ caller: "ga.**", target: "data.sec.**", effect: "deny" },
						{ caller: "ga.**", target: "gb.store.**", effect: "deny" }
					]
				}
			});
			for (const name of ["data", "ga", "gb"]) await instance.slothlet.api.add(name, path.join(ROOT, name));
			await instance.gb.store;
			apis.main = instance;
		});

		afterAll(async () => {
			for (const api of Object.values(apis)) await api.slothlet.shutdown();
		});

		/**
		 * Hand the host's function to the timer the denied way, and start `gb`'s late in the plain place, in the run
		 * the handed function opens, or in the run it opens after an `await` of its own.
		 * @param {string} act - The act: "read", "call" or "write".
		 * @param {"plain"|"run"|"run-late"|"run-second"} place - Where the act is made.
		 * @returns {Promise<*>} What the act answered.
		 */
		async function handed(act, place) {
			const api = apis.main;
			const { k: kit } = await api.ga.outs();
			const { late } = (await api.gb.outs()).d;
			const slot = `${mode}-${act}-${place}-${slots++}`;
			// The flow the timer is registered in has just awaited `gb`'s own call, so what the flow carries is
			// gb's record and not ga's: the hand's holding, whoever it reaches, is the hander's and not the
			// flow's starter's.
			await api.gb.outs();
			kit.timeout(() => {
				if (place === "plain") void late(api, act, slot);
				else if (place === "run") void api.slothlet.context.run.self({}, (v) => void late(v, act, slot));
				else if (place === "run-second") setTimeout(() => void api.slothlet.context.run.self({}, (v) => void late(v, act, slot)), 1);
				else
					void (async () => {
						await null;
						void api.slothlet.context.run.self({}, (v) => void late(v, act, slot));
					})();
			});
			return slotOf(slot);
		}

		/**
		 * Expect one act's answer and, for a write, that it did not land.
		 * @param {Promise<*>} answer - What the act answered.
		 * @returns {Promise<void>}
		 */
		async function expectAct(answer) {
			await expect(answer).resolves.toBe(`ERR:${D}`);
			expect(await apis.main.gb.store.x).toBe(0);
			apis.main.gb.store.x = 0;
		}

		it("in the plain place the read it starts is held to the hander", async () => {
			await expectAct(handed("read", "plain"));
		});

		it("in the plain place the call it starts is held to the hander", async () => {
			await expectAct(handed("call", "plain"));
		});

		it("in the plain place the write it starts is held to the hander", async () => {
			await expectAct(handed("write", "plain"));
		});

		it("in the run it opens the read it starts is held to the hander", async () => {
			await expectAct(handed("read", "run"));
		});

		it("in the run it opens the call it starts is held to the hander", async () => {
			await expectAct(handed("call", "run"));
		});

		it("in the run it opens the write it starts is held to the hander", async () => {
			await expectAct(handed("write", "run"));
		});

		it("in the run it opens after an await of its own the read it starts is held to the hander", async () => {
			await expectAct(handed("read", "run-late"));
		});

		it("in the run a second timer of the handed function opens the write it starts is held to the hander", async () => {
			await expectAct(handed("write", "run-second"));
		});

		it("a run the host's own timer opens is the host's", async () => {
			const api = apis.main;
			const slot = `${mode}-host-timer-${slots++}`;
			await api.gb.outs();
			setTimeout(() => {
				void api.slothlet.context.run.self({}, async (v) => {
					await null;
					try {
						globalThis.__timer[slot] = v.data.sec.val;
					} catch (e) {
						globalThis.__timer[slot] = `ERR:${e.code ?? e}`;
					}
				});
			}, 1);
			expect(await slotOf(slot)).toBe(5);
		});

		it("a run the host's own immediate opens is the host's", async () => {
			const api = apis.main;
			const slot = `${mode}-host-immediate-${slots++}`;
			await api.gb.outs();
			setImmediate(() => {
				void api.slothlet.context.run.self({}, async (v) => {
					await null;
					try {
						globalThis.__timer[slot] = v.data.sec.val;
					} catch (e) {
						globalThis.__timer[slot] = `ERR:${e.code ?? e}`;
					}
				});
			});
			expect(await slotOf(slot)).toBe(5);
		});

		it("a run the host's own microtask opens is the host's", async () => {
			const api = apis.main;
			const slot = `${mode}-host-microtask-${slots++}`;
			await api.gb.outs();
			queueMicrotask(() => {
				void api.slothlet.context.run.self({}, async (v) => {
					await null;
					try {
						globalThis.__timer[slot] = v.data.sec.val;
					} catch (e) {
						globalThis.__timer[slot] = `ERR:${e.code ?? e}`;
					}
				});
			});
			expect(await slotOf(slot)).toBe(5);
		});

		it("a run opened in an event handler the host registered is the host's", async () => {
			const api = apis.main;
			const { EventEmitter } = await import("node:events");
			const slot = `${mode}-host-emitter-${slots++}`;
			await api.gb.outs();
			const emitter = new EventEmitter();
			emitter.on("x", () => {
				void api.slothlet.context.run.self({}, async (v) => {
					await null;
					try {
						globalThis.__timer[slot] = v.data.sec.val;
					} catch (e) {
						globalThis.__timer[slot] = `ERR:${e.code ?? e}`;
					}
				});
			});
			setTimeout(() => emitter.emit("x"), 1);
			expect(await slotOf(slot)).toBe(5);
		});

		it("a leaf of the denied module writing the store in a call of its own is not owned", async () => {
			apis.main.gb.store.x = 0;
			let threw = null;
			try {
				await apis.main.ga.put(apis.main);
			} catch (error) {
				threw = error;
			}
			expect(threw).not.toBeNull();
			expect(await apis.main.gb.store.x).toBe(0);
		});

		it("a leaf of the writer module writing its own node in a call of its own lands", async () => {
			apis.main.gb.store.x = 0;
			const slot = `${mode}-own-${slots++}`;
			void apis.main.gb.own(slot);
			expect(await slotOf(slot)).toBe(2);
			expect(await apis.main.gb.store.x).toBe(2);
			apis.main.gb.store.x = 0;
		});
	});
}
