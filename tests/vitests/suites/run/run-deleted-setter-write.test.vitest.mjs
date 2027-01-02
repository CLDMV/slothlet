/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-deleted-setter-write.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T20:08:47-08:00 (1797998927)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write in a run is decided by the accessor the module's object holds now, not by one it deleted or
 * replaced (#1823).
 *
 * @description
 * Fixture `api_test_1823_deleted_setter`: the `data` module exports objects whose accessors its file deletes or
 * replaces while it loads, and two whose accessors are still there when the api is built and its `setup()` deletes or
 * replaces on a call into the file.
 *
 * Inside a run, a write through the run's view of such an object is decided as the same write on a plain-JS twin of the
 * module's values decides it: where the module's object holds no accessor anymore, the write is a plain data write and
 * no setter runs — the module's store keeps its value, and the write stays in the run; where the module replaced the
 * accessor, the setter its object holds now runs, not the one the node took at the build. After the run the instance
 * holds what the twin holds: a data write made in the run stays in the run, and a setter's own write to the module's
 * value is the module's, as the same write on the twin leaves it.
 *
 * Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/run/run-deleted-setter-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf, takeDown } from "../../../../api_tests/api_test_1823_deleted_setter/lib/values.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1823_deleted_setter");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The permission modes the rows run: no permissions key, the system off, on under a writer deny, and disabled. */
const PERMISSION_MODES = [
	["none", null],
	["off", { mode: "off" }],
	["on", { policy: "allow", rules: [{ caller: "**", target: "**:write", effect: "deny" }] }],
	["disabled", { mode: "disabled" }]
];

/**
 * Run `src` on a plain-JS twin of the module's values.
 * @param {string} src - The expression.
 * @param {object} values - The twin.
 * @returns {*} Its value.
 */
function plain(src, values) {
	return new Function("self", `return (${src});`)({ data: values });
}

/**
 * The twin a write is judged on, with the module's own teardown applied to the late members when the module's
 * `setup()` made it: the accessor the call deleted is gone, and the one it replaced is the second setter.
 * @param {boolean} tornDown - Whether the module's `setup()` ran.
 * @returns {object} The twin.
 */
function twin(tornDown) {
	const values = makeValues();
	if (tornDown) takeDown(values);
	return values;
}

describe.each(CONFIGS)(
	"a write in a run is decided by the accessor the module's object holds now — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
			// The member objects are read and awaited once so a lazy node is loaded before the run: the rows are about
			// the write the run decides, not about when a lazy node loads or what a read of one not loaded yet answers.
			await api.data.del.store;
			await api.data.late.store;
			await api.data.replaced.store;
			await api.data.lateReplaced.store;
			return api;
		}

		/**
		 * Run `fn` with the run's view of the api, as the host's code in a run gets it.
		 * @param {function(object): *} fn - The code to run there.
		 * @returns {Promise<*>} What it returned.
		 */
		function inRun(fn) {
			return api.slothlet.context.run.self({}, fn);
		}

		it("an accessor the module's file deleted while it loads no longer decides a write in the run", async () => {
			await load();
			const seen = await inRun((view) => {
				view.data.del.gone = 5;
				return [view.data.del.gone, view.data.del.store];
			});
			// The twin's write is a plain data one: it lands on the object, and the reads the write answers read it there.
			const written = twin(false);
			written.del.gone = 5;
			expect(seen).toEqual(plain("[self.data.del.gone, self.data.del.store]", written));
			// The write stays in the run: the instance holds the object as the module's file left it.
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("an accessor the module deleted on a call before the run no longer decides a write in the run", async () => {
			await load();
			await api.data.setup();
			const seen = await inRun((view) => {
				view.data.late.gone = 5;
				return [view.data.late.gone, view.data.late.store];
			});
			const written = twin(true);
			written.late.gone = 5;
			expect(seen).toEqual(plain("[self.data.late.gone, self.data.late.store]", written));
			// The write stays in the run: the instance holds the object as the module's teardown left it.
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("an accessor the module deletes on a call inside the run no longer decides a write in the run", async () => {
			await load();
			const seen = await inRun((view) => {
				view.data.setup();
				view.data.late.gone = 5;
				return [view.data.late.gone, view.data.late.store];
			});
			const written = twin(true);
			written.late.gone = 5;
			expect(seen).toEqual(plain("[self.data.late.gone, self.data.late.store]", written));
			// The write stays in the run: the instance holds the object as the module's teardown left it.
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("an accessor the module's file replaced while it loads is decided by the setter it holds now", async () => {
			await load();
			const seen = await inRun((view) => {
				view.data.replaced.moved = 5;
				return view.data.replaced.store;
			});
			const written = twin(false);
			// The twin's write runs the second setter, which stores the value on the object it closes over.
			written.replaced.moved = 5;
			expect(seen).toEqual(plain("self.data.replaced.store", written));
			// The setter the module's object holds now is the module's own: its write to the value is the module's, as the
			// same write on the twin leaves it.
			expect(await api.data.raw()).toEqual(stateOf(written));
		});

		it("an accessor the module replaces on a call inside the run is decided by the setter it holds now", async () => {
			await load();
			await inRun((view) => {
				view.data.setup();
				view.data.lateReplaced.moved = 5;
			});
			const written = twin(true);
			written.lateReplaced.moved = 5;
			// The setter the module's object holds now is the module's own: its write to the value is the module's, as the
			// same write on the twin leaves it. The run's view of the member itself is not read here: the run reads its
			// node as of the run's start once the instance has changed in the run, and the setter's write to the module's
			// own object is a write the module made, not one the run made.
			expect(await api.data.raw()).toEqual(stateOf(written));
		});
	}
);

/** The nested-run configs: each of the four runtimes under each of the four permission modes. */
const NESTED_CONFIGS = CONFIGS.flatMap(({ mode, runtime }) =>
	PERMISSION_MODES.map(([permission, settings]) => ({ mode, runtime, permission, settings }))
);

describe.each(NESTED_CONFIGS)(
	"a nested run decides a write by the accessor the module's object holds now — $mode / $runtime / permissions $permission",
	({ mode, runtime, settings }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({
				base: path.join(FIXTURE, "api"),
				mode,
				runtime,
				silent: true,
				...(settings ? { permissions: settings } : {})
			});
			await api.data.del.store;
			await api.data.late.store;
			await api.data.replaced.store;
			await api.data.lateReplaced.store;
			await api.data.ga.store;
			await api.data.lateGa.store;
			await api.data.keep.store;
			await api.folder.inner;
			return api;
		}

		/**
		 * Run `fn` in a run nested `depth` runs deep — depth 1 is the outermost run.
		 * @param {number} depth - How many runs deep to nest.
		 * @param {function(object): *} fn - The code to run in the innermost run.
		 * @returns {Promise<*>} What the innermost run returned.
		 */
		function nested(depth, fn) {
			if (depth <= 1) return api.slothlet.context.run.self({}, fn);
			return api.slothlet.context.run.self({}, () => nested(depth - 1, fn));
		}

		it("a get-and-set accessor the module's file deleted while it loads no longer decides a write two runs deep", async () => {
			await load();
			const seen = await nested(2, (view) => {
				view.data.ga.acc = 5;
				return [view.data.ga.acc, view.data.ga.store];
			});
			const written = twin(false);
			written.ga.acc = 5;
			expect(seen).toEqual(plain("[self.data.ga.acc, self.data.ga.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a setter-only member the module deleted on a call before the run no longer decides a write two runs deep", async () => {
			await load();
			await api.data.setup();
			const seen = await nested(2, (view) => {
				view.data.late.gone = 5;
				return [view.data.late.gone, view.data.late.store];
			});
			const written = twin(true);
			written.late.gone = 5;
			expect(seen).toEqual(plain("[self.data.late.gone, self.data.late.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a get-and-set accessor the module deletes in the outer run no longer decides a write in the run inside it", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (view) =>
				api.slothlet.context.run.self({}, (inner) => {
					view.data.setup();
					inner.data.lateGa.acc = 5;
					return [inner.data.lateGa.acc, inner.data.lateGa.store];
				})
			);
			const written = twin(true);
			written.lateGa.acc = 5;
			expect(seen).toEqual(plain("[self.data.lateGa.acc, self.data.lateGa.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a get-and-set accessor the module deletes in the inner run no longer decides a write after the delete", async () => {
			await load();
			const seen = await nested(2, (view) => {
				view.data.setup();
				view.data.lateGa.acc = 5;
				return [view.data.lateGa.acc, view.data.lateGa.store];
			});
			const written = twin(true);
			written.lateGa.acc = 5;
			expect(seen).toEqual(plain("[self.data.lateGa.acc, self.data.lateGa.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a get-and-set accessor the module's file deleted while it loads no longer decides a write three runs deep", async () => {
			await load();
			const seen = await nested(3, (view) => {
				view.data.ga.acc = 5;
				return [view.data.ga.acc, view.data.ga.store];
			});
			const written = twin(false);
			written.ga.acc = 5;
			expect(seen).toEqual(plain("[self.data.ga.acc, self.data.ga.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a get-and-set accessor the module deletes in the outermost run no longer decides a write three runs deep", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (outer) =>
				api.slothlet.context.run.self({}, () =>
					api.slothlet.context.run.self({}, (inner) => {
						outer.data.setup();
						inner.data.lateGa.acc = 5;
						return [inner.data.lateGa.acc, inner.data.lateGa.store];
					})
				)
			);
			const written = twin(true);
			written.lateGa.acc = 5;
			expect(seen).toEqual(plain("[self.data.lateGa.acc, self.data.lateGa.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a get-and-set accessor the module deletes in the middle run no longer decides a write three runs deep", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, () =>
				api.slothlet.context.run.self({}, (middle) =>
					api.slothlet.context.run.self({}, (inner) => {
						middle.data.setup();
						inner.data.lateGa.acc = 5;
						return [inner.data.lateGa.acc, inner.data.lateGa.store];
					})
				)
			);
			const written = twin(true);
			written.lateGa.acc = 5;
			expect(seen).toEqual(plain("[self.data.lateGa.acc, self.data.lateGa.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a get-and-set accessor the module deletes in the innermost run no longer decides a write after the delete", async () => {
			await load();
			const seen = await nested(3, (view) => {
				view.data.setup();
				view.data.lateGa.acc = 5;
				return [view.data.lateGa.acc, view.data.lateGa.store];
			});
			const written = twin(true);
			written.lateGa.acc = 5;
			expect(seen).toEqual(plain("[self.data.lateGa.acc, self.data.lateGa.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});
	}
);

describe.each(CONFIGS)(
	"a define at runtime that copies an adopted accessor makes a write follow the accessor the module's object holds now — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
			await api.data.del.store;
			await api.data.late.store;
			await api.data.replaced.store;
			await api.data.lateReplaced.store;
			await api.data.ga.store;
			await api.data.lateGa.store;
			await api.data.keep.store;
			await api.folder.inner;
			return api;
		}

		/**
		 * The twin's answer to the same define-and-write on the module's values.
		 * @returns {object} The twin's state.
		 */
		function twinCopy() {
			const written = twin(false);
			Object.defineProperty(written, "zz", Object.getOwnPropertyDescriptor(written.keep, "acc"));
			written.zz = 3;
			return written;
		}

		it("the copy a host define makes onto the namespace node runs the setter the module's object holds", async () => {
			await load();
			Object.defineProperty(api.data, "zz", Object.getOwnPropertyDescriptor(api.data.keep, "acc"));
			api.data.zz = 3;
			expect(api.data.zz).toBe(3);
			expect(await api.data.raw()).toEqual(stateOf(twinCopy()));
		});

		it("the copy a host define makes onto a plain folder node runs the setter the module's object holds", async () => {
			await load();
			Object.defineProperty(api.folder, "zz", Object.getOwnPropertyDescriptor(api.data.keep, "acc"));
			api.folder.zz = 3;
			expect(api.folder.zz).toBe(3);
			expect(await api.data.raw()).toEqual(stateOf(twinCopy()));
		});

		it("the copy a module makes through its own self runs the setter the module's object holds", async () => {
			await load();
			await api.data.mixinByModule();
			expect(api.data.zz).toBe(3);
			expect(await api.data.raw()).toEqual(stateOf(twinCopy()));
		});

		it("the copy a module makes onto a folder node through self runs the setter the module's object holds", async () => {
			await load();
			await api.data.mixinFolderByModule();
			expect(api.folder.zz).toBe(3);
			expect(await api.data.raw()).toEqual(stateOf(twinCopy()));
		});

		it("a write in a run follows a copy a host define made before the run", async () => {
			await load();
			Object.defineProperty(api.data, "zz", Object.getOwnPropertyDescriptor(api.data.keep, "acc"));
			await api.slothlet.context.run.self({}, (view) => {
				view.data.zz = 3;
			});
			expect(await api.data.raw()).toEqual(stateOf(twinCopy()));
		});
	}
);

describe.each(CONFIGS)(
	"a module write under a writer deny is refused and the module's state is unchanged — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture under the writer deny: every write is refused, everything else is allowed.
		 * @returns {Promise<object>} The api.
		 */
		async function loadDeny() {
			api = await slothlet({
				base: path.join(FIXTURE, "api"),
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", rules: [{ caller: "**", target: "**:write", effect: "deny" }] }
			});
			await api.data.del.store;
			await api.data.late.store;
			await api.data.replaced.store;
			await api.data.lateReplaced.store;
			await api.data.ga.store;
			await api.data.lateGa.store;
			await api.data.keep.store;
			await api.folder.inner;
			return api;
		}

		it("the copy a module makes through its own self is refused", async () => {
			await loadDeny();
			await expect(Promise.resolve().then(() => api.data.mixinByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("the copy a module makes onto a folder node through self is refused", async () => {
			await loadDeny();
			await expect(Promise.resolve().then(() => api.data.mixinFolderByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a module write inside a nested run is refused", async () => {
			await loadDeny();
			await expect(api.slothlet.context.run.self({}, () => api.data.mixinByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});
	}
);

describe.each(CONFIGS)(
	"a write outside a run is decided by the accessor the module's object holds now — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
			await api.data.del.store;
			await api.data.late.store;
			await api.data.replaced.store;
			await api.data.lateReplaced.store;
			await api.data.ga.store;
			await api.data.lateGa.store;
			await api.data.keep.store;
			return api;
		}

		it("a host write to an accessor the module's file deleted while it loads is a plain data write", async () => {
			await load();
			api.data.ga.acc = 5;
			expect(api.data.ga.acc).toBe(5);
			const written = twin(false);
			written.ga.acc = 5;
			expect(await api.data.raw()).toEqual(stateOf(written));
		});

		it("a host write to an accessor the module deleted on a call is a plain data write", async () => {
			await load();
			await api.data.setup();
			api.data.late.gone = 5;
			expect(api.data.late.gone).toBe(5);
			const written = twin(true);
			written.late.gone = 5;
			expect(await api.data.raw()).toEqual(stateOf(written));
		});

		it("a host write to an accessor the module replaced on a call runs the setter it holds now", async () => {
			await load();
			await api.data.setup();
			api.data.lateReplaced.moved = 5;
			expect(api.data.lateReplaced.store).toBe(5);
			const written = twin(true);
			written.lateReplaced.moved = 5;
			expect(await api.data.raw()).toEqual(stateOf(written));
		});

		it("a module write through its own self to an accessor the module deleted is a plain data write", async () => {
			await load();
			await api.data.setup();
			const seen = await api.data.writeLateByModule();
			const written = twin(true);
			written.late.gone = 5;
			expect(seen).toEqual(plain("[self.data.late.gone, self.data.late.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(written));
		});

		it("a module write through its own self to an accessor its file deleted while it loads is a plain data write", async () => {
			await load();
			const seen = await api.data.writeGaByModule();
			const written = twin(false);
			written.ga.acc = 5;
			expect(seen).toEqual(plain("[self.data.ga.acc, self.data.ga.store]", written));
			expect(await api.data.raw()).toEqual(stateOf(written));
		});
	}
);
