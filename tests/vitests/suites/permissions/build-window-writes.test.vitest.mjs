/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/build-window-writes.test.vitest.mjs
 *	@Date: 2026-12-11T21:20:00-08:00 (1797052800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:20:00-08:00 (1797052800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write made by the host or by a module is answered the same whether or not a build of another mount is
 * paused at the time: while a mount is loading (an `api.add`, or a reload of one), a write from outside the build is
 * not the framework's, and every check on it gives the answer it gives with no build running.
 *
 * @description
 * Fixture `api_test_build_window`: a `paused` mount whose load waits on a gate the test releases, a `reader` module that
 * reads what the host wrote and writes to the api root it is handed, and a `data` node. Each case runs the same writes
 * on one api whose `paused` mount is mid-build, and on another with nothing building, and compares what each answers.
 * Eager and lazy; async and live; permissions on, off and disabled; the build is an `api.add` or a reload.
 * @module tests/vitests/suites/permissions/build-window-writes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_build_window");

const matrix = ["on", "off", "disabled"].flatMap((permissionMode) =>
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => ["add", "reload"].map((build) => ({ permissionMode, mode, runtime, build })))
	)
);

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
const answer = (check) => {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
};

/**
 * What every write answers, as the host and the reader make them.
 * @param {object} api - The api.
 * @returns {Promise<Record<string, *>>} Each case's answer.
 */
async function writes(api) {
	const out = {};
	// A module handed the api root writes to it.
	out.moduleRootChange = await api.reader.rootChange(api, "moduleRoot");
	// The host writes an object on the root; the reader reads beneath it.
	out.hostRootObject = answer(() => {
		api.hostRoot = { hidden: "H" };
		return "wrote";
	});
	out.hostRootObjectRead = await api.reader.read(["hostRoot"]);
	// The host assigns an object on a node.
	out.hostNodeObject = answer(() => {
		api.data.nodeObj = { hidden: "H" };
		return "wrote";
	});
	out.hostNodeObjectRead = await api.reader.read(["data", "nodeObj"]);
	// The host defines a member read-only and non-configurable holding an object.
	out.hostFixedObject = answer(
		() =>
			Object.defineProperty(api.data, "fixedObj", { value: { hidden: "H" }, writable: false, configurable: false, enumerable: true }) ===
			api.data
	);
	out.hostFixedObjectRead = await api.reader.read(["data", "fixedObj"]);
	// The host defines a writable object member.
	out.hostWritableObject = answer(
		() =>
			Object.defineProperty(api.data, "writableObj", { value: { hidden: "H" }, writable: true, configurable: true, enumerable: true }) ===
			api.data
	);
	out.hostWritableObjectRead = await api.reader.read(["data", "writableObj"]);
	// The host defines a read-only member, then assigns over it.
	out.hostReadOnlyDefine = answer(
		() => Object.defineProperty(api.data, "readOnly", { value: 1, writable: false, configurable: true, enumerable: true }) === api.data
	);
	out.hostReadOnlyAssign = answer(() => {
		api.data.readOnly = 2;
		return "wrote";
	});
	out.hostReadOnlyHeld = api.data.readOnly;
	return out;
}

describe.each(matrix)(
	"a write while another mount is building > $permissionMode / $mode / $runtime / $build",
	({ permissionMode, mode, runtime, build }) => {
		const apis = [];

		afterEach(async () => {
			delete globalThis.__buildWindowRelease;
			for (const api of apis.splice(0)) await api.shutdown?.();
		});

		const boot = async () => {
			const api = await slothlet({
				base: join(FIXTURE, "host"),
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: permissionMode,
					policy: "allow",
					rules: [
						{ caller: "reader.**", target: "hostRoot.**", effect: "deny" },
						{ caller: "reader.**", target: "data.nodeObj.**", effect: "deny" },
						{ caller: "reader.**", target: "data.fixedObj.**", effect: "deny" },
						{ caller: "reader.**", target: "data.writableObj.**", effect: "deny" }
					]
				}
			});
			apis.push(api);
			await api.slothlet.api.add("reader", join(FIXTURE, "reader"), { id: "reader" });
			for (const name of ["marker", "data", "reader"]) await api[name];
			return api;
		};

		/**
		 * Wait until the paused mount's load has started and handed back its release.
		 * @returns {Promise<function(): void>} The release.
		 */
		const started = async (api) => {
			// A lazy mount loads when it is first used.
			if (mode === "lazy") void Promise.resolve(api.paused?.up).catch(() => {});
			for (let i = 0; i < 400 && typeof globalThis.__buildWindowRelease !== "function"; i++) await new Promise((r) => setTimeout(r, 5));
			expect(typeof globalThis.__buildWindowRelease).toBe("function");
			const release = globalThis.__buildWindowRelease;
			delete globalThis.__buildWindowRelease;
			return release;
		};

		it("answers every write as it does with no build running", async () => {
			const quiet = await boot();
			const expected = await writes(quiet);

			const api = await boot();
			let pending;
			let release;
			if (build === "add") {
				pending = api.slothlet.api.add("paused", join(FIXTURE, "paused"), { id: "paused" });
				release = await started(api);
			} else {
				const first = api.slothlet.api.add("paused", join(FIXTURE, "paused"), { id: "paused" });
				(await started(api))();
				await first;
				pending = api.slothlet.api.reload("paused");
				release = await started(api);
			}
			let during;
			try {
				during = await writes(api);
			} finally {
				release();
				await pending;
			}
			expect(during).toEqual(expected);
		});
	}
);
