/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/host-call-names-walk.test.vitest.mjs
 *	@Date: 2026-12-20T12:09:45-08:00 (1797797385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T12:09:49-08:00 (1797797389)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call the host makes is told by the scripts on the stack, at any depth, with the same answers as the full walk
 * gives (#1524).
 *
 * @description
 * The host calls a leaf from the top of its own stack, or from sixty of its own frames down, and the answer is the same: the
 * host's. A function a module handed out, which the host calls raw, runs as that module at either depth (`D,D,ok` on the leaves
 * the rules deny some callers). The stack is read once for a call the host makes, however deep. A file the host called code in
 * as its own, which a module is mounted from later, is that module's from then on.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { readSitesFrom, stackReadCount } from "#helpers/stack-read";

const ROOT = path.join(process.cwd(), "tmp", "host-call-names-walk");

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
	write("api/guest/hand.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * A function of the module's own that calls the three probe leaves and says how each went.",
		" * @returns {Function} The function.",
		" */",
		"export function give() {",
		"\treturn () =>",
		'\t\t["vault", "gv", "ov"]',
		"\t\t\t.map((name) => {",
		"\t\t\t\ttry {",
		'\t\t\t\t\treturn self.probe[name]() === "ok" ? "ok" : "?";',
		"\t\t\t\t} catch (error) {",
		'\t\t\t\t\treturn error?.code === "PERMISSION_DENIED" ? "D" : "E";',
		"\t\t\t\t}",
		"\t\t\t})",
		'\t\t\t.join(",");',
		"}"
	]);
	// A file the host runs as its own at first, and mounts as a module later.
	write("late/mounted/run.mjs", [
		"/**",
		" * Call a function.",
		" * @param {Function} fn - The function.",
		" * @returns {*} What it returned.",
		" */",
		"export function run(fn) {",
		"\treturn fn();",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" },
	{ caller: "late.**", target: "probe.vault", effect: "deny" }
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].map((mode) => ({ runtime, mode, permissions: { mode: "on", policy: "allow", rules: RULES } }))
);

/**
 * Call `fn` from `depth` frames of this file's own code down.
 * @param {number} depth - The frames to add.
 * @param {Function} fn - The function.
 * @returns {*} What it returned.
 */
function deep(depth, fn) {
	return depth === 0 ? fn() : deep(depth - 1, fn);
}

describe.each(MATRIX)("host call told by the scripts > $runtime / $mode", ({ runtime, mode, permissions }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, permissions });
		await api.guest;
		await api.probe;
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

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
	const hostProbe = () => [() => api.probe.vault(), () => api.probe.gv(), () => api.probe.ov()].map(attempt).join(",");

	describe.each([0, 1, 60, 200])("%i frames of the host's own", (depth) => {
		it("the host's own call is the host's", () => {
			expect(deep(depth, hostProbe)).toBe("ok,ok,ok");
		});

		it("a function a module handed out, called raw by the host, runs as that module", () => {
			const raw = api.guest.hand.give();
			expect(deep(depth, raw)).toBe("D,D,ok");
		});
	});

	it("the stack is read once for a call the host makes, however deep", () => {
		const reads = (depth) => {
			const before = stackReadCount();
			deep(depth, () => api.probe.vault());
			return stackReadCount() - before;
		};
		reads(0);
		expect([reads(0), reads(60), reads(200)]).toEqual([1, 1, 1]);
	});

	it("a file the host ran code in as its own is the module's once it is mounted from", async () => {
		const file = pathToFileURL(path.join(ROOT, "late/mounted/run.mjs")).href;
		const plain = await import(file);
		expect(plain.run(hostProbe)).toBe("ok,ok,ok");
		await api.slothlet.api.add("late", path.join(ROOT, "late"));
		await api.late.mounted.run;
		expect(plain.run(hostProbe)).toBe("D,ok,ok");
	});
});

describe("the call sites below a function", () => {
	/**
	 * Read the sites below this function, from `depth` frames down.
	 * @param {number} depth - The frames to add.
	 * @returns {Array<object>|null} The sites.
	 */
	function asking(depth) {
		return depth === 0 ? readSitesFrom(asking) : asking(depth - 1);
	}

	it("start at the frame that called the function asking, none of its own", () => {
		const sites = asking(0);
		expect(sites).not.toBeNull();
		expect(sites[0].getFunctionName()).not.toBe("asking");
		expect(sites[0].getFileName()).toBe(import.meta.filename);
	});

	it("hold every frame of a deep stack", () => {
		const sites = asking(300);
		expect(sites.filter((site) => site.getFunctionName() === "asking").length).toBeGreaterThanOrEqual(300);
	});

	it("are none when the stack reaches the budget", () => {
		expect(asking(1100)).toBeNull();
	});
});
