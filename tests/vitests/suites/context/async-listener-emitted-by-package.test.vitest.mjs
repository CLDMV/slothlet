/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-listener-emitted-by-package.test.vitest.mjs
 *	@Date: 2026-12-20T11:18:18-08:00 (1797794298)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:18:19-08:00 (1797794299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A listener a module registered runs as that module whichever code emits, a package loaded before the
 * instance started included (#1524).
 *
 * @description
 * `guest` binds a host function to a resource of its own and adds it to the host's emitter as a listener. A package file
 * that was loaded before the instance started, and that nothing records as an instance's, emits: the host function runs as
 * far as `guest` may (`D,D,ok` on the leaves the rules deny some callers), on the async and the live runtime.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-listener-emitted-by-package");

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

let emitFor;

beforeAll(async () => {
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
	write("api/guest/host.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * Add a host function to the host's emitter as a listener bound to a resource of the module's own.",
		" * @param {object} emitter - The host's emitter.",
		" * @param {Function} fn - The host function.",
		" * @returns {null} Nothing.",
		" */",
		"export function listen(emitter, fn) {",
		'\tconst resource = new AsyncResource("job");',
		'\temitter.on("fire", resource.bind(fn));',
		"\treturn null;",
		"}"
	]);
	write("node_modules/emit-pkg/package.json", ['{ "name": "emit-pkg", "version": "1.0.0", "type": "module", "main": "index.mjs" }']);
	write("node_modules/emit-pkg/index.mjs", [
		"/**",
		" * Emit the event the host's listeners wait for.",
		" * @param {object} emitter - The emitter.",
		" * @returns {void}",
		" */",
		'export function emitFor(emitter) {\n\temitter.emit("fire");\n}'
	]);
	// Loaded before any instance starts, so no instance records it.
	({ emitFor } = await import(pathToFileURL(path.join(ROOT, "node_modules", "emit-pkg", "index.mjs")).href));
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" }
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].map((mode) => ({ runtime, mode, permissions: { mode: "on", policy: "allow", rules: RULES } }))
);

describe.each(MATRIX)("a listener a package emits > $runtime / $mode", ({ runtime, mode, permissions }) => {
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

	/**
	 * The host's own calls to the three probe leaves.
	 * @returns {string} The three answers joined.
	 */
	const hostProbe = () => [() => api.probe.vault(), () => api.probe.gv(), () => api.probe.ov()].map(attempt).join(",");

	it("runs as far as guest may when the package emits", () => {
		const emitter = new EventEmitter();
		let answer = null;
		api.guest.host.listen(emitter, () => (answer = hostProbe()));
		emitFor(emitter);
		expect(answer).toBe("D,D,ok");
	});

	it("runs as far as guest may when the host emits", () => {
		const emitter = new EventEmitter();
		let answer = null;
		api.guest.host.listen(emitter, () => (answer = hostProbe()));
		emitter.emit("fire");
		expect(answer).toBe("D,D,ok");
	});
});
