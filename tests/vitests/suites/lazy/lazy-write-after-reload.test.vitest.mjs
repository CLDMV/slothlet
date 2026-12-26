/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-write-after-reload.test.vitest.mjs
 *	@Date: 2026-11-03T08:06:32-08:00 (1793721992)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:32:01-08:00 (1795869121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change queued through a stand-in of a lazy node whose load is still going is applied when that load
 * ends, whichever reload came between (#1486): the setter it runs writes through a stand-in for a member that refuses
 * the write, and awaiting that stand-in rejects with `LAZY_WRITE_REFUSED`, as it does with no reload at all. The reload
 * is the mount's own path (`relay.b`, a sibling of the node loading), the mount (`relay`), and the base (`.`).
 *
 * Fixture `api_tests/api_test_lazy_unloaded_write`: the `relay` folder, whose `a/w.mjs` waits for the test to open a
 * gate while it loads and holds an object with a setter that writes `g` on the node the test hands over.
 * @module tests/vitests/suites/lazy/lazy-write-after-reload
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_LAZY_UNLOADED_WRITE;
const RELAY = Symbol.for("slothlet.test.i653.relay");
const GATE = Symbol.for("slothlet.test.i653.relayGate");
const HELD_GATE = Symbol.for("slothlet.test.i1486.heldGate");
const HELD_STARTED = Symbol.for("slothlet.test.i1486.heldStarted");
const HELD_ROOT = path.join(process.cwd(), "tmp", "lazy-write-after-reload");

/**
 * Write the held-reference fixture: `mnt/q/w.mjs` and `mnt/r/deep/w.mjs` wait for the test to open their gate while they
 * load, then answer a version; `mnt/r/plain.mjs` loads at once; `mnt/o/x.mjs` is the sibling that reloads.
 * @param {string} version - What `v()` answers.
 * @returns {void}
 */
function writeHeld(version, fail = false) {
	const gate =
		version === "v1"
			? `globalThis[Symbol.for("slothlet.test.i1486.heldStarted")]?.();\nawait globalThis[Symbol.for("slothlet.test.i1486.heldGate")];\n${fail ? 'throw new Error("held file fails");\n' : ""}`
			: "";
	const gated = `${gate}const traps = (globalThis[Symbol.for("slothlet.test.i1486.traps")] ??= { deletes: 0 });\nexport const px = new Proxy({}, { deleteProperty(target, key) { traps.deletes++; return Reflect.deleteProperty(target, key); } });\nexport const x = { a: { b: { c: {} } } };\nexport const ax = { set y(v) { this._y = v; }, get y() { return this._y; } };\nexport const s0 = 1;\nexport const px2 = new Proxy([1, 2, 3], { getOwnPropertyDescriptor(t, k) { if (k === "0" && "${version}" === "v2" && globalThis[Symbol.for("slothlet.test.i1486.hostile")]) throw new Error("hostile array"); return Reflect.getOwnPropertyDescriptor(t, k); } });\nexport const wide = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => ["k" + index, {}]));\nexport function v() {\n\treturn "${version}";\n}\n`;
	for (const file of [path.join(HELD_ROOT, "mnt", "q", "w.mjs"), path.join(HELD_ROOT, "mnt", "r", "deep", "w.mjs")]) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, gated);
	}
	for (const name of ["a", "b"]) {
		mkdirSync(path.join(HELD_ROOT, name), { recursive: true });
		writeFileSync(
			path.join(HELD_ROOT, name, `${name}.mjs`),
			`import { self } from "@cldmv/slothlet/runtime";\nexport function start() {\n\tvoid self.mnt.q.w;\n}\nexport function write() {\n\tself.mnt.q.w.x.y = "B";\n}\n`
		);
	}
	writeFileSync(path.join(HELD_ROOT, "mnt", "r", "plain.mjs"), "export function plain() {\n\treturn 1;\n}\n");
	mkdirSync(path.join(HELD_ROOT, "mnt", "o"), { recursive: true });
	writeFileSync(path.join(HELD_ROOT, "mnt", "o", "x.mjs"), `export function x() {\n\treturn "${version}";\n}\n`);
}

/**
 * Report what awaiting a value gives: `"ok"` or the code it rejected with.
 * @param {*} value - What to await.
 * @returns {Promise<string>} The outcome.
 */
async function settled(value) {
	try {
		await value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Start a load that waits on its gate and wait until its file has been read, so a rewrite after it can only reach a reload.
 * @param {function(): *} trigger - What starts the load.
 * @returns {Promise<void>} Resolves once the gated file has started to evaluate.
 */
async function startGatedLoad(trigger) {
	const started = new Promise((resolve) => {
		globalThis[HELD_STARTED] = resolve;
	});
	trigger();
	await started;
	delete globalThis[HELD_STARTED];
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a change queued on a node still loading, across a reload (#1486) — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			delete globalThis[HELD_GATE];
			delete globalThis[HELD_STARTED];
			delete globalThis[RELAY];
			delete globalThis[GATE];
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		it.each([
			["relay.b", false],
			[".", true],
			[null, false]
		])("is applied when the load ends, and refused as it is with no reload (reload %s)", async (reloadPath, waitsForLoad) => {
			let open;
			globalThis[GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("relay", path.join(FIXTURE, "relay"), { id: "relay" });
			await api.relay;
			// Queued on `a`, whose load waits on the gate. Replayed once it loads, the setter writes through the api as it is by
			// then: below a node `a` that loaded, through a stand-in for `a.deep`.
			api.relay.a.w.obj.s = 1;
			let held;
			globalThis[RELAY] = () => (held = api.relay.a.deep.t.getterOnly);
			// A reload of the mount or the base waits for the load in flight, so it is started now and awaited once the gate is open.
			const reloaded = reloadPath === null ? null : api.slothlet.api.reload(reloadPath);
			if (!waitsForLoad) await reloaded;
			delete globalThis[GATE];
			open();
			await reloaded;
			await api.relay.a.w;
			// The setter ran: it handed the node it wrote through to the test.
			expect(held).toBeDefined();
			expect(await settled(held)).toBe("LAZY_WRITE_REFUSED");
		});

		it("follows the successor for a node loading while the path reloads, after its queued change replays (reload mnt.o)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			const held = api.mnt.q;
			// Reading a member of the folder starts its load, which waits on the gate; the write queues behind it.
			await startGatedLoad(() => held.w);
			held.w.queued = 7;
			writeHeld("v2");
			// The sibling's reload does not wait for the load in flight: it is over while the gate is still closed.
			await api.slothlet.api.reload("mnt.o");
			delete globalThis[HELD_GATE];
			open();
			await held.w;
			// The change queued on the node replayed on it, and is seen through the path and through the held reference.
			expect(api.mnt.q.w.queued).toBe(7);
			expect(held.w.queued).toBe(7);
			// The reference held to the node reads the reloaded file, and a write goes both ways.
			expect(await held.w.v()).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v2");
			held.w.fromHeld = 1;
			api.mnt.q.w.fromApi = 2;
			expect(api.mnt.q.w.fromHeld).toBe(1);
			expect(held.w.fromApi).toBe(2);
		});

		it("keeps a write made on the loaded successor over the one queued before the reload (reload mnt.o)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			const held = api.mnt.q;
			// The first file waits on its gate; the write queues behind it.
			await startGatedLoad(() => held.w);
			held.w.x = "A";
			// The reload's files are not gated, so the successor loads before the gate opens, and the write made on it comes after
			// the queued one. The sibling path is reloaded: #1449 narrows a path reload to the path, and this row follows it.
			writeHeld("v2");
			await api.slothlet.api.reload("mnt.o");
			await api.mnt.q.w.v();
			api.mnt.q.w.x = "B";
			delete globalThis[HELD_GATE];
			open();
			await held.w;
			// Plain JS order: the write made last stands.
			expect(api.mnt.q.w.x).toBe("B");
			expect(held.w.x).toBe("B");
		});

		/**
		 * Queue a change on the node still loading, reload a sibling path, let the successor load and run `onSuccessor` on it, then
		 * open the gate.
		 * @param {function(object): void} queue - Queues the change, given the held reference's `w`.
		 * @param {function(object): void} onSuccessor - Acts on the successor's `w` once it has loaded.
		 * @param {boolean} [fail=false] - Whether the gated file throws once the gate opens.
		 * @returns {Promise<object>} The held reference.
		 */
		async function raceWithSuccessor(queue, onSuccessor, fail = false, scope = undefined) {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1", fail);
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({
				base: path.join(FIXTURE, "base"),
				mode: "lazy",
				runtime,
				silent: true,
				diagnostics: true,
				...(scope ? { scope } : {})
			});
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			const held = api.mnt.q;
			await startGatedLoad(() => held.w);
			queue(held.w);
			writeHeld("v2");
			await api.slothlet.api.reload("mnt.o");
			await api.mnt.q.w.v();
			await onSuccessor(api.mnt.q.w, api);
			delete globalThis[HELD_GATE];
			open();
			await settled(held.w);
			return held;
		}

		/**
		 * What the same steps give on an eager twin built from the same files: queue on `w`, reload the sibling path, act on `w`,
		 * read an answer. An error the twin's own write throws is answered as its name.
		 * @param {function(object): void} queue - Queues the change on `w`.
		 * @param {function(object): void} after - Acts on the successor's `w`.
		 * @param {function(object): *} read - Reads the answer off `w`.
		 * @returns {Promise<{answer: *, threw: (string|null)}>} The answer, and the name of what the later write threw.
		 */
		async function eagerAnswer(queue, after, read, scope = undefined) {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v2");
			const eager = await slothlet({
				base: path.join(FIXTURE, "base"),
				mode: "eager",
				runtime,
				silent: true,
				diagnostics: true,
				...(scope ? { scope } : {})
			});
			try {
				await eager.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
				queue(eager.mnt.q.w);
				await eager.slothlet.api.reload("mnt.o");
				let threw = null;
				try {
					await after(eager.mnt.q.w, eager);
				} catch (error) {
					threw = error?.name ?? "threw";
				}
				return { answer: read(eager.mnt.q.w), threw };
			} finally {
				await eager.slothlet.shutdown();
			}
		}

		/**
		 * Whether a lazy node answers as the eager twin does after the same steps, and the warnings the lazy run gave.
		 * @param {function(object): void} queue - Queues the change.
		 * @param {function(object): void} after - The write on the successor.
		 * @param {function(object): *} read - Reads the answer.
		 * @returns {Promise<{lazy: *, eager: {answer: *, threw: (string|null)}, refused: number}>} Both answers, and the refusals warned.
		 */
		async function againstEager(queue, after, read, scope = undefined) {
			await raceWithSuccessor(queue, after, false, scope);
			const refused = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED").length;
			const lazy = read(api.mnt.q.w);
			return { lazy, eager: await eagerAnswer(queue, after, read, scope), refused };
		}

		it("leaves a member of a carried object where eager leaves it when the successor writes it (reload mnt.o)", async () => {
			// The keys are read off the caller's own object, where a member taken off and put back would stand last.
			let held;
			const { lazy, eager } = await againstEager(
				(w) => {
					held = { y: "old", z: "A" };
					w.x = held;
				},
				(w) => {
					w.x.y = "B";
				},
				() => ({ keys: Object.keys(held), y: held.y })
			);
			expect(lazy).toEqual(eager.answer);
			expect(lazy).toEqual({ keys: ["y", "z"], y: "B" });
		});

		it("leaves a member of the node where eager leaves it when the successor writes an export of the module (reload mnt.o)", async () => {
			const { lazy, eager } = await againstEager(
				(w) => {
					w.k = "K";
				},
				(w) => {
					w.s0 = 2;
				},
				(w) => Object.keys(w)
			);
			expect(lazy).toEqual(eager.answer);
		});

		it("calls the setter of the carried object once, as eager does, and keeps the accessor (reload mnt.o)", async () => {
			const made = [];
			const { eager } = await againstEager(
				(w) => {
					const object = {
						calls: 0,
						z: "A",
						set y(value) {
							object.calls++;
						},
						get y() {
							return "g";
						}
					};
					made.push(object);
					w.x = object;
				},
				(w) => {
					w.x.y = "B";
				},
				() => typeof Object.getOwnPropertyDescriptor(made[made.length - 1], "y")?.set
			);
			// The lazy twin queued first and the eager twin second: one call each.
			expect(made).toHaveLength(2);
			expect(made[0].calls).toBe(1);
			expect(made[1].calls).toBe(1);
			expect(eager.answer).toBe("function");
			expect(typeof Object.getOwnPropertyDescriptor(made[0], "y")?.set).toBe("function");
		});

		it("warns of a carried write whose setter throws, where eager throws at the write (reload mnt.o)", async () => {
			const assigned = {
				set y(value) {
					throw new Error("setter refuses");
				}
			};
			const { eager, refused } = await againstEager(
				(w) => {
					w.x = assigned;
				},
				(w) => {
					w.x.y = "B";
				},
				() => null
			);
			expect(eager.threw).toBe("Error");
			expect(refused).toBeGreaterThan(0);
		});

		it("lands the write on the carried object through the successor's own setter, as eager does (reload mnt.o)", async () => {
			const assigned = {};
			const { lazy, eager } = await againstEager(
				(w) => {
					w.ax = assigned;
				},
				(w) => {
					w.ax.y = "B";
				},
				() => ({ y: assigned.y, own: Object.keys(assigned) })
			);
			expect(lazy).toEqual(eager.answer);
		});

		it("warns of a carried write a frozen object refuses, where eager throws at the write (reload mnt.o)", async () => {
			const { eager, refused } = await againstEager(
				(w) => {
					w.x = Object.freeze({ a: 1 });
				},
				(w) => {
					w.x.y = "B";
				},
				() => null
			);
			expect(eager.threw).toBe("TypeError");
			expect(refused).toBeGreaterThan(0);
		});

		it("warns of a carried write a proxy refuses by answering false, where eager throws at the write (reload mnt.o)", async () => {
			const { eager, refused } = await againstEager(
				(w) => {
					w.x = new Proxy({}, { set: () => false });
				},
				(w) => {
					w.x.y = "B";
				},
				() => null
			);
			expect(eager.threw).toBe("TypeError");
			expect(refused).toBeGreaterThan(0);
		});

		it.each(["full", "partial"])(
			"treats a write made in a %s-isolation run on the successor as eager does (reload mnt.o)",
			async (isolation) => {
				let held;
				const answer = (w) => ({ n: w.n, y: held?.y, own: Object.keys(held ?? {}) });
				const { lazy, eager } = await againstEager(
					(w) => {
						held = {};
						w.x = held;
					},
					async (w, root) => {
						await root.slothlet.context.run.self({}, (view) => {
							view.mnt.q.w.x.y = "R";
							view.mnt.q.w.n = 9;
						});
					},
					answer,
					{ isolation }
				);
				expect(lazy).toEqual(eager.answer);
			}
		);

		it("names the path of the object that refused a replayed write, and says the write was made after the reload (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x = new Proxy({}, { set: () => false });
				},
				(w) => {
					w.x.y = "B";
				}
			);
			const refusals = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED");
			expect(refusals.map((warning) => warning.details.path.join("."))).toContain("mnt.q.w.x.y");
			expect(refusals.map((warning) => warning.details.key)).toContain("WARNING_LAZY_WRITE_REFUSED_REPLAYED");
		});

		it("lists a member the successor newly defined after the queued one, as eager does (reload mnt.o)", async () => {
			const { lazy, eager } = await againstEager(
				(w) => {
					w.k = "K";
				},
				(w) => {
					Object.defineProperty(w, "acc", { get: () => 1, enumerable: true, configurable: true });
				},
				(w) => Object.keys(w).filter((key) => key === "k" || key === "acc")
			);
			expect(lazy).toEqual(eager.answer);
			expect(lazy).toEqual(["k", "acc"]);
		});

		it("reports a replayed write whose walk throws, and goes on with the writes after it, as eager orders them (reload mnt.o)", async () => {
			// The object queued on the node throws when the walk to a member below it reads `a`, once it is armed.
			let armed = false;
			const hostile = new Proxy(
				{},
				{
					get(target, key, receiver) {
						if (armed && key === "a") throw new Error("hostile object");
						return Reflect.get(target, key, receiver);
					}
				}
			);
			const { lazy, eager, refused } = await againstEager(
				(w) => {
					w.x = hostile;
					w.k = "K";
				},
				(w) => {
					try {
						w.x.a.b.z = 1;
					} catch {
						// The twin has no such member on the object queued on it; its write is a plain-JS throw.
					}
					w.s = "S";
					armed = true;
				},
				(w) => Object.keys(w).filter((key) => key === "k" || key === "s")
			);
			expect(lazy).toEqual(eager.answer);
			expect(lazy).toEqual(["k", "s"]);
			expect(refused).toBeGreaterThan(0);
			const refusals = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED");
			expect(refusals.map((warning) => warning.details.path.join("."))).toContain("mnt.q.w.x.a.b.z");
			expect(refusals.map((warning) => warning.details.key)).toContain("WARNING_LAZY_WRITE_REFUSED_REPLAYED");
		});

		it("refuses with a warning a replayed write whose walk runs out on a member that is not there, as eager throws at it (reload mnt.o)", async () => {
			const { eager, refused } = await againstEager(
				(w) => {
					w.x = {};
				},
				(w) => {
					w.x.a.b.z = 1;
				},
				() => null
			);
			expect(eager.threw).toBe("TypeError");
			expect(refused).toBeGreaterThan(0);
			const refusals = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED");
			expect(refusals.map((warning) => warning.details.path.join("."))).toContain("mnt.q.w.x.a.b.z");
			expect(refusals.map((warning) => warning.details.key)).toContain("WARNING_LAZY_WRITE_REFUSED_REPLAYED");
		});

		it("lists the members in the order eager does when the object queued on the node throws in getOwnPropertyDescriptor (reload mnt.o)", async () => {
			let armed = false;
			const hostile = new Proxy(
				{},
				{
					getOwnPropertyDescriptor(target, key) {
						if (armed) throw new Error("hostile descriptor");
						return Reflect.getOwnPropertyDescriptor(target, key);
					}
				}
			);
			const { lazy, eager } = await againstEager(
				(w) => {
					w.x = hostile;
					w.k = "K";
				},
				(w) => {
					try {
						w.x.a.b.z = 1;
					} catch {
						// Plain JS throws here too: the object queued on the node holds no `a`.
					}
					w.s = "S";
					armed = true;
				},
				(w) => Object.keys(w).filter((key) => key === "k" || key === "s")
			);
			expect(lazy).toEqual(eager.answer);
			expect(lazy).toEqual(["k", "s"]);
		});

		it("runs the getter of an accessor on the queued object once and lands the write below it, as eager does (reload mnt.o)", async () => {
			const made = [];
			const { lazy, eager } = await againstEager(
				(w) => {
					const inner = { b: {} };
					const object = {
						calls: 0,
						inner,
						get a() {
							object.calls++;
							return inner;
						}
					};
					made.push(object);
					w.x = object;
				},
				(w) => {
					w.x.a.b.z = 1;
				},
				() => made[made.length - 1].inner.b.z
			);
			// The lazy twin queued first and the eager twin second: the getter ran once for each, and the write landed below it.
			expect(made).toHaveLength(2);
			expect(made[0].calls).toBe(1);
			expect(made[1].calls).toBe(1);
			expect(eager.answer).toBe(1);
			expect(lazy).toBe(1);
		});

		it("warns when the hand-over to the successor fails, the load itself ends, and a held reference follows the successor (reload mnt.o)", async () => {
			const HOSTILE = Symbol.for("slothlet.test.i1486.hostile");
			// An array member of the new file that the module wraps in a Proxy: reading its own members back to keep them runs the
			// module's trap, which throws once the flag is up.
			let held;
			try {
				held = await raceWithSuccessor(
					(w) => {
						w.k = "K";
					},
					(w) => {
						w.px2[0] = 9;
						globalThis[HOSTILE] = true;
					}
				);
			} finally {
				delete globalThis[HOSTILE];
			}
			const failed = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_REPOINT_FAILED");
			expect(failed.length).toBeGreaterThan(0);
			expect(failed[0].cause?.message).toBe("hostile array");
			expect(await held.w.v()).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v2");
		});

		/**
		 * The order eager mode gives the members `k` and `s` when the first is written, the sibling path reloads, and the second is
		 * written, on the same fixture.
		 * @param {function(object): void} queue - Writes the first member on the node's `w`.
		 * @param {function(object): void} after - Writes the second.
		 * @returns {Promise<string[]>} The two keys in the order the node lists them.
		 */
		async function eagerOrder(queue, after) {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v2");
			const eager = await slothlet({ base: path.join(FIXTURE, "base"), mode: "eager", runtime, silent: true, diagnostics: true });
			try {
				await eager.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
				queue(eager.mnt.q.w);
				await eager.slothlet.api.reload("mnt.o");
				after(eager.mnt.q.w);
				return Object.keys(eager.mnt.q.w).filter((key) => key === "k" || key === "s");
			} finally {
				await eager.slothlet.shutdown();
			}
		}

		it("follows the successor when the load it was waiting on fails (reload mnt.o)", async () => {
			const held = await raceWithSuccessor(
				() => {},
				() => {},
				true
			);
			expect(await held.w.v()).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v2");
			held.w.fromHeld = 1;
			expect(api.mnt.q.w.fromHeld).toBe(1);
		});

		it("drops what was queued below a member the successor then reassigned (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x.z = "A";
				},
				(w) => {
					w.x = { n: "B" };
				}
			);
			expect({ ...api.mnt.q.w.x }).toEqual({ n: "B" });
		});

		it("keeps what the successor wrote below a member the queued change then reassigns (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x = { z: "A" };
				},
				(w) => {
					w.x.y = "B";
				}
			);
			expect({ ...api.mnt.q.w.x }).toEqual({ y: "B", z: "A" });
		});

		it("keeps an accessor the successor defined over the value queued before the reload (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.acc = "A";
				},
				(w) => {
					Object.defineProperty(w, "acc", { get: () => "B", configurable: true });
				}
			);
			expect(api.mnt.q.w.acc).toBe("B");
		});

		it("keeps the order the members were made in: the queued one before the successor's (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.k = "K";
				},
				(w) => {
					w.s = "S";
				}
			);
			const order = Object.keys(api.mnt.q.w).filter((key) => key === "k" || key === "s");
			expect(order).toEqual(["k", "s"]);
			expect(order).toEqual(
				await eagerOrder(
					(w) => {
						w.k = "K";
					},
					(w) => {
						w.s = "S";
					}
				)
			);
		});

		// #1518: taking an object-valued member off through the node ends the node held at it, so its order is not kept yet.
		it.fails("keeps the order of members that hold objects, and the node the successor holds at its member (reload mnt.o)", async () => {
			let heldS;
			await raceWithSuccessor(
				(w) => {
					w.k = { n: 1 };
				},
				(w) => {
					w.s = { m: 2 };
					heldS = w.s;
				}
			);
			const order = Object.keys(api.mnt.q.w).filter((key) => key === "k" || key === "s");
			expect(order).toEqual(["k", "s"]);
			expect(order).toEqual(
				await eagerOrder(
					(w) => {
						w.k = { n: 1 };
					},
					(w) => {
						w.s = { m: 2 };
					}
				)
			);
			// The reorder takes no node off: what was held at the member is what the member answers.
			expect(api.mnt.q.w.s).toBe(heldS);
			expect({ ...api.mnt.q.w.s }).toEqual({ m: 2 });
		});

		it("takes nothing off an object that is a proxy when it puts members in order (reload mnt.o)", async () => {
			delete globalThis[Symbol.for("slothlet.test.i1486.traps")];
			await raceWithSuccessor(
				(w) => {
					w.px.k = "K";
				},
				(w) => {
					w.px.s = "S";
				}
			);
			expect(globalThis[Symbol.for("slothlet.test.i1486.traps")].deletes).toBe(0);
			expect(api.mnt.q.w.px.s).toBe("S");
		});

		it("leaves a member held fixed where it is when it puts members in order (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x.k = "K";
				},
				(w) => {
					Object.defineProperty(w.x, "fixed", { value: 1, enumerable: true, configurable: false });
					w.x.s = "S";
				}
			);
			expect(api.mnt.q.w.x.fixed).toBe(1);
			expect(api.mnt.q.w.x.s).toBe("S");
		});

		it("leaves an object that takes no new member as it is when it puts members in order (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x.k = "K";
				},
				(w) => {
					w.x.s = "S";
					Object.preventExtensions(w.x);
				}
			);
			expect(api.mnt.q.w.x.s).toBe("S");
			expect(Object.isExtensible(api.mnt.q.w.x)).toBe(false);
		});

		/**
		 * One module starts the gated load, another writes below a carried member on the successor, and a write deny names one of
		 * them: the replayed write lands as the module that made it, whoever finishes the load.
		 * @param {string} starter - The module that starts the load, so finishes it.
		 * @param {string} writer - The module that writes on the successor.
		 * @param {string} denied - The module the write deny names.
		 * @returns {Promise<void>}
		 */
		async function modulesRace(starter, writer, denied) {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({
				base: path.join(FIXTURE, "base"),
				mode: "lazy",
				runtime,
				silent: true,
				diagnostics: true,
				permissions: {
					caller: { provenance: false },
					policy: "allow",
					rules: [
						// A module's own load is code the module runs: opened to every caller, as the permission suites with live loads do.
						{ caller: "**", target: "capability:code", effect: "allow" },
						// Both modules may write below the carried member; the one the deny names may not.
						{ caller: "a.**", target: "mnt.q.w.x.**:write", effect: "allow" },
						{ caller: "b.**", target: "mnt.q.w.x.**:write", effect: "allow" },
						{ caller: `${denied}.**`, target: "mnt.q.w.x.**:write", effect: "deny" }
					]
				}
			});
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.slothlet.api.add("a", path.join(HELD_ROOT, "a"), { id: "a" });
			await api.slothlet.api.add("b", path.join(HELD_ROOT, "b"), { id: "b" });
			await api.mnt;
			// The reference held to the node that is loading: the load it waits on ends when the gate opens.
			const held = api.mnt.q;
			await startGatedLoad(() => api[starter].start());
			api.mnt.q.w.x.z = "A";
			writeHeld("v2");
			await api.slothlet.api.reload("mnt.o");
			await api.mnt.q.w.v();
			await api[writer].write();
			delete globalThis[HELD_GATE];
			open();
			await settled(held.w);
		}

		it("lands a write module a made on the successor when module b, which a deny names, finishes the load (reload mnt.o)", async () => {
			await modulesRace("b", "a", "b");
			expect(api.mnt.q.w.x.y).toBe("B");
			expect(Object.keys(api.mnt.q.w.x)).toEqual(["a", "z", "y"]);
		});

		it("lands a write module b made on the successor when module a, which a deny names, finishes the load (reload mnt.o)", async () => {
			await modulesRace("a", "b", "a");
			expect(api.mnt.q.w.x.y).toBe("B");
			expect(Object.keys(api.mnt.q.w.x)).toEqual(["a", "z", "y"]);
		});

		it("refuses with a warning a queued write the successor's frozen member can no longer take (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x.z = "A";
				},
				(w) => {
					Object.freeze(w.x);
				}
			);
			// Lazy cannot keep plain order across the reload: the successor closes before the load it waited on ends.
			expect(Object.isFrozen(api.mnt.q.w.x)).toBe(true);
			expect(api.mnt.q.w.x.z).toBeUndefined();
			expect(api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED").length).toBeGreaterThan(0);
		});

		it("puts what the successor wrote two levels below a carried member on it, in order (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x.a = { b: { c: "A" } };
				},
				(w) => {
					w.x.a.b.d = "B";
				}
			);
			expect({ ...api.mnt.q.w.x.a.b }).toEqual({ c: "A", d: "B" });
		});

		it("puts what the successor wrote below a whole carried object on it (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x = { a: { b: { c: "A" } } };
				},
				(w) => {
					w.x.a.b.d = "B";
				}
			);
			expect({ ...api.mnt.q.w.x.a.b }).toEqual({ c: "A", d: "B" });
		});

		it("puts what the successor wrote three levels below a carried object on it (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.x = { a: { b: { c: { e: "A" } } } };
				},
				(w) => {
					w.x.a.b.c.d = "B";
				}
			);
			expect({ ...api.mnt.q.w.x.a.b.c }).toEqual({ e: "A", d: "B" });
		});

		it("puts a thousand writes the successor made below a carried object on it (reload mnt.o)", async () => {
			await raceWithSuccessor(
				(w) => {
					w.wide = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => ["k" + index, { z: 1 }]));
				},
				(w) => {
					for (let index = 0; index < 1000; index++) w.wide["k" + index].y = 1;
				}
			);
			const wide = api.mnt.q.w.wide;
			expect(Object.keys(wide).filter((key) => wide[key].y === 1)).toHaveLength(1000);
		});

		it("lands the successor's write on the object the caller assigned (reload mnt.o)", async () => {
			const assigned = { z: "A" };
			await raceWithSuccessor(
				(w) => {
					w.x = assigned;
				},
				(w) => {
					w.x.y = "B";
				}
			);
			expect(assigned.y).toBe("B");
			expect(Object.keys(assigned)).toEqual(["z", "y"]);
		});

		it("lands the successor's write on a cyclic object through its own cycle (reload mnt.o)", async () => {
			const cyclic = {};
			cyclic.self = cyclic;
			await raceWithSuccessor(
				(w) => {
					w.x = cyclic;
				},
				(w) => {
					w.x.y = "B";
				}
			);
			expect(cyclic.y).toBe("B");
			expect(api.mnt.q.w.x.self.y).toBe("B");
		});

		it("follows the successor for a node loading below a loaded node while its path reloads (reload mnt.o)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			// `r` loads first; `r.deep` is the node still loading when the sibling reloads.
			await api.mnt.r.plain();
			const held = api.mnt.r;
			await startGatedLoad(() => held.deep.w);
			held.deep.w.queued = 7;
			writeHeld("v2");
			// The reload waits for the loads in flight, so it is started now and awaited once the gate is open.
			const reloaded = api.slothlet.api.reload("mnt.o");
			delete globalThis[HELD_GATE];
			open();
			await reloaded;
			await held.deep.w;
			// The change queued on the node still loading replayed on it, and is seen through both.
			expect(api.mnt.r.deep.w.queued).toBe(7);
			// The successor loaded from its file and kept the file's members beside the carried write: it is no plain object put there.
			expect(typeof api.mnt.r.deep.w.v).toBe("function");
			expect(await api.mnt.r.deep.w.v()).toBe("v2");
			expect(Object.keys(api.mnt.r.deep.w)).toEqual(expect.arrayContaining(["v", "queued"]));
			expect(await held.deep.w.v()).toBe("v2");
			held.deep.w.fromHeld = 1;
			expect(api.mnt.r.deep.w.fromHeld).toBe(1);
		});
	}
);

afterAll(() => {
	rmSync(HELD_ROOT, { recursive: true, force: true });
});
