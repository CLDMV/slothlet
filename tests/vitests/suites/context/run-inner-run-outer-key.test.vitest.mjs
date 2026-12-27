/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-inner-run-outer-key.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:33:38-08:00 (1798407218)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run inside a run gives the OUTER run's own object a second key (`inner.u = inner.t`), and the second
 * key reads the object whole, as plain JavaScript reads it (#2241, #2242): whatever the outer run made or stored — an
 * object, an array, a function with members, a class instance, a node of the instance — under a rename, in a module's
 * code, three runs deep, and a write through the old name shows at the new one.
 *
 * @description
 * The second key is held by no run above the one that made it, so it reads the run's own view of the object: the view
 * the run's own read of it handed out, stacked on the run above's view of it. What an outer run wrote, defined or
 * deleted through the node reads the same through the key as through the path (#2241, #2242). What an inner run kept
 * stays in it: once it ends, the outer run reads its stored key as it was, through a write, a define or a delete the
 * inner run made.
 * @module tests/vitests/suites/context/run-inner-run-outer-key
 */

import { describe, it, expect, afterEach } from "vitest";
import path, { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PERMISSIONS = [
	["off", undefined],
	["on", { mode: "on", policy: "allow", rules: [] }]
];

/** A class whose instance the outer run makes, with own data members and a method. */
class Thing {
	constructor() {
		this.store = 1;
		this.inner = { n: 1 };
	}
	who() {
		return this;
	}
}

describe.each(CONFIGS.flatMap(({ mode, runtime }) => PERMISSIONS.map(([label, permissions]) => ({ mode, runtime, label, permissions }))))(
	"a second key an inner run gives the outer run's own object reads whole — $mode / $runtime / permissions $label",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture, with every folder loaded, so a lazy instance answers as an eager one does.
		 * @returns {Promise<void>}
		 */
		const load = async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.data.raw();
			await api.twin.raw();
			await api.writer.ready();
		};

		/**
		 * Open the outer run, make `t` there, open the inner run and answer what `body` reads in it.
		 * @param {function(object): *} make - Makes the outer run's own object on the outer `self`.
		 * @param {function(object): *} body - What the inner run answers, on the inner `self`.
		 * @returns {Promise<*>} What the inner run answered.
		 */
		const through = async (make, body) =>
			api.slothlet.context.run.self({}, (outer) => {
				make(outer);
				return api.slothlet.context.run.self({}, body);
			});

		it("an object the outer run made reads whole at the second key", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = { n: 1, inner: { n: 1 } };
				},
				(inner) => {
					inner.u = inner.t;
					return [inner.t.n, inner.u.n, inner.u.inner?.n, JSON.stringify(inner.u)];
				}
			);
			expect(seen).toEqual([1, 1, 1, '{"n":1,"inner":{"n":1}}']);
		});

		it("an array the outer run made reads whole at the second key", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = [1, { n: 1 }];
				},
				(inner) => {
					inner.u = inner.t;
					return [inner.u.length, inner.u[0], inner.u[1]?.n, JSON.stringify(inner.u)];
				}
			);
			expect(seen).toEqual([2, 1, 1, '[1,{"n":1}]']);
		});

		it("a function with members the outer run made reads whole at the second key", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = Object.assign(() => 7, { n: 1 });
				},
				(inner) => {
					inner.u = inner.t;
					return [inner.u.n, inner.u()];
				}
			);
			expect(seen).toEqual([1, 7]);
		});

		it("a class instance the outer run made reads whole at the second key", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = new Thing();
				},
				(inner) => {
					inner.u = inner.t;
					return [inner.u.store, inner.u.inner?.n, typeof inner.u.who];
				}
			);
			expect(seen).toEqual([1, 1, "function"]);
		});

		it("a node of the instance reads whole at the second key", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = outer.data.box;
				},
				(inner) => {
					inner.u = inner.t;
					return [inner.u.inner?.n, inner.t.inner?.n, JSON.stringify(inner.u)];
				}
			);
			expect(seen).toEqual([1, 1, '{"inner":{"n":1}}']);
		});

		it("a rename keeps the second key reading whole", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = { n: 1, inner: { n: 1 } };
				},
				(inner) => {
					inner.u = inner.t;
					delete inner.t;
					return [inner.u.n, inner.u.inner?.n, JSON.stringify(inner.u)];
				}
			);
			expect(seen).toEqual([1, 1, '{"n":1,"inner":{"n":1}}']);
		});

		it("a write through the old name shows at the new one", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = { n: 1, inner: { n: 1 } };
				},
				(inner) => {
					inner.u = inner.t;
					inner.t.added = 8;
					return inner.u.added;
				}
			);
			expect(seen).toBe(8);
		});

		it("the same store in a module's code reads whole", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = { n: 1, inner: { n: 1 } };
				},
				(inner) => api.pair.store(inner.t)
			);
			expect(seen).toEqual([1, '{"n":1,"inner":{"n":1}}']);
		});

		it("three runs deep the second key still reads whole", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (outer) => {
				outer.t = { n: 1, inner: { n: 1 } };
				return api.slothlet.context.run.self({}, () =>
					api.slothlet.context.run.self({}, (deep) => {
						deep.u = deep.t;
						return [deep.u.n, deep.u.inner?.n, JSON.stringify(deep.u)];
					})
				);
			});
			expect(seen).toEqual([1, 1, '{"n":1,"inner":{"n":1}}']);
		});

		it("a node the outer run wrote to reads its writes at the inner run's second key (#2241)", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.data.box.inner.n = 9;
					outer.data.box.top = 7;
				},
				(inner) => {
					inner.x = inner.data.box;
					return [inner.x.inner.n, inner.data.box.inner.n, inner.x.top];
				}
			);
			expect(seen).toEqual([9, 9, 7]);
		});

		it("a write the inner run makes by path reads at the outer run's stored key (#2242)", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.x = outer.data.box;
				},
				(inner) => {
					inner.data.box.inner.n = 9;
					return [inner.x.inner.n, inner.data.box.inner.n];
				}
			);
			expect(seen).toEqual([9, 9]);
		});

		it("the writes of both rows stay in the runs", async () => {
			await load();
			await through(
				(outer) => {
					outer.data.box.inner.n = 9;
					outer.data.box.top = 7;
				},
				(inner) => {
					inner.x = inner.data.box;
					inner.data.box.inner.n = 9;
					return inner.x.top;
				}
			);
			expect(await api.data.raw()).toBe('{"inner":{"n":1}}');
		});

		it("after the inner run ends the outer run reads its stored key without the inner run's write", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				outer.x = outer.data.box;
				const inside = await api.slothlet.context.run.self({}, (inner) => {
					inner.data.box.inner.n = 9;
					return inner.x.inner.n;
				});
				return [inside, outer.x.inner.n];
			});
			expect(seen).toEqual([9, 1]);
		});

		it("after the inner run ends the outer run reads its stored key without the inner run's define", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				outer.x = outer.data.box;
				const inside = await api.slothlet.context.run.self({}, (inner) => {
					inner.data.box.added = 8;
					return inner.x.added;
				});
				return [inside, outer.x.added];
			});
			expect(seen).toEqual([8, undefined]);
		});

		it("after the inner run ends the outer run reads its stored key without the inner run's delete", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				outer.x = outer.data.box;
				const inside = await api.slothlet.context.run.self({}, (inner) => {
					delete inner.data.box.inner;
					return inner.x.inner;
				});
				return [inside, outer.x.inner?.n];
			});
			expect(seen).toEqual([undefined, 1]);
		});

		it("an inner run's write through its second key reads its own write (an array)", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.t = [1, { n: 1 }];
				},
				(inner) => {
					inner.u = inner.t;
					inner.u[0] = 6;
					return [inner.t[0], inner.u[0]];
				}
			);
			// As in plain JavaScript, 6 and 6: the write the inner run made through the key is its own to read. What the outer
			// run's own array holds afterwards is not asserted here (#1970).
			expect(seen).toEqual([6, 6]);
		});

		it("an inner run's write through its second key stays in the inner run (a function)", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				outer.t = Object.assign(() => 7, { n: 1 });
				const inside = await api.slothlet.context.run.self({}, (inner) => {
					inner.u = inner.t;
					inner.u.added = 8;
					return inner.u.added;
				});
				return [inside, outer.t.added];
			});
			// 8 in the inner run and nothing on the outer run's own function: the write stays in the inner run. What the
			// function reads at the inner run's second key is not asserted here (#1970, #2027, #2028).
			expect(seen).toEqual([8, undefined]);
		});

		it("a write below a path the outer run deleted does not bring the path back (a class instance)", async () => {
			await load();
			const seen = await through(
				(outer) => {
					outer.x = outer.data.inst;
					delete outer.data.inst;
				},
				(inner) => {
					inner.x.inner.n = 5;
					return ["inst" in inner.data, inner.data.inst === undefined];
				}
			);
			// The path is gone: the outer run deleted it, and the inner run's write below it does not bring it back.
			expect(seen).toEqual([false, true]);
		});
	}
);
