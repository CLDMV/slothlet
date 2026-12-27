/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-builtin-run-view.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T14:28:19-08:00 (1798410499)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A built-in data object the tree holds keeps the run's copy of it in a run: what the run writes to the
 * object's own members stays in the run, the copy works as the object does in native code (`structuredClone`,
 * `Buffer.from`, `Blob`, a regular expression's `exec`, a private field), the first read of a large typed array does
 * not list its indexes, and a member a rule denies is refused in a run as outside one — through the descriptor, and on
 * a typed array, a `DataView` and a module added at runtime.
 *
 * Fixture: `api_tests/api_test_run_builtin_run_view`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_builtin_run_view/api");
const ADDON = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_builtin_run_view/addon");

const DENIED = "PERMISSION_DENIED";

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

/**
 * What a call answered, as the code of the error it threw when it was refused.
 * @param {function(): *} call - The call.
 * @returns {Promise<string>} The answer, or the code thrown.
 */
async function probe(call) {
	try {
		return String(await call());
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

describe.each(CONFIGS)("a built-in the tree holds keeps the run's copy — no permissions — $mode / $runtime", ({ mode, runtime }) => {
	let api = null;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with no permissions, so every write a run makes goes through and only the run decides where it
	 * lands.
	 * @returns {Promise<object>} The api.
	 */
	async function loaded() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		return api;
	}

	it("a write, a definition and a deletion of a Map subclass's own members stay in the run", async () => {
		const instance = await loaded();
		const answers = await instance.slothlet.context.run({}, async () => ({
			written: await probe(() => instance.m.writeCount()),
			readBack: await probe(() => instance.m.readCount()),
			fresh: await probe(() => instance.m.addFresh()),
			dropped: await probe(() => instance.m.dropBox())
		}));
		expect(answers).toEqual({ written: "5", readBack: "5", fresh: "1", dropped: "false" });
		// What the run wrote stays in the run: the instance keeps what it held.
		expect(instance.reg.count).toBe(0);
		expect(instance.reg.fresh).toBeUndefined();
		expect("box" in instance.reg).toBe(true);
		expect(instance.reg.get("k")).toBeUndefined();
	});

	it("a call that changes a Map subclass's own member stays in the run", async () => {
		const instance = await loaded();
		const answers = await instance.slothlet.context.run({}, () => instance.m.incCount());
		expect(String(answers)).toBe("1");
		expect(instance.reg.count).toBe(0);
	});

	it("the run's copy works as the object does in native code", async () => {
		const instance = await loaded();
		const answers = await instance.slothlet.context.run({}, async () => ({
			clone: await probe(() => instance.m.clone()),
			bufFrom: await probe(() => instance.m.bufFrom()),
			blob: await probe(() => instance.m.blobSize()),
			reExec: await probe(() => instance.m.reExec()),
			privateRead: await probe(() => instance.m.privateRead())
		}));
		expect(answers).toEqual({ clone: "map", bufFrom: "8", blob: "8", reExec: "2", privateRead: "7" });
	});
});

describe.each(CONFIGS)("a built-in the tree holds keeps the run's copy — permissions on — $mode / $runtime", ({ mode, runtime }) => {
	let api = null;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the deny rules a row asks for: the module `m` is denied the named members, each with no
	 * level, so the deny covers the member and everything it holds.
	 * @param {string[]} targets - The members to deny, as their api paths.
	 * @returns {Promise<object>} The api.
	 */
	async function loaded(targets) {
		const rules = targets.map((target) => ({ caller: "m.**", target, effect: "deny" }));
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		return api;
	}

	it("refuses a denied member through the descriptor in a run as outside one", async () => {
		const instance = await loaded(["reg.box", "reg.hi"]);
		const answers = await instance.slothlet.context.run({}, async () => ({
			desc: await probe(() => instance.m.descBox()),
			read: await probe(() => instance.m.boxPw()),
			call: await probe(() => instance.m.callHi())
		}));
		expect(answers).toEqual({ desc: DENIED, read: DENIED, call: DENIED });
	});

	it("refuses a denied member of a typed array and a DataView in a run as outside one", async () => {
		const instance = await loaded(["bytes.box", "bytes.hi", "view.box", "view.hi"]);
		const answers = await instance.slothlet.context.run({}, async () => ({
			bytesRead: await probe(() => instance.m.bytesBoxPw()),
			bytesCall: await probe(() => instance.m.bytesHi()),
			bytesWrite: await probe(() => instance.m.bytesWrite()),
			viewRead: await probe(() => instance.m.viewBoxPw()),
			viewWrite: await probe(() => instance.m.viewBoxWrite())
		}));
		expect(answers).toEqual({ bytesRead: DENIED, bytesCall: DENIED, bytesWrite: DENIED, viewRead: DENIED, viewWrite: DENIED });
		// What the run was refused it did not write: the run's copy keeps what it held.
		expect(instance.bytes.box.pw).toBe("P");
		expect(instance.view.box.pw).toBe("P");
	});

	it("hands the run's copy out where a rule could refuse it, as the object itself", async () => {
		const instance = await loaded([]);
		await instance.slothlet.api.add("addon", ADDON);
		const answers = await instance.slothlet.context.run({}, async () => ({
			me: await probe(() => instance.m.meSame()),
			put: await probe(() => instance.addon.ops.put())
		}));
		expect(answers).toEqual({ me: "true", put: "2" });
	});
});
