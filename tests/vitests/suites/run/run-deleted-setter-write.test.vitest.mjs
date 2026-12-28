/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-deleted-setter-write.test.vitest.mjs
 *	@Date: 2026-12-22T20:13:52-08:00 (1797999232)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:34:15-08:00 (1798011255)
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
import { makeValues, makeFx, stateOf, takeDown, SYM_KEY } from "../../../../api_tests/api_test_1823_deleted_setter/lib/values.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1823_deleted_setter");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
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

		it("a module write inside a run is refused", async () => {
			await loadDeny();
			await expect(api.slothlet.context.run.self({}, () => api.data.mixinByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a module write to an accessor its file deleted while it loads is refused outside a run", async () => {
			await loadDeny();
			await expect(Promise.resolve().then(() => api.data.writeGaByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a module write to an accessor its file replaced while it loads is refused outside a run", async () => {
			await loadDeny();
			await expect(Promise.resolve().then(() => api.data.writeReplacedByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a module write to an accessor it deleted on a call is refused outside a run", async () => {
			await loadDeny();
			await api.data.setup();
			await expect(Promise.resolve().then(() => api.data.writeLateByModule())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a module write to an accessor it replaced on a call is refused outside a run", async () => {
			await loadDeny();
			await api.data.setup();
			await expect(Promise.resolve().then(() => api.data.writeLateReplacedByModule())).rejects.toMatchObject({
				code: "PERMISSION_DENIED"
			});
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a module write to an accessor its file deleted while it loads is refused inside a run", async () => {
			await loadDeny();
			await expect(api.slothlet.context.run.self({}, () => api.data.writeGaByModule())).rejects.toMatchObject({
				code: "PERMISSION_DENIED"
			});
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a module write to an accessor its file replaced while it loads is refused inside a run", async () => {
			await loadDeny();
			await expect(api.slothlet.context.run.self({}, () => api.data.writeReplacedByModule())).rejects.toMatchObject({
				code: "PERMISSION_DENIED"
			});
			expect(await api.data.raw()).toEqual(stateOf(twin(false)));
		});

		it("a module write to an accessor it deleted on a call is refused inside a run", async () => {
			await loadDeny();
			await api.data.setup();
			await expect(api.slothlet.context.run.self({}, () => api.data.writeLateByModule())).rejects.toMatchObject({
				code: "PERMISSION_DENIED"
			});
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a module write to an accessor it replaced on a call is refused inside a run", async () => {
			await loadDeny();
			await api.data.setup();
			await expect(api.slothlet.context.run.self({}, () => api.data.writeLateReplacedByModule())).rejects.toMatchObject({
				code: "PERMISSION_DENIED"
			});
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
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

/**
 * What a call answers: null when it returns, "setter" when the throwing setter of the fixture ran, or the name of any
 * other error it threw (the TypeError a write to a getter-only accessor makes, whose message differs by engine path).
 * @param {function(): *} fn - The call.
 * @returns {Promise<string|null>} Nothing, or the error.
 */
async function answer(fn) {
	try {
		await fn();
		return null;
	} catch (error) {
		return error?.message === "the setter from the start ran" ? "setter" : String(error?.name);
	}
}

/**
 * The members the rows below write, by what the module's file does to their accessor, with the module function that
 * writes each through its own `self`.
 */
const MEMBERS = [
	{ kind: "get-and-set, deleted", node: "lateGa", prop: "acc", viaModule: "writeLateGaByModule" },
	{ kind: "getter-only, deleted", node: "lateGo", prop: "acc", viaModule: "writeLateGoByModule" },
	{ kind: "replaced", node: "lateReplaced", prop: "moved", viaModule: "writeLateReplacedByModule" }
];

/**
 * The members the rows for a change made after a run opened write: the setters of the first and the third throw, so
 * whether the setter from the start answered shows in the write itself.
 */
const THROWING_MEMBERS = [
	{ kind: "get-and-set, deleted", node: "trap", prop: "acc", viaModule: "writeTrapByModule" },
	{ kind: "getter-only, deleted", node: "lateGo", prop: "acc", viaModule: "writeLateGoByModule" },
	{ kind: "replaced", node: "trapReplaced", prop: "moved", viaModule: "writeTrapReplacedByModule" }
];

/**
 * The twin's answer to the write to a member, with the module's teardown applied or not.
 * @param {object} member - The member.
 * @param {boolean} tornDown - Whether the teardown ran.
 * @returns {string|null} Nothing, or the error the write threw.
 */
function twinAnswer(member, tornDown) {
	const values = twin(tornDown);
	try {
		values[member.node][member.prop] = 5;
		return null;
	} catch (error) {
		return error.message === "the setter from the start ran" ? "setter" : error.name;
	}
}

/**
 * What the module's own values hold after the same write on the twin.
 * @param {object} member - The member.
 * @param {boolean} tornDown - Whether the teardown ran.
 * @returns {object} The state.
 */
function twinState(member, tornDown) {
	const values = twin(tornDown);
	// A write the module's object no longer decides stays in the run; a setter it holds now writes to the module's own
	// value, which is the module's.
	if (member.node === "trapReplaced") values.trapReplaced.moved = 5;
	return stateOf(values);
}

describe.each(CONFIGS)(
	"a change the module makes outside a run after the run opened is not seen by the run — $mode / $runtime",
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
			await api.data.trap.store;
			await api.data.lateGo.store;
			await api.data.trapReplaced.store;
			return api;
		}

		/**
		 * Open a full-isolation run, make the module's change from outside it once the run is open, and let the run's
		 * code go on.
		 * @param {function(object): *} body - The run's code.
		 * @returns {Promise<*>} What the code answered.
		 */
		async function changedAfterOpen(body) {
			let opened;
			let release;
			const open = new Promise((resolve) => (opened = resolve));
			const go = new Promise((resolve) => (release = resolve));
			const running = api.slothlet.context.run.self({}, async (view) => {
				opened();
				await go;
				return body(view);
			});
			await open;
			await api.data.setup();
			release();
			return running;
		}

		it.each(THROWING_MEMBERS)("a host write to a $kind accessor is decided by the accessor the run started with", async (member) => {
			await load();
			const seen = await changedAfterOpen((view) =>
				answer(() => {
					view.data[member.node][member.prop] = 5;
				})
			);
			expect(seen).toEqual(twinAnswer(member, false));
		});

		it.each(THROWING_MEMBERS)("a module write to a $kind accessor is decided by the accessor the run started with", async (member) => {
			await load();
			const seen = await changedAfterOpen((view) => answer(() => view.data[member.viaModule]()));
			expect(seen).toEqual(twinAnswer(member, false));
		});
	}
);

describe.each(CONFIGS)(
	"a module write in a run to an accessor the module changed before the run is a plain-JS write — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture and run the module's teardown, before any run.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true });
			await api.data.trap.store;
			await api.data.lateGo.store;
			await api.data.trapReplaced.store;
			await api.data.setup();
			return api;
		}

		const DEPTHS = [
			["one run deep", (api, call) => api.slothlet.context.run.self({}, (view) => call(view.data))],
			[
				"two runs deep",
				(api, call) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => call(view.data)))
			],
			[
				"three runs deep",
				(api, call) =>
					api.slothlet.context.run.self({}, () =>
						api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => call(view.data)))
					)
			],
			[
				"called through api in a nested run",
				(api, call) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => call(api.data)))
			]
		];

		describe.each(DEPTHS)("%s", (label, open) => {
			// In a run nested in a run, a write to an accessor the module deleted is not covered here (#2259).
			const members = label === "one run deep" ? THROWING_MEMBERS : THROWING_MEMBERS.filter((member) => !member.kind.endsWith(", deleted"));
			it.each(members)("a module write to a $kind accessor", async (member) => {
				await load();
				const seen = await open(api, (data) => answer(() => data[member.viaModule]()));
				expect(seen).toEqual(twinAnswer(member, true));
				// The store tells a write the new setter answered from a plain data write: both answer null.
				expect(await api.data.raw()).toEqual(twinState(member, true));
			});
		});

		describe.each(DEPTHS.slice(0, 1))("%s, to a symbol key", (_label, open) => {
			it("a module write to a symbol-keyed accessor the module deleted", async () => {
				await load();
				const seen = await open(api, (data) => answer(() => data.writeSymTrapByModule()));
				const values = twin(true);
				let expected = null;
				try {
					values.symTrap[SYM_KEY] = 5;
				} catch (error) {
					expected = error.message === "the setter from the start ran" ? "setter" : error.name;
				}
				expect(seen).toEqual(expected);
				expect(await api.data.raw()).toEqual(stateOf(values));
			});
		});
	}
);

describe.each(CONFIGS)("a write in a partial-isolation run is decided as a write outside a run — $mode / $runtime", ({ mode, runtime }) => {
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
		await api.data.lateGa.store;
		await api.data.lateGo.store;
		await api.data.lateReplaced.store;
		return api;
	}

	/**
	 * Open a partial-isolation run and make the module's change before it, or from outside it once it is open.
	 * @param {boolean} afterOpen - Whether the change is made after the run opened.
	 * @param {function(): *} body - The run's code.
	 * @returns {Promise<*>} What the code answered.
	 */
	async function partialRun(afterOpen, body) {
		const scoped = (fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn });
		if (!afterOpen) {
			await api.data.setup();
			return scoped(body);
		}
		let opened;
		let release;
		const open = new Promise((resolve) => (opened = resolve));
		const go = new Promise((resolve) => (release = resolve));
		const running = scoped(async () => {
			opened();
			await go;
			return body();
		});
		await open;
		await api.data.setup();
		release();
		return running;
	}

	describe.each([
		["before the run", false],
		["outside it after the run opened", true]
	])("a change the module made %s", (_label, afterOpen) => {
		it.each(MEMBERS)("a host write through api to a $kind accessor is decided by what the module's object holds", async (member) => {
			await load();
			const seen = await partialRun(afterOpen, async () => {
				api.data[member.node][member.prop] = 5;
				return api.data[member.node].store;
			});
			const written = twin(true);
			written[member.node][member.prop] = 5;
			expect(seen).toBe(written[member.node].store);
			expect(await api.data.raw()).toEqual(stateOf(written));
		});

		it.each(MEMBERS)("a module write through its own self to a $kind accessor is decided by what its object holds", async (member) => {
			await load();
			const seen = await partialRun(afterOpen, () => api.data[member.viaModule]());
			const written = twin(true);
			written[member.node][member.prop] = 5;
			expect(seen).toBe(written[member.node].store);
			expect(await api.data.raw()).toEqual(stateOf(written));
		});
	});
});

/**
 * Open a full-isolation run on the api, make the change from outside it once the run is open, and let the run's code go
 * on.
 * @param {object} api - The api.
 * @param {function(object): *} body - The run's code, handed the run's view.
 * @param {function(): *} change - The change made from outside, after the run opened.
 * @returns {Promise<*>} What the code answered.
 */
async function changedAfterOpenOn(api, body, change) {
	let opened;
	let release;
	const open = new Promise((resolve) => (opened = resolve));
	const go = new Promise((resolve) => (release = resolve));
	const running = api.slothlet.context.run.self({}, async (view) => {
		opened();
		await go;
		return body(view);
	});
	await open;
	await change();
	release();
	return running;
}

/**
 * The twin of the exported function's members, with the teardown applied or not, and what a write to one answers.
 * @param {"trap"|"trapReplaced"} prop - The member.
 * @param {boolean} tornDown - Whether the teardown ran first.
 * @returns {{answer: string|null, state: object}} The answer and the state the setters wrote to.
 */
function twinFx(prop, tornDown) {
	const { fx, state, takeDown } = makeFx();
	if (tornDown) takeDown();
	let seen = null;
	try {
		fx[prop] = 5;
	} catch (error) {
		seen = error.message === "the setter from the start ran" ? "setter" : error.name;
	}
	return { answer: seen, state: { ...state } };
}

const FX_MEMBERS = [
	{ kind: "get-and-set accessor the module deletes", prop: "trap", viaModule: "writeTrapByModule", viaOther: "writeFxTrap" },
	{ kind: "accessor the module replaces", prop: "trapReplaced", viaModule: "writeTrapReplacedByModule", viaOther: "writeFxTrapReplaced" }
];

describe.each(CONFIGS)(
	"an accessor on an exported function: a change the module makes decides a write in a run as it stood when the run started — $mode / $runtime",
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
			await api.fx.raw();
			return api;
		}

		const WRITERS = [
			["a host write", (view, member) => answer(() => (view.fx[member.prop] = 5))],
			["a module write through its own self", (view, member) => answer(() => view.fx[member.viaModule]())],
			["another module's write", (view, member) => answer(() => view.other[member.viaOther]())]
		];

		describe.each(WRITERS)("%s", (_label, write) => {
			it.each(FX_MEMBERS)("to the $kind, made after the module changed it outside the run that was open", async (member) => {
				await load();
				const seen = await changedAfterOpenOn(
					api,
					(view) => write(view, member),
					() => api.fx.setup()
				);
				const expected = twinFx(member.prop, false);
				expect(seen).toEqual(expected.answer);
			});

			it.each(FX_MEMBERS)("to the $kind, made in a run opened after the module changed it", async (member) => {
				await load();
				await api.fx.setup();
				const seen = await api.slothlet.context.run.self({}, (view) => write(view, member));
				const expected = twinFx(member.prop, true);
				expect(seen).toEqual(expected.answer);
				expect(await api.fx.raw()).toEqual(expected.state);
			});
		});
	}
);

describe.each(CONFIGS)(
	"an accessor under a symbol key: a change the module makes decides a write in a run as it stood when the run started — $mode / $runtime",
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
			await api.data.symTrap.store;
			return api;
		}

		/**
		 * What the same write answers on the twin.
		 * @param {boolean} tornDown - Whether the teardown ran first.
		 * @returns {string|null} The answer.
		 */
		function twinSym(tornDown) {
			const values = twin(tornDown);
			try {
				values.symTrap[SYM_KEY] = 5;
				return null;
			} catch (error) {
				return error.message === "the setter from the start ran" ? "setter" : error.name;
			}
		}

		it("a host write in a run opened after the module deleted it is a plain data write", async () => {
			await load();
			await api.data.setup();
			const seen = await api.slothlet.context.run.self({}, (view) => answer(() => (view.data.symTrap[SYM_KEY] = 5)));
			expect(seen).toEqual(twinSym(true));
			expect(await api.data.raw()).toEqual(stateOf(twin(true)));
		});

		it("a host write made after the module deleted it outside the run that was open runs the setter from the start", async () => {
			await load();
			const seen = await changedAfterOpenOn(
				api,
				(view) => answer(() => (view.data.symTrap[SYM_KEY] = 5)),
				() => api.data.setup()
			);
			expect(seen).toEqual(twinSym(false));
		});

		it("a module write made after the module deleted it outside the run that was open runs the setter from the start", async () => {
			await load();
			const seen = await changedAfterOpenOn(
				api,
				(view) => answer(() => view.data.writeSymTrapByModule()),
				() => api.data.setup()
			);
			expect(seen).toEqual(twinSym(false));
		});
	}
);
