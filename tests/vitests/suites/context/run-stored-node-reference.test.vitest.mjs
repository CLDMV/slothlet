/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-node-reference.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:13:16-08:00 (1797721996)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a run stores under a key, at the root or below it, a view of the node or the node itself, is a
 * reference to that node inside the run, as it is in plain JS: the key and the node's own path read the same value and
 * the same changes, a change made through either stays in the run, and a change made through the key is judged at the
 * node's path (#1567, #1577, #1580). A value the run puts at the node's path later replaces the node there only: a
 * key that stored the node keeps it, with the writes made through the key, and the new value reads none of them. A node
 * of another instance is stored as any other value is, so a write through it reaches that instance. Once the run ends
 * the instance is as it was.
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_stored_node_reference/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");
const START = stateOf(makeValues());

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/**
 * A plain-JS twin of the fixture's values, laid out as the api holds them: the answer a run's view has to give.
 * @returns {object} The twin.
 */
function plain() {
	const made = makeValues();
	return { data: { box: made.box }, twin: { a: made.a }, writer: {} };
}

/**
 * Permissions with one deny for a caller.
 * @param {string} caller - The caller pattern.
 * @param {string} target - The target pattern.
 * @returns {object} The permissions config.
 */
function denying(caller, target) {
	return { mode: "on", policy: "allow", rules: [{ caller, target, effect: "deny" }] };
}

describe.each(CONFIGS)("a node stored under a key in a run is a reference to it — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture, with every folder loaded, so a lazy instance answers as an eager one does.
	 * @param {object} [extra] - More config.
	 * @returns {Promise<object>} The api.
	 */
	async function load(extra = {}) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...extra });
		await api.data.raw();
		await api.twin.raw();
		await api.writer.ready();
		return api;
	}

	/**
	 * Check that the instance is as it started.
	 * @returns {Promise<void>}
	 */
	async function unchanged() {
		expect(await api.data.raw()).toBe(START.box);
		expect(await api.twin.raw()).toBe(START.a);
	}

	describe("in a run opened inside a run", () => {
		it("a write below a node stored under the inner run's own key stays in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, () =>
				api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					w.x.inner.n = 5;
					return w.x.inner.n;
				})
			);
			expect(seen).toBe(5);
			await unchanged();
		});

		it("a definition below a node stored under the inner run's own key stays in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, () =>
				api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					Object.defineProperty(w.x.inner, "added", { value: 7, enumerable: true, configurable: true, writable: true });
					return w.x.inner.added;
				})
			);
			expect(seen).toBe(7);
			await unchanged();
		});

		it("a removal below a node stored under the inner run's own key stays in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, () =>
				api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					delete w.x.inner.n;
					return "n" in w.x.inner;
				})
			);
			expect(seen).toBe(false);
			await unchanged();
		});
	});

	describe("keys below the root", () => {
		it("a write below a node stored under a key of a node stays in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.data.y = v.data.box;
				v.data.y.inner.n = 5;
				return v.data.y.inner.n;
			});
			expect(seen).toBe(5);
			await unchanged();
		});

		it("a removal below a node stored under a key of a node stays in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.data.y = v.data.box;
				delete v.data.y.inner.n;
				return "n" in v.data.y.inner;
			});
			expect(seen).toBe(false);
			await unchanged();
		});

		it("a module handed the stored key writes below it in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (v) => {
				v.data.y = v.data.box;
				return api.writer.put(v.data.y);
			});
			expect(seen).toBe(5);
			await unchanged();
		});

		it("a write below a node stored under a key of an object the run made stays in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.ns = {};
				v.ns.y = v.data.box;
				v.ns.y.inner.n = 5;
				return v.ns.y.inner.n;
			});
			expect(seen).toBe(5);
			await unchanged();
		});
	});

	describe("the stored key and the node's own path are the same node in the run", () => {
		it("a key of a node holding the node is the node", async () => {
			await load();
			const same = await api.slothlet.context.run.self({}, (v) => {
				v.data.holder = v.data.box;
				return v.data.holder === v.data.box;
			});
			expect(same).toBe(true);
			await unchanged();
		});

		it("a write below the stored key reads back through the node's own path", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				v.x.inner.n = 5;
				return v.data.box.inner.n;
			});
			expect(seen).toBe(5);
			await unchanged();
		});

		it("a write through the node's own path reads back through the stored key", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				v.data.box.inner.n = 5;
				return v.x.inner.n;
			});
			expect(seen).toBe(5);
			await unchanged();
		});

		it("a member added on the stored key reads back through the node's own path", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				v.x.top = 3;
				return v.data.box.top;
			});
			expect(seen).toBe(3);
			await unchanged();
		});

		it("a key stored after a write to the node reads the write", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.data.box.inner.n = 9;
				v.data.holder = v.data.box;
				return v.data.holder.inner.n;
			});
			expect(seen).toBe(9);
			await unchanged();
		});

		it("a key of another node holding a stored key is the same node", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.data.a = v.data.box;
				v.writer.b = v.data.a;
				v.writer.b.inner.n = 5;
				return [v.data.a.inner.n, v.data.box.inner.n, v.writer.b === v.data.box];
			});
			expect(seen).toEqual([5, 5, true]);
			await unchanged();
		});
	});

	describe("a value that replaces the node at its path", () => {
		/**
		 * Run the steps in a run and on the plain-JS twin.
		 * @param {function(object): *} steps - The steps.
		 * @returns {Promise<Array<*>>} The run's answer and the twin's.
		 */
		async function both(steps) {
			return [await api.slothlet.context.run.self({}, steps), steps(plain())];
		}

		it("a key that stored the node keeps answering as it, with the writes made through the key", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.x = v.data.box;
				v.x.inner.n = 5;
				v.data.box = { inner: { n: 42 } };
				return [v.x.inner.n, v.data.box.inner.n];
			});
			expect(twin).toEqual([5, 42]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("the new value reads none of the writes made below the path before", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.data.box.inner.n = 5;
				v.data.box = { inner: { n: 42 } };
				return v.data.box.inner.n;
			});
			expect(twin).toBe(42);
			expect(seen).toBe(twin);
			await unchanged();
		});

		it("the new value holds none of the members added at the path before", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.data.box.top = 3;
				v.data.box = { inner: { n: 42 } };
				return ["top" in v.data.box, v.data.box.top];
			});
			expect(twin).toEqual([false, undefined]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("a write through the key after the replace reaches the old node, not the new value", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.x = v.data.box;
				v.data.box = { inner: { n: 42 } };
				v.x.inner.n = 7;
				return [v.x.inner.n, v.data.box.inner.n];
			});
			expect(twin).toEqual([7, 42]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("a key keeps the node when the run replaces a node above it", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.x = v.data.box;
				v.x.inner.n = 5;
				v.data = { box: { inner: { n: 42 } } };
				return [v.x.inner.n, v.data.box.inner.n];
			});
			expect(twin).toEqual([5, 42]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("two keys that stored the node are the same node after the replace", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.x = v.data.box;
				v.y = v.data.box;
				v.x.inner.n = 5;
				v.data.box = { inner: { n: 42 } };
				v.y.inner.n += 1;
				return [v.x.inner.n, v.y.inner.n, v.x === v.y];
			});
			expect(twin).toEqual([6, 6, true]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("another key keeps the node once the first key that stored it is replaced", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.x = v.data.box;
				v.data.y = v.data.box;
				v.x.inner.n = 5;
				v.data.box = { inner: { n: 42 } };
				v.x = 0;
				return [v.data.y.inner.n, v.x];
			});
			expect(twin).toEqual([5, 0]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("the node stored back at its path reads the writes made through the key", async () => {
			await load();
			const [seen, twin] = await both((v) => {
				v.x = v.data.box;
				v.x.inner.n = 5;
				v.data.box = { inner: { n: 42 } };
				v.data.box.inner.n = 43;
				v.data.box = v.x;
				return [v.data.box.inner.n, v.data.box === v.x];
			});
			expect(twin).toEqual([5, true]);
			expect(seen).toEqual(twin);
			await unchanged();
		});

		it("a key of a run opened inside a run keeps the node after that run replaces it", async () => {
			await load();
			const steps = (w) => {
				w.x = w.data.box;
				w.x.inner.n = 5;
				w.data.box = { inner: { n: 42 } };
				return [w.x.inner.n, w.data.box.inner.n];
			};
			const seen = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, steps));
			const twin = steps(plain());
			expect(twin).toEqual([5, 42]);
			expect(seen).toEqual(twin);
			await unchanged();
		});
	});

	describe("a node of another instance stored in a run", () => {
		let other;

		afterEach(async () => {
			if (other?.slothlet?.shutdown) await other.slothlet.shutdown();
			other = null;
		});

		/**
		 * Load a second instance of the fixture.
		 * @returns {Promise<object>} Its api.
		 */
		async function loadOther() {
			other = await slothlet({ base: BASE, mode, runtime, silent: true });
			await other.data.raw();
			return other;
		}

		it("a write below it through the run's own key reaches that instance", async () => {
			await load();
			await loadOther();
			const steps = (v, box) => {
				v.y = box;
				v.y.inner.n = 5;
				return v.y.inner.n;
			};
			const seen = await api.slothlet.context.run.self({}, (v) => steps(v, other.data.box));
			const peer = plain();
			const twin = steps(plain(), peer.data.box);
			expect(twin).toBe(5);
			expect(seen).toBe(twin);
			expect(await other.data.raw()).toBe(JSON.stringify(peer.data.box));
			await unchanged();
		});

		it("under a key of a node it is the node itself, and a write below it reaches that instance", async () => {
			await load();
			await loadOther();
			const steps = (v, box) => {
				v.data.y = box;
				v.data.y.inner.n = 6;
				return [v.data.y.inner.n, v.data.y === box];
			};
			const seen = await api.slothlet.context.run.self({}, (v) => steps(v, other.data.box));
			const peer = plain();
			const twin = steps(plain(), peer.data.box);
			expect(twin).toEqual([6, true]);
			expect(seen).toEqual(twin);
			expect(await other.data.raw()).toBe(JSON.stringify(peer.data.box));
			await unchanged();
		});

		it("under a key of an object the run made it is the node itself, and a write below it reaches that instance", async () => {
			await load();
			await loadOther();
			const steps = (v, box) => {
				v.ns = {};
				v.ns.y = box;
				v.ns.y.inner.n = 7;
				return [v.ns.y.inner.n, v.ns.y === box];
			};
			const seen = await api.slothlet.context.run.self({}, (v) => steps(v, other.data.box));
			const peer = plain();
			const twin = steps(plain(), peer.data.box);
			expect(twin).toEqual([7, true]);
			expect(seen).toEqual(twin);
			expect(await other.data.raw()).toBe(JSON.stringify(peer.data.box));
			await unchanged();
		});
	});

	describe("a node stored as itself", () => {
		it("a node read from the api and stored under the run's own key is the node", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.saved = v.twin.a;
				v.saved.store = 5;
				return [v.twin.a.store, v.saved === v.twin.a];
			});
			expect(seen).toEqual([5, true]);
			await unchanged();
		});

		it("a write through the node's own path reads back through the key that holds it", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.saved = v.twin.a;
				v.twin.a.store = 5;
				return v.saved.store;
			});
			expect(seen).toBe(5);
			await unchanged();
		});

		it("a node handed back from a call and stored under a key of an object the run made keeps its writes in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (v) => {
				v.box = {};
				v.box.saved = await api.twin.a;
				v.box.saved.store = 9;
				v.box.saved.inner.n = 9;
				return [v.box.saved.store, v.box.saved.inner.n];
			});
			expect(seen).toEqual([9, 9]);
			await unchanged();
		});

		it("a node's view stored under a key of an object the run made keeps its writes in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.box = {};
				v.box.saved = v.twin.a;
				v.box.saved.store = 9;
				v.box.saved.inner.n = 9;
				return [v.box.saved.store, v.box.saved.inner.n, v.twin.a.store];
			});
			expect(seen).toEqual([9, 9, 9]);
			await unchanged();
		});

		it("a node handed back from a call and stored under the run's own key keeps its writes in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (v) => {
				v.saved = await api.twin.a;
				v.saved.store = 9;
				v.saved.inner.n = 9;
				return [v.saved.store, v.saved.inner.n];
			});
			expect(seen).toEqual([9, 9]);
			await unchanged();
		});

		it("a node handed back from a call and stored under a key of a node keeps its writes in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (v) => {
				v.data.saved = await api.twin.a;
				v.data.saved.store = 9;
				v.data.saved.inner.n = 9;
				return [v.data.saved.store, v.data.saved.inner.n];
			});
			expect(seen).toEqual([9, 9]);
			await unchanged();
		});
	});

	describe("a change through the stored key is judged at the node's path", () => {
		it("a module refused writes below a node is refused them through a key it stored the node under", async () => {
			await load({ permissions: denying("writer.**", "data.**:write") });
			const seen = await api.writer.store();
			expect(seen.direct).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			await unchanged();
		});

		it("a module refused reads below a node is refused them through a key it stored the node under", async () => {
			await load({ permissions: denying("writer.**", "data.**:read") });
			const seen = await api.writer.read();
			expect(seen.direct).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		});

		it("a module refused writes below a node is refused them through a key the host's run stored the node under", async () => {
			await load({ permissions: denying("writer.**", "data.**:write") });
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				return api.writer.poke(v);
			});
			expect(seen.direct).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			await unchanged();
		});

		it("a module refused reads below a node is refused them through a key the host's run stored the node under", async () => {
			await load({ permissions: denying("writer.**", "data.**:read") });
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				return api.writer.peek(v);
			});
			expect(seen.direct).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		});

		it("a module refused writes below a node is refused them through a key that holds the node after the run replaced it", async () => {
			await load({ permissions: denying("writer.**", "data.**:write") });
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				v.data.box = { inner: { n: 42 } };
				return api.writer.touch(v);
			});
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.removed).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			await unchanged();
		});

		it("a module refused writes below a node is refused them through a key that holds the node after the run removed it", async () => {
			await load({ permissions: denying("writer.**", "data.**:write") });
			const seen = await api.slothlet.context.run.self({}, (v) => {
				v.x = v.data.box;
				delete v.data.box;
				return api.writer.touch(v);
			});
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.removed).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			await unchanged();
		});

		it("a module refused writes on a node it stored as itself is refused the write and the removal", async () => {
			await load({ permissions: denying("writer.**", "twin.**:write") });
			const seen = await api.writer.twin();
			expect(seen.direct).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.removed).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.called).toEqual({ ok: true, value: true });
			await unchanged();
		});

		it("a module refused a method's call on a node it stored as itself is refused the call through the key", async () => {
			await load({ permissions: denying("writer.**", "twin.a.who:call") });
			const seen = await api.writer.twin();
			expect(seen.called).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		});

		it("a mounted module handed a node and refused writes on it is refused them through a key it stored the node under", async () => {
			await load({ permissions: denying("ext.**", "twin.**:write") });
			await api.slothlet.api.add("ext", EXT);
			await api.ext.ready();
			const seen = await api.ext.hold(api.twin.a);
			expect(seen.direct).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			expect(seen.stored).toEqual({ ok: false, code: "PERMISSION_DENIED" });
			await unchanged();
		});

		it("a refused call through a node's view stored under a key of an object the run made leaves no other rejection", async () => {
			await load({ permissions: denying("writer.**", "twin.a.who:call") });
			const stray = [];
			const onStray = (reason) => stray.push(reason?.code ?? String(reason));
			process.on("unhandledRejection", onStray);
			try {
				const seen = await api.writer.boxed();
				expect(seen).toEqual({ ok: false, code: "PERMISSION_DENIED" });
				// Let any rejection nobody handled be reported before the check: two turns of the event loop.
				await new Promise((resolve) => setImmediate(resolve));
				await new Promise((resolve) => setImmediate(resolve));
			} finally {
				process.off("unhandledRejection", onStray);
			}
			expect(stray).toEqual([]);
		});
	});
});
