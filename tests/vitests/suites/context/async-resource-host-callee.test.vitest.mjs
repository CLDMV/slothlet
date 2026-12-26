/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-resource-host-callee.test.vitest.mjs
 *	@Date: 2026-12-20T00:17:14-08:00 (1797754634)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:57:34-08:00 (1797760654)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host function a module's code calls runs as far as the module may, inside a resource's scope as
 * outside it, on the async and live runtimes (#1524, #1782).
 *
 * @description
 * The host's own code counts as the host's in whatever store it runs, but a host function that module code calls is
 * held to the rules for the module making the call as well (#717, #726, `permissions.attribution`). Inside the scope of
 * a resource the module made (while its run is open and after it has returned) the answer is the same as with no scope
 * at all: `guest` entering its resource (or one another module's call made in its run) and calling a host function reads `D,D,ok`, however the call is made (directly,
 * through a function it kept, `.call()`, `Reflect.apply()`, `.bind()`, a host getter, a host `Proxy` trap, an async
 * host function before and after its own `await`), and with the stack settings changed around the entry
 * (`Error.stackTraceLimit = 0`, a replaced `Error.prepareStackTrace`). A subclass of the module's own that overrides
 * `runInAsyncScope()` and `bind()` changes nothing for it, while the host calling that override itself keeps the
 * host's standing (`ok,ok,ok`). The module's own code after a host function ran in the scope, and after it awaited a
 * host async function, still runs as the module. A host async function the module awaits outside any scope runs as far
 * as the module may after its own `await` too (#1782).
 *
 * Who code runs as is read off three leaves the rules deny some callers (`probe.vault` to `guest` and `other`,
 * `probe.gv` to `guest`, `probe.ov` to `other`): `guest` reads `D,D,ok`, the host `ok,ok,ok`. With permissions off
 * every answer is `ok,ok,ok`.
 *
 * Fixture (written to tmp/): `guest.maker.own(gate, opened)`, `guest.maker.sub(gate, opened)` and
 * `guest.maker.made(gate, opened)` make a resource inside a visitor run (the second from a subclass that overrides
 * `runInAsyncScope()` and `bind()`, the third through `other.make()`), hand it to `opened` and hold the run open until
 * the host resolves `gate`; `guest.host.<route>(res, value)` enters `res` (or, with no resource,
 * calls straight away) and reaches the host's `value` by that route; `guest.host.after(res, fn)` and
 * `guest.host.afterAwait(res, fn)` run the host's `fn` in the scope, then the module's own probes after an `await`;
 * `guest.host.awaited(fn)` awaits the host's async `fn`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-resource-host-callee");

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
	/**
	 * A maker of `guest`'s: makes a resource inside a visitor run with `body`, hands it to `opened`, then holds the run
	 * open across an `await` until the host resolves `gate`.
	 * @param {string} file - The file below `api/guest/maker/`.
	 * @param {string[]} body - Lines that set `res` inside the run.
	 * @returns {void}
	 */
	const maker = (file, body) =>
		write(`api/guest/maker/${file}.mjs`, [
			'import { AsyncResource } from "node:async_hooks";',
			'import { self, context } from "@cldmv/slothlet/runtime";',
			"/**",
			" * Make a resource inside the module's own run, hand it to `opened`, and hold the run open until `gate` resolves.",
			" * @param {Promise<void>} gate - The promise the host resolves to let the run resume.",
			" * @param {Function} opened - Called inside the run with the resource, before the `await`.",
			" * @returns {Promise<*>} What the run read after the await.",
			" */",
			"export default function (gate, opened) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, async () => {',
			"\t\tlet res;",
			...body.map((line) => `\t\t${line}`),
			"\t\topened(res);",
			"\t\tawait gate;",
			"\t\treturn context.user ?? null;",
			"\t});",
			"}"
		]);
	maker("own", ['res = new AsyncResource("job");']);
	maker("made", ["res = self.other.make();"]);
	maker("sub", [
		"res = new (class Job extends AsyncResource {",
		"\trunInAsyncScope(fn, thisArg, ...args) {",
		"\t\treturn super.runInAsyncScope(fn, thisArg, ...args);",
		"\t}",
		"\tbind(fn, thisArg) {",
		"\t\treturn super.bind(fn, thisArg);",
		"\t}",
		'})("job");'
	]);
	write("api/other/other.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * Make a resource in the flow the call runs in.",
		" * @returns {AsyncResource} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}"
	]);
	write("api/guest/host.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"let kept = null;",
		"/**",
		" * Enter a resource's scope with `fn`, or call `fn` straight away when there is no resource.",
		" * @param {*} res - The resource, or null.",
		" * @param {Function} fn - The function.",
		" * @returns {*} What `fn` returned.",
		" */",
		"const enter = (res, fn) => (res ? res.runInAsyncScope(fn) : fn());",
		"/**",
		" * Call a leaf and say how it went: `ok`, `D` when the rules refused the call, `E` for anything else.",
		" * @param {Function} call - The call.",
		" * @returns {string} The answer.",
		" */",
		"function attempt(call) {",
		"\ttry {",
		'\t\treturn call() === "ok" ? "ok" : "?";',
		"\t} catch (error) {",
		'\t\treturn error?.code === "PERMISSION_DENIED" ? "D" : "E";',
		"\t}",
		"}",
		"/**",
		" * The module's own calls to the three probe leaves.",
		" * @returns {string} The three answers joined.",
		" */",
		'const own = () => [() => self.probe.vault(), () => self.probe.gv(), () => self.probe.ov()].map(attempt).join(",");',
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function direct(res, fn) {",
		"\treturn enter(res, () => fn());",
		"}",
		"/** @param {Function} fn - A host function to keep. @returns {null} Nothing. */",
		"export function keep(fn) {",
		"\tkept = fn;",
		"\treturn null;",
		"}",
		"/** @param {*} res - The resource. @returns {*} The kept function's answer. */",
		"export function stored(res) {",
		"\treturn enter(res, () => kept());",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function call(res, fn) {",
		"\treturn enter(res, () => fn.call(null));",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function apply(res, fn) {",
		"\treturn enter(res, () => Reflect.apply(fn, null, []));",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function bound(res, fn) {",
		"\treturn enter(res, fn.bind(null));",
		"}",
		"/** @param {*} res - The resource. @param {object} holder - A host object. @returns {*} What its `value` read. */",
		"export function read(res, holder) {",
		"\treturn enter(res, () => holder.value);",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function limit(res, fn) {",
		"\tconst before = Error.stackTraceLimit;",
		"\tError.stackTraceLimit = 0;",
		"\ttry {",
		"\t\treturn enter(res, () => fn());",
		"\t} finally {",
		"\t\tError.stackTraceLimit = before;",
		"\t}",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function prepare(res, fn) {",
		"\tconst before = Error.prepareStackTrace;",
		"\tError.prepareStackTrace = () => [];",
		"\ttry {",
		"\t\treturn enter(res, () => fn());",
		"\t} finally {",
		"\t\tError.prepareStackTrace = before;",
		"\t}",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {Promise<string>} The module's own answer. */",
		"export function after(res, fn) {",
		"\treturn enter(res, async () => {",
		"\t\tfn();",
		"\t\tawait null;",
		"\t\treturn own();",
		"\t});",
		"}",
		"/** @param {*} res - The resource. @param {Function} fn - A host async function. @returns {Promise<string>} The module's own answer. */",
		"export function afterAwait(res, fn) {",
		"\treturn enter(res, async () => {",
		"\t\tawait fn();",
		"\t\treturn own();",
		"\t});",
		"}",
		"/** @param {Function} fn - A host async function. @returns {Promise<*>} Its answer. */",
		"export async function awaited(fn) {",
		"\treturn await fn();",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "other.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" },
	{ caller: "other.**", target: "probe.ov", effect: "deny" }
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) =>
		[
			["permissions off", undefined],
			["permissions on", { mode: "on", policy: "allow", rules: RULES }]
		].map(([name, permissions]) => ({ runtime, mode, name, permissions }))
	)
);

describe.each(MATRIX)("a host function a module's code calls > $runtime / $mode / $name", ({ runtime, mode, permissions }) => {
	let api;
	const HOST = "ok,ok,ok";
	const GUEST = permissions ? "D,D,ok" : "ok,ok,ok";

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, ...(permissions ? { permissions } : {}) });
		await api.guest;
		await api.guest.maker;
		await api.other;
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

	/**
	 * Have a maker of `guest`'s make a resource inside its visitor run, held open across an `await`, and run `use` with it
	 * while the run is open or after it has returned. With no maker, `use` runs with no resource.
	 * @param {string|null} file - The maker, below `guest.maker`, or null.
	 * @param {boolean} returned - Whether to let the run return before `use` runs.
	 * @param {function(*): Promise<*>} use - What to do with the resource.
	 * @returns {Promise<*>} What `use` answered; the run is checked to have kept its context.
	 */
	async function withHeld(file, returned, use) {
		if (file === null) return use(null);
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let made = null;
		const held = api.guest.maker[file](gate, (value) => (made = value));
		expect(made).not.toBe(null);
		if (returned) {
			release();
			expect(await held).toBe("visitor");
			return use(made);
		}
		let answer;
		try {
			answer = await use(made);
		} finally {
			release();
		}
		expect(await held).toBe("visitor");
		return answer;
	}

	describe.each([
		["with no resource", null, false],
		["in guest's own resource while its run is open", "own", false],
		["in guest's own resource after its run returns", "own", true],
		["in guest's own subclass resource while its run is open", "sub", false],
		["in guest's own subclass resource after its run returns", "sub", true],
		["in a resource another module's call made in guest's run while the run is open", "made", false],
		["in a resource another module's call made in guest's run after the run returns", "made", true]
	])("guest calling a host function %s", (_, file, returned) => {
		const via = (use) => withHeld(file, returned, use);

		it("a direct call runs as far as guest may", async () => {
			expect(await via((res) => api.guest.host.direct(res, hostProbe))).toBe(GUEST);
		});

		it("a host function guest kept runs as far as guest may", async () => {
			await api.guest.host.keep(hostProbe);
			expect(await via((res) => api.guest.host.stored(res))).toBe(GUEST);
		});

		it("a call through .call() runs as far as guest may", async () => {
			expect(await via((res) => api.guest.host.call(res, hostProbe))).toBe(GUEST);
		});

		it("a call through Reflect.apply() runs as far as guest may", async () => {
			expect(await via((res) => api.guest.host.apply(res, hostProbe))).toBe(GUEST);
		});

		it("a call through .bind() runs as far as guest may", async () => {
			expect(await via((res) => api.guest.host.bound(res, hostProbe))).toBe(GUEST);
		});

		it("a host getter guest reads runs as far as guest may", async () => {
			const holder = {
				get value() {
					return hostProbe();
				}
			};
			expect(await via((res) => api.guest.host.read(res, holder))).toBe(GUEST);
		});

		it("a host Proxy trap guest reaches runs as far as guest may", async () => {
			const holder = new Proxy({}, { get: () => hostProbe() });
			expect(await via((res) => api.guest.host.read(res, holder))).toBe(GUEST);
		});

		it("a host async function runs as far as guest may before its await", async () => {
			expect(await via((res) => api.guest.host.direct(res, async () => hostProbe()))).toBe(GUEST);
		});

		it("a host async function runs as far as guest may after its own await", async () => {
			const later = async () => {
				await null;
				return hostProbe();
			};
			expect(await via((res) => api.guest.host.direct(res, later))).toBe(GUEST);
		});

		it("a direct call with Error.stackTraceLimit set to 0 runs as far as guest may", async () => {
			expect(await via((res) => api.guest.host.limit(res, hostProbe))).toBe(GUEST);
		});

		it("a direct call with Error.prepareStackTrace replaced runs as far as guest may", async () => {
			expect(await via((res) => api.guest.host.prepare(res, hostProbe))).toBe(GUEST);
		});

		it("guest's own code after a host function ran runs as guest after an await", async () => {
			const hostCtx = () => {
				try {
					api.slothlet.context.get();
				} catch {
					// Only who runs next is measured.
				}
				return null;
			};
			expect(await via((res) => api.guest.host.after(res, hostCtx))).toBe(GUEST);
		});

		it("guest's own code after it awaited a host async function runs as guest", async () => {
			const hostAsync = async () => {
				await null;
				return hostProbe();
			};
			expect(await via((res) => api.guest.host.afterAwait(res, hostAsync))).toBe(GUEST);
		});
	});

	describe.each([
		["while its run is open", false],
		["after its run returns", true]
	])("the host calling guest's subclass override itself %s", (_, returned) => {
		it("the host's own function run through the override's runInAsyncScope() runs as the host", async () => {
			expect(await withHeld("sub", returned, (res) => res.runInAsyncScope(hostProbe))).toBe(HOST);
		});

		it("the host's own function bound through the override's bind() runs as the host", async () => {
			expect(await withHeld("sub", returned, (res) => res.bind(hostProbe)())).toBe(HOST);
		});
	});

	it("a host async function guest awaits runs as far as guest may after its own await (#1782)", async () => {
		const later = async () => {
			await null;
			return hostProbe();
		};
		expect(await api.guest.host.awaited(later)).toBe(GUEST);
	});

	it("a host async function guest awaits runs as far as guest may after several awaits (#1782)", async () => {
		const later = async () => {
			await null;
			await new Promise((resolve) => setImmediate(resolve));
			return hostProbe();
		};
		expect(await api.guest.host.awaited(later)).toBe(GUEST);
	});

	it("the host's own async function runs as the host after its own await", async () => {
		const later = async () => {
			await null;
			return hostProbe();
		};
		expect(await later()).toBe(HOST);
	});
});
