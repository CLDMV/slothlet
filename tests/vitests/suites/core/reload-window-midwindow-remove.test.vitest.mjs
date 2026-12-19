/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-window-midwindow-remove.test.vitest.mjs
 *	@Date: 2026-12-16T03:18:27-08:00 (1797419907)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:31:09-08:00 (1797665469)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A mounted module removed while a full reload builds stays removed, even when a runtime write onto it
 * was captured before the reload started (#1576). A remove() through the api manager is the framework's own write, so
 * the root's write trap notes nothing: the captured write is re-applied at the swap over the removal and resurrects
 * the member. A removal with no captured write on it stays removed, as the control row holds.
 *
 * Fixture (written at run time): `api/pair.mjs`, a module with two exports, `api/boot/boot.mjs`, a module with one export that a lifecycle handler writes beside while a reload builds, and `extra/pair.mjs`, a module with the same exports and other answers; `api/gone.mjs`, a module at the api root the tests remove mid-reload; `api/kept.mjs`,
 * a module the tests read after the reload; `extra/added.mjs`, a module the tests add at the key of a removed one; and `api/slow/slow.mjs`, which waits on `globalThis[HOLD]` while it loads,
 * when that is set, so a test holds a reload in the middle of building its new copy.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-window-midwindow-remove");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");
const HOLD = Symbol.for("slothlet.test.reload-window-midwindow-remove.hold");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "slow"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(path.join(EXTRA, "added.mjs"), 'export function added() {\n\treturn "added";\n}\n');
	writeFileSync(path.join(BASE, "gone.mjs"), 'export function gone() {\n\treturn "gone";\n}\n');
	writeFileSync(
		path.join(BASE, "pair.mjs"),
		'export function first() {\n\treturn "first";\n}\nexport function second() {\n\treturn "second";\n}\n'
	);
	writeFileSync(
		path.join(EXTRA, "pair.mjs"),
		'export function first() {\n\treturn "added first";\n}\nexport function second() {\n\treturn "added second";\n}\n'
	);
	mkdirSync(path.join(BASE, "boot"), { recursive: true });
	writeFileSync(path.join(BASE, "boot", "boot.mjs"), ["export function ok() {", "\treturn true;", "}", ""].join("\n"));
	writeFileSync(path.join(BASE, "kept.mjs"), 'export function kept() {\n\treturn "kept";\n}\n');
	writeFileSync(
		path.join(BASE, "slow", "slow.mjs"),
		[
			'const hold = globalThis[Symbol.for("slothlet.test.reload-window-midwindow-remove.hold")];',
			"if (hold) {",
			"\thold.entered();",
			"\tawait hold.promise;",
			"}",
			"export function ready() {",
			"\treturn true;",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterEach(() => {
	delete globalThis[HOLD];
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
 * Start a reload and hold it while it loads `slow/slow.mjs`, so the new copy is half built. `slow` is read first, so
 * the replaced node is loaded in lazy mode too.
 * @param {object} api - The instance's api.
 * @returns {Promise<{reloading: Promise<*>, release: Function}>} The reload under way and the function that lets it go on.
 */
async function holdReload(api) {
	api.slow.ready();
	const entered = gate();
	const held = gate();
	globalThis[HOLD] = { entered: entered.release, promise: held.promise };
	const reloading = api.slothlet.reload();
	// Let the reload go on if an assertion fails, so shutdown does not wait on it forever.
	reloading.catch(() => {});
	await entered.promise;
	return {
		reloading,
		release() {
			delete globalThis[HOLD];
			held.release();
		}
	};
}

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("a module removed while a reload builds — %s mode, %s runtime", (mode, runtime) => {
	/**
	 * Make an instance on the fixture.
	 * @param {object} [config] - More config.
	 * @returns {Promise<object>} The api.
	 */
	async function make(config = {}) {
		return slothlet({ base: BASE, mode, runtime, silent: true, ...config });
	}

	it("a member written before the reload is kept", async () => {
		const api = await make();
		try {
			await api.gone;
			api.gone = "overwritten";
			expect(api.gone).toBe("overwritten");
			await api.slothlet.reload();
			expect(api.gone).toBe("overwritten");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a member the reload captured a write onto and removed mid-reload stays removed", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.gone;
			api.gone = "overwritten";
			hold = await holdReload(api);
			const removed = await api.slothlet.api.remove("gone");
			expect(removed).toBe(true);
			expect(api.gone).toBeUndefined();
			hold.release();
			await hold.reloading;
			expect(api.gone).toBeUndefined();
			expect(Object.keys(api)).not.toContain("gone");
			expect(await api.kept()).toBe("kept");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member removed mid-reload with no captured write stays removed", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.gone;
			hold = await holdReload(api);
			const removed = await api.slothlet.api.remove("gone");
			expect(removed).toBe(true);
			expect(api.gone).toBeUndefined();
			hold.release();
			await hold.reloading;
			expect(api.gone).toBeUndefined();
			expect(Object.keys(api)).not.toContain("gone");
			expect(await api.kept()).toBe("kept");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member removed and added again mid-reload comes back as the added module", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.gone;
			api.gone = "overwritten";
			hold = await holdReload(api);
			expect(await api.slothlet.api.remove("gone")).toBe(true);
			await api.slothlet.api.add("gone", EXTRA);
			expect(api.gone.added()).toBe("added");
			hold.release();
			await hold.reloading;
			expect(typeof api.gone).toBe("object");
			expect(api.gone.added()).toBe("added");
			expect(await api.kept()).toBe("kept");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member written before the reload and deleted mid-reload stays deleted", async () => {
		const api = await make();
		let hold = null;
		try {
			api.extraMember = 5;
			expect(api.extraMember).toBe(5);
			hold = await holdReload(api);
			delete api.extraMember;
			expect(api.extraMember).toBeUndefined();
			hold.release();
			await hold.reloading;
			expect(api.extraMember).toBeUndefined();
			expect(Object.keys(api)).not.toContain("extraMember");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a write onto the members of a module removed and added again mid-reload does not reach the added module", async () => {
		const api = await make();
		let hold = null;
		try {
			api.pair.note = "written";
			api.pair.first = () => "replaced first";
			hold = await holdReload(api);
			expect(await api.slothlet.api.remove("pair")).toBe(true);
			await api.slothlet.api.add("pair", EXTRA);
			hold.release();
			await hold.reloading;
			expect(api.pair.first()).toBe("added first");
			expect(api.pair.second()).toBe("added second");
			expect(api.pair.note).toBeUndefined();
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a delete of a member of a module removed and added again mid-reload does not reach the added module", async () => {
		const api = await make();
		let hold = null;
		try {
			delete api.pair.first;
			expect(api.pair.first).toBeUndefined();
			hold = await holdReload(api);
			expect(await api.slothlet.api.remove("pair")).toBe(true);
			await api.slothlet.api.add("pair", EXTRA);
			hold.release();
			await hold.reloading;
			expect(api.pair.first()).toBe("added first");
			expect(api.pair.second()).toBe("added second");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member deleted before the reload and added mid-reload is the added module after it", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.gone;
			delete api.gone;
			expect(api.gone).toBeUndefined();
			hold = await holdReload(api);
			await api.slothlet.api.add("gone", EXTRA);
			expect(api.gone.added()).toBe("added");
			hold.release();
			await hold.reloading;
			expect(api.gone.added()).toBe("added");
			expect(await api.kept()).toBe("kept");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member deleted before the reload and written mid-reload holds the written value after it", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.gone;
			delete api.gone;
			expect(api.gone).toBeUndefined();
			hold = await holdReload(api);
			api.gone = 5;
			expect(api.gone).toBe(5);
			hold.release();
			await hold.reloading;
			expect(api.gone).toBe(5);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member written before the reload and written again mid-reload holds the later value after it", async () => {
		const api = await make();
		let hold = null;
		try {
			api.val = 1;
			hold = await holdReload(api);
			api.val = 2;
			expect(api.val).toBe(2);
			hold.release();
			await hold.reloading;
			expect(api.val).toBe(2);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member written before the reload and deleted mid-reload by a module key stays deleted", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.gone;
			api.gone = "overwritten";
			hold = await holdReload(api);
			delete api.gone;
			expect(api.gone).toBeUndefined();
			hold.release();
			await hold.reloading;
			expect(api.gone).toBeUndefined();
			expect(Object.keys(api)).not.toContain("gone");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a member written before the reload and added over mid-reload is the added module after it", async () => {
		const api = await make();
		let hold = null;
		try {
			api.pair = "overwritten";
			hold = await holdReload(api);
			await api.slothlet.api.remove("pair");
			await api.slothlet.api.add("pair", EXTRA);
			hold.release();
			await hold.reloading;
			expect(api.pair.first()).toBe("added first");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	/**
	 * Make an instance whose lifecycle handler writes onto the api root while a reload builds, as code that runs in the
	 * build's own flow does.
	 * @returns {Promise<{api: object, arm: Function, disarm: Function}>} The api and the functions that arm and stop the write.
	 */
	async function makeWriting() {
		const state = { api: null, armed: false, count: 0 };
		const api = await make({
			lifecycle: {
				"impl:created": (data) => {
					if (state.armed && state.api !== null && data.path[0] === "boot") state.api.bootMark = ++state.count;
				}
			}
		});
		state.api = api;
		return {
			api,
			arm() {
				state.armed = true;
			},
			disarm() {
				state.armed = false;
			}
		};
	}

	it("a root write the reload's own build makes is not carried", async () => {
		const { api, arm, disarm } = await makeWriting();
		let hold = null;
		try {
			// The boot module is loaded before the write is armed, so the host's own read does not write.
			expect(await api.boot.ok()).toBe(true);
			arm();
			hold = await holdReload(api);
			hold.release();
			await hold.reloading;
			disarm();
			expect(await api.boot.ok()).toBe(true);
			expect(api.bootMark).toBeUndefined();
			arm();
			await api.slothlet.reload();
			disarm();
			expect(api.bootMark).toBeUndefined();
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a host write made while a reload builds is still carried next to the build's own root writes", async () => {
		const { api, arm, disarm } = await makeWriting();
		let hold = null;
		try {
			// The boot module is loaded before the write is armed, so the host's own read does not write.
			expect(await api.boot.ok()).toBe(true);
			arm();
			hold = await holdReload(api);
			api.hostMark = "host";
			hold.release();
			await hold.reloading;
			disarm();
			expect(api.hostMark).toBe("host");
			expect(api.bootMark).toBeUndefined();
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("an add() below a written root member mid-reload leaves the write in place", async () => {
		const api = await make();
		let hold = null;
		try {
			api.holder = { a: 1 };
			hold = await holdReload(api);
			await api.slothlet.api.add("holder.child", EXTRA);
			hold.release();
			await hold.reloading;
			expect(api.holder.a).toBe(1);
			expect(api.holder.child.added()).toBe("added");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a module removed by its moduleID and another added at its key mid-reload is the added module after it", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.slothlet.api.add("late", EXTRA, { id: "late-module" });
			api.late = "overwritten";
			hold = await holdReload(api);
			expect(await api.slothlet.api.remove("late-module")).toBe(true);
			await api.slothlet.api.add("late", EXTRA);
			hold.release();
			await hold.reloading;
			expect(api.late.added()).toBe("added");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("a module mounted at two paths and removed by its moduleID mid-reload leaves a write onto either path out of the modules added there", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.slothlet.api.add("one", EXTRA, { id: "twice" });
			await api.slothlet.api.add("two", EXTRA, { id: "twice" });
			api.one = "written one";
			api.two = "written two";
			hold = await holdReload(api);
			expect(await api.slothlet.api.remove("twice")).toBe(true);
			await api.slothlet.api.add("one", EXTRA);
			await api.slothlet.api.add("two", EXTRA);
			hold.release();
			await hold.reloading;
			expect(api.one.added()).toBe("added");
			expect(api.two.added()).toBe("added");
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});
});
