/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-permissions-switched-on.test.vitest.mjs
 *	@Date: 2026-12-20T10:55:47-08:00 (1797792947)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T10:55:47-08:00 (1797792947)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance whose permissions are switched on after it started is told like one that started with them on
 * (#1524).
 *
 * @description
 * The instance starts with permissions off and its rules in place, then `api.slothlet.permissions.control.mode("on")`.
 * `guest` enters a resource the host made and hands the host's function to a timer there: it runs as far as `guest` may
 * (`D,D,ok` on the leaves the rules deny some callers), on the async and the live runtime. That holds with a second
 * instance started with them on that is shut down again, and after the instance reloaded. Switched on and off again, it
 * answers as the host.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncResource } from "node:async_hooks";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-permissions-switched-on");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const name of ["vault", "gv", "ov"])
		write(`api/probe/${name}.mjs`, [
			"/**",
			` * A leaf the rules deny some callers (\`${name}\`), answering "ok" to anyone they let through.`,
			' * @returns {string} "ok".',
			" */",
			`export default function ${name}() {`,
			'\treturn "ok";',
			"}"
		]);
	write("api/guest/room.mjs", [
		"/**",
		" * Enter a resource the host made and hand a function to a timer there.",
		" * @param {object} resource - The host's resource.",
		" * @param {Function} fn - The function.",
		" * @returns {null} Nothing.",
		" */",
		"export function enter(resource, fn) {",
		"\tresource.runInAsyncScope(() => {",
		"\t\tsetTimeout(fn);",
		"\t});",
		"\treturn null;",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" }
];
const MATRIX = ["async", "live"].flatMap((runtime) => ["eager", "lazy"].map((mode) => ({ runtime, mode })));

describe.each(MATRIX)("permissions switched on later > $runtime / $mode", ({ runtime, mode }) => {
	/**
	 * Start an instance.
	 * @param {"on"|"off"} state - Whether its permissions start on or off.
	 * @returns {Promise<object>} The api.
	 */
	const start = async (state) => {
		const api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime,
			mode,
			silent: true,
			permissions: { mode: state, policy: "allow", rules: RULES }
		});
		await api.guest;
		await api.probe;
		return api;
	};

	/**
	 * Call a leaf and say how it went: `ok`, `D` when the rules refused the call, `E` for anything else.
	 * @param {Function} call - The call.
	 * @returns {string} The answer.
	 */
	const attempt = (call) => {
		try {
			return call() === "ok" ? "ok" : "?";
		} catch (error) {
			return error?.code === "PERMISSION_DENIED" ? "D" : "E";
		}
	};

	/**
	 * What a host function answers when `guest` enters a resource the host made and hands it to a timer.
	 * @param {object} api - The instance.
	 * @returns {Promise<string>} The three answers joined.
	 */
	const handed = (api) =>
		new Promise((resolve) => {
			const probe = () => [() => api.probe.vault(), () => api.probe.gv(), () => api.probe.ov()].map(attempt).join(",");
			api.guest.room.enter(new AsyncResource("host"), () => resolve(probe()));
		});

	it("an instance started with permissions off answers as the host until they are switched on", async () => {
		const api = await start("off");
		try {
			expect(await handed(api)).toBe("ok,ok,ok");
			api.slothlet.permissions.control.mode("on");
			expect(await handed(api)).toBe("D,D,ok");
		} finally {
			await api.shutdown();
		}
	});

	it("a second instance started with permissions on, and shut down again, does not change the answer", async () => {
		const api = await start("off");
		let second = null;
		try {
			api.slothlet.permissions.control.mode("on");
			second = await start("on");
			expect(await handed(api)).toBe("D,D,ok");
			await second.shutdown();
			second = null;
			expect(await handed(api)).toBe("D,D,ok");
		} finally {
			await second?.shutdown();
			await api.shutdown();
		}
	});

	it("an instance reloaded while its permissions are on answers as before", async () => {
		const api = await start("off");
		try {
			api.slothlet.permissions.control.mode("on");
			expect(await handed(api)).toBe("D,D,ok");
			await api.slothlet.reload();
			await api.guest;
			await api.probe;
			expect(await handed(api)).toBe("D,D,ok");
		} finally {
			await api.shutdown();
		}
	});

	it("an instance whose permissions were switched on and off again answers as the host", async () => {
		const api = await start("off");
		try {
			api.slothlet.permissions.control.mode("on");
			expect(await handed(api)).toBe("D,D,ok");
			api.slothlet.permissions.control.mode("off");
			expect(await handed(api)).toBe("ok,ok,ok");
		} finally {
			await api.shutdown();
		}
	});
});
