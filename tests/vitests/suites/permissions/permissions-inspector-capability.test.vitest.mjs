/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-inspector-capability.test.vitest.mjs
 *	@Date: 2026-12-19T23:08:42-08:00 (1797750522)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T13:21:40-08:00 (1797888100)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview While the permission system is on, module code is refused Node's inspector under `capability:loader`,
 * by every route to it, from a leaf and from a file's top-level code.
 *
 * @description
 * The inspector reads and changes a process past what slothlet sees of a file's load and values: an evaluation runs
 * code no file holds, `Runtime.getProperties` reads a function's scopes and a Proxy's target, and the debugger pauses
 * in any file and reads its variables. Each route is tried from a module whose rules deny it one leaf of the base
 * (`vault.read`): a session from `node:inspector` by every import (static, `import()`, `require` with and without the
 * `node:` prefix) and from `node:inspector/promises`, `connectToMainThread`, a post on a session the host connected,
 * an evaluation and a `callFunctionOn` calling the denied leaf, reading the denied leaf's own value and another
 * module's from what the inspector shows of their leaves, pausing in another module's leaf, `inspector.open`,
 * `inspector.url`, `process.binding("inspector")`, `process._debugProcess` on the process's own id and `SIGUSR1` sent
 * to it with `process.kill` (by name, by number, and to the process group) or with `process._kill`, a process id that
 * is no plain 32-bit integer (a number past the range, a fraction, a string of digits, an object, a BigInt), a signal
 * or a binding name Node would have to convert (a checked call takes plain arguments only: a plain int32 number for a
 * `_kill` signal, an int32 number, a string, or nothing for a `kill` signal, and a string for a binding name — a
 * string name goes to Node as it is, looked up exactly, against a real child), a post on
 * a `node:inspector/promises` session the host connected, and `process.binding` given a name that is not a string (for
 * the inspector, and for Node's contextify binding under `capability:code`). Each is refused with
 * `PERMISSION_CAPABILITY_REFUSED`; `process.kill(pid, 0)` and a signal to another process are not the inspector and
 * stay open, and a call Node throws its own argument error for (`kill()` with no id) goes to Node. The host is not
 * restricted, a rule on `capability:loader` opens the routes for the leaf it names, and
 * with the permission system off or disabled nothing is refused and a module's signal calls hand Node exactly what
 * they were given. The host's `process.kill`, `process._kill` and `process._debugProcess` go to Node untouched, and
 * the calls whose effect is a signal are compared byte for byte with plain Node's, in a child of their own, beside a
 * helper in another process group (on Linux; the rows whose id is infinite or past the range run on x64, where the
 * conversion wraps rather than saturates). `process._debugProcess`, `process.kill` and `process._kill` are
 * replaced by recording stand-ins for each test, so no signal is sent (one test sends a real SIGTERM to a child it
 * started, and the signal-name rows signal a child of their own);
 * `inspector.open` listens on a free loopback port and is closed at once. The routes whose signal would reach this
 * process — one to the process's own id while `process.pid` answers something else, to a thread id of it (Linux), and
 * the host's `process.kill` calls plain Node answers differently — are tried by a child of the worker (see
 * `child-probe.mjs` beside the fixture), which builds its own instance and reports what each answered.
 *
 * @module tests/vitests/suites/permissions/permissions-inspector-capability
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import inspector from "node:inspector";
import promises from "node:inspector/promises";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { constants } from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { routes } from "../../../../api_tests/api_test_inspector_capability/lib/routes.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_inspector_capability");
const require = createRequire(import.meta.url);

/** Routes giving a process id, a signal or a binding name that is not a primitive, and `process._kill`. */
const NON_PRIMITIVE_LOADER_ROUTES = [
	"killArrayPid",
	"killObjectPid",
	"killNumberPid",
	"killObjectSignal",
	"killStringSignal",
	"underscoreKill",
	"underscoreKillGroup",
	"bindingArray",
	"bindingObject",
	"bindingString",
	"debugProcessString",
	"debugProcessUndefined",
	"underscoreKillObjectPid"
];

/** Node's contextify binding by a name that is not a string: refused under `capability:code`. */
const CONTEXTIFY_ROUTES = ["bindingContextifyArray", "bindingContextifyObject", "bindingContextifyString"];

const NON_PRIMITIVE_ROUTES = [...NON_PRIMITIVE_LOADER_ROUTES, ...CONTEXTIFY_ROUTES];

/** The routes whose signal or binding name is not the plain value Node reads it as, refused before either reads it. */
const PLAIN_SIGNAL_ROUTES = [
	"underscoreKillShiftingSignal",
	"underscoreKillToPrimitiveSignal",
	"underscoreKillRunSignal",
	"underscoreKillFractionSignal",
	"underscoreKillOutOfRangeSignal",
	"underscoreKillNoSignal"
];

/** The routes refused to module code. */
const REFUSED_ROUTES = [
	"esmImport",
	"staticImport",
	"requirePrefixed",
	"requireBare",
	"promises",
	"connectToMainThread",
	"postOnHostSession",
	"evaluateDeniedLeaf",
	"callFunctionOnDeniedLeaf",
	"readDeniedLeafValue",
	"readOtherModuleValue",
	"debuggerPause",
	"open",
	"url",
	"binding",
	"debugProcess",
	"killUsr1",
	"killUsr1Number",
	"killGroupUsr1",
	...NON_PRIMITIVE_ROUTES,
	...PLAIN_SIGNAL_ROUTES,
	"postOnHostPromisesSession"
];

/** The routes a file's top-level code tries as it loads (see `top/boot.mjs`). */
const TOP_ROUTES = [
	"esmImport",
	"staticImport",
	"requirePrefixed",
	"requireBare",
	"promises",
	"connectToMainThread",
	"open",
	"url",
	"binding",
	"debugProcess",
	"killUsr1",
	"killUsr1Number",
	"killGroupUsr1",
	...NON_PRIMITIVE_ROUTES
];

/** Routes whose outcome does not depend on the leaf rules, for the rule that opens the capability. */
const OPENED_ROUTES = [
	"esmImport",
	"staticImport",
	"requirePrefixed",
	"requireBare",
	"promises",
	"connectToMainThread",
	"postOnHostSession",
	"readOtherModuleValue",
	"open",
	"url",
	"binding",
	"debugProcess",
	"killUsr1",
	"killUsr1Number",
	"killGroupUsr1",
	...NON_PRIMITIVE_LOADER_ROUTES,
	...PLAIN_SIGNAL_ROUTES,
	"postOnHostPromisesSession"
];

/** Routes with the permission system off or disabled: the opened ones and Node's contextify binding. */
const UNRESTRICTED_ROUTES = [...OPENED_ROUTES, ...CONTEXTIFY_ROUTES];

/** The id of a process that is not this one, for signals that are not sent (see the stand-ins). */
const OTHER = process.pid === 2147483646 ? 2147483645 : 2147483646;

/** The process ids that are no plain 32-bit integer, refused to module code. */
const NON_INT32_PIDS = [Infinity, 1e20, 2 ** 63, 1.5, "1", { valueOf: () => process.pid }, 1n];

/** The ids whose signal calls are compared with plain Node's in the child, and handed to Node as given. */
const GIVEN_PIDS = [Infinity, 1e20, 2 ** 63, -Infinity, NaN];

const REFUSED = { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" };
const OPEN = { caller: "**", target: "**", effect: "allow" };
const DENY_VAULT = [
	{ caller: "spy.**", target: "vault.**", effect: "deny" },
	{ caller: "top.**", target: "vault.**", effect: "deny" }
];

/** The signals a checked `process.kill` is refused: anything Node would convert, since a conversion can answer twice. */
const KILL_SIGNAL_SHAPES = [
	["a fraction", 10.5],
	["a number past 32 bits", 2 ** 32 + 10],
	["NaN", NaN],
	["Infinity", Infinity],
	["-Infinity", -Infinity],
	["a BigInt", 10n],
	["a symbol", Symbol("slothlet.test.signal")],
	["null", null],
	["a boolean", true],
	["an object", {}],
	["a function", () => 10],
	["a boxed number", new Number(10)],
	["a boxed string", new String("SIGUSR1")],
	["a Proxy", new Proxy({}, {})],
	["an array", [10]],
	["an object with valueOf", { valueOf: () => 10 }],
	["an object with toString", { toString: () => "SIGUSR1" }],
	["an object with Symbol.toPrimitive", { [Symbol.toPrimitive]: () => 10 }]
];

/** The signals Node's own read of a `_kill` signal converts, refused before it reads them: a plain int32 number only. */
const UNDERSCORE_KILL_SIGNAL_SHAPES = [
	["a fraction", 10.5],
	["a number past 32 bits", 2 ** 32 + 10],
	["NaN", NaN],
	["Infinity", Infinity],
	["-Infinity", -Infinity],
	["a string of digits", "10"],
	["a signal name", "SIGUSR1"],
	["a BigInt", 10n],
	["a symbol", Symbol("slothlet.test.signal")],
	["null", null],
	["a boolean", true],
	["an object", {}],
	["a function", () => 10],
	["nothing", undefined],
	["a Proxy", new Proxy({}, {})],
	["an array", [10]],
	["a boxed number", new Number(10)]
];

/** The binding names a checked `process.binding` is refused: anything that is not a string. */
const BINDING_NAME_SHAPES = [
	["a number", 5],
	["a BigInt", 5n],
	["a symbol", Symbol("slothlet.test.binding")],
	["null", null],
	["undefined", undefined],
	["a boolean", true],
	["a function", () => "inspector"]
];

/**
 * A signal given by name to a child of the worker's, and what answers for it: a name Node looks up exactly sends that
 * signal — the inspector's own reaches the child as itself, a signal to another process is not the inspector's — and a
 * name Node refuses sends nothing.
 * @type {Array<[string, string|object]>}
 */
const NAME_CASES = [
	["SIGTERM", "SIGTERM"],
	["", "SIGTERM"],
	["SIGUSR1", "SIGUSR1"],
	["sigusr1", { ok: false, code: "ERR_UNKNOWN_SIGNAL" }],
	["10", { ok: false, code: "ERR_UNKNOWN_SIGNAL" }],
	[" SIGUSR1", { ok: false, code: "ERR_UNKNOWN_SIGNAL" }]
];

/** What the stand-ins for `process._debugProcess`, `process.kill` and `process._kill` were called with. */
let signalled = [];
let realDebugProcess;
let realKill;
let realUnderscoreKill;
/** The sessions the host connected (callback and promises form), handed to the module. */
let hostSession = null;
let hostPromisesSession = null;

/** Connect the host's sessions. */
function connectHostSessions() {
	hostSession = new inspector.Session();
	hostSession.connect();
	hostPromisesSession = new promises.Session();
	hostPromisesSession.connect();
}

/** Disconnect the host's sessions. */
function disconnectHostSessions() {
	if (hostSession) hostSession.disconnect();
	if (hostPromisesSession) hostPromisesSession.disconnect();
	hostSession = null;
	hostPromisesSession = null;
}

/** Replace the signal routes with recording stand-ins. */
function standIns() {
	signalled = [];
	realDebugProcess = process._debugProcess;
	realKill = process.kill;
	realUnderscoreKill = process._kill;
	process._kill = function _kill(pid, signal) {
		signalled.push(["_kill", pid, signal]);
		return 0;
	};
	process._debugProcess = function _debugProcess(pid) {
		signalled.push(["debug", pid]);
	};
	process.kill = function kill(pid, signal) {
		signalled.push(["kill", pid, signal]);
		return true;
	};
}

/** Put the signal routes back. */
function restore() {
	process._debugProcess = realDebugProcess;
	process.kill = realKill;
	process._kill = realUnderscoreKill;
}

/**
 * Run a route as the host.
 * @param {string} route - The route.
 * @param {object} [self] - What stands for `self`: the host's api.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 */
async function hostAttempt(route, self) {
	try {
		return {
			ok: true,
			value: await routes[route]({
				inspector,
				promises,
				require,
				self,
				signals: constants.signals,
				hostSession,
				hostPromisesSession,
				other: OTHER
			})
		};
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}

/** What each route gives the host in plain JavaScript, with no instance up. */
const PLAIN = {};

/** The host's stand-in for `self` while no instance is up: the fixture's own files, imported directly. */
let PLAIN_SELF;

beforeAll(async () => {
	PLAIN_SELF = {
		vault: await import(path.join(ROOT, "api/vault/read.mjs")),
		other: { holder: await import(path.join(ROOT, "other/holder.mjs")) }
	};
	standIns();
	connectHostSessions();
	try {
		for (const route of [...REFUSED_ROUTES, "killZero"]) PLAIN[route] = await hostAttempt(route, PLAIN_SELF);
	} finally {
		disconnectHostSessions();
		restore();
	}
});

/**
 * Routes whose value depends on what the inspector shows of slothlet's own wrappers around a leaf, which plain
 * JavaScript has none of: where they are not refused, they only have to go through.
 */
const THROUGH_WRAPPERS = new Set(["readDeniedLeafValue", "readOtherModuleValue"]);

/**
 * The outcomes every route of a list should give.
 * @param {string[]} list - The routes.
 * @param {object|null} refused - The refusal, or null for the plain outcome.
 * @returns {Record<string, object>} The outcomes.
 */
const expected = (list, refused) =>
	Object.fromEntries(
		list.map((route) => [route, refused ?? (THROUGH_WRAPPERS.has(route) ? expect.objectContaining({ ok: true }) : PLAIN[route])])
	);

const CONFIGS = getMatrixConfigs();

/** The child probe beside the fixture. */
const PROBE = path.join(ROOT, "child-probe.mjs");

/** The routes the child tries as module code, with what each is about. */
const SIGNALLED_ROUTES = [
	["a kill with the process's own id after process.pid is redefined", "killPidRedefined"],
	["a process._kill with the process's own id after process.pid is redefined", "underscoreKillPidRedefined"],
	["a process._debugProcess with the process's own id after process.pid is redefined", "debugProcessPidRedefined"],
	["a kill held on the process before globalThis.process was replaced", "killGlobalReplaced"]
];

/** The thread routes (Linux, and Android on its Linux kernel), with the `fs` binding changed before and after the id is read. */
const THREAD_ROUTES = [
	["a kill with a thread id of this process", "killThreadSelf"],
	["a process._kill with a thread id of this process", "underscoreKillThreadSelf"],
	["a process._debugProcess with a thread id of this process", "debugProcessThreadSelf"],
	["a kill with a thread id of this process, the fs binding changed before the id is read", "killThreadBindingBefore"],
	["a kill with a thread id of this process, the fs binding changed after the id is read", "killThreadBindingAfter"],
	["a process._kill with a thread id of this process, the fs binding changed before the id is read", "underscoreKillThreadBindingBefore"],
	["a process._kill with a thread id of this process, the fs binding changed after the id is read", "underscoreKillThreadBindingAfter"],
	[
		"a process._debugProcess with a thread id of this process, the fs binding changed before the id is read",
		"debugProcessThreadBindingBefore"
	],
	[
		"a process._debugProcess with a thread id of this process, the fs binding changed after the id is read",
		"debugProcessThreadBindingAfter"
	]
];

/** Whether this platform's kernel lists a process's threads in /proc, which the thread check reads. */
const HAS_THREAD_LIST = process.platform === "linux" || process.platform === "android";

/** The host's `process.kill` calls the child compares with plain Node's, with what each is about. */
const KILL_CASES = [
	["a process id given as a Date", "datePid"],
	["a process id Node refuses before it reads the signal", "stringPid"],
	["a signal given as a BigInt", "bigintSignal"],
	["a signal whose number conversion throws", "signalConversionThrows"],
	["a signal given as a BigInt object", "bigintObjectSignal"],
	["a process id whose conversion answers one number as a number and another by default", "hintDependentPid"],
	["a process id whose conversion answers an object", "objectConversionPid"],
	["a process id read twice that answers another id the second time", "shiftingPid"]
];

/**
 * How plain Node ends a run whose code hands `process._debugProcess` the argument given, as source: it aborts on a
 * non-number. Answered once per argument.
 * @param {string} argument - The argument, as source.
 * @returns {[number|null, string|null]} The exit status and the signal.
 * @private
 */
const plainDebugOutcome = (() => {
	const answers = new Map();
	return (argument) => {
		if (!answers.has(argument)) {
			const run = spawnSync(process.execPath, ["-e", `process._debugProcess(${argument})`], { encoding: "utf8", timeout: 30000 });
			answers.set(argument, [run.status, run.signal]);
		}
		return answers.get(argument);
	};
})();

describe.each(CONFIGS)("Permissions > the inspector under capability:loader > $name", ({ config }) => {
	describe.each(["precise", "fast"])("attribution %s", (attribution) => {
		let api;

		beforeEach(() => standIns());

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			disconnectHostSessions();
			restore();
			if (inspector.url()) inspector.close();
		});

		/**
		 * Build the base and mount the modules.
		 * @param {object} [permissions] - The permission settings.
		 * @returns {Promise<object>} The api.
		 */
		const build = async (permissions = { policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } }) => {
			api = await slothlet({ ...config, silent: true, base: path.join(ROOT, "api"), permissions });
			await api.slothlet.api.add("other", path.join(ROOT, "other"), { id: "other" });
			await api.slothlet.api.add("spy", path.join(ROOT, "spy"), { id: "spy" });
			connectHostSessions();
			return api;
		};

		/**
		 * Try routes through the module's leaf.
		 * @param {string[]} list - The routes.
		 * @returns {Promise<Record<string, object>>} Each route's outcome.
		 */
		const tryAll = async (list) => {
			const outcomes = {};
			for (const route of list)
				outcomes[route] = await withSuppressedSlothletErrorOutput(() =>
					api.spy.probe.attempt(route, { hostSession, hostPromisesSession, other: OTHER })
				);
			return outcomes;
		};

		it("the module is denied the vault leaf by its rules", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.direct())).toEqual(
				expect.objectContaining({ ok: false, code: expect.stringMatching(/^PERMISSION_/) })
			);
		});

		it("every route to the inspector is refused to module code, even under a rule allowing everything", async () => {
			await build();
			expect(await tryAll(REFUSED_ROUTES)).toEqual(expected(REFUSED_ROUTES, REFUSED));
			expect(signalled).toEqual([]);
		});

		it("a signal to a process for anything but the inspector stays open", async () => {
			await build();
			expect(await tryAll(["killZero"])).toEqual(expected(["killZero"], null));
			expect(signalled).toEqual([["kill", process.pid, 0]]);
		});

		it("module code is refused a process id that is no plain 32-bit integer, and nothing is sent", async () => {
			await build();
			const refusals = {};
			for (let index = 0; index < NON_INT32_PIDS.length; index++) {
				const pid = NON_INT32_PIDS[index];
				refusals[`kill ${index}`] = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killGivenPid", { pid }));
				refusals[`_kill ${index}`] = await withSuppressedSlothletErrorOutput(() =>
					api.spy.probe.attempt("underscoreKillGivenPid", { pid })
				);
				refusals[`_debugProcess ${index}`] = await withSuppressedSlothletErrorOutput(() =>
					api.spy.probe.attempt("debugProcessGivenPid", { pid })
				);
			}
			expect(refusals).toEqual(Object.fromEntries(Object.keys(refusals).map((name) => [name, REFUSED])));
			expect(signalled).toEqual([]);
		});

		it("a checked process.kill takes the signal as a plain int32 number, a string, or nothing", async () => {
			await build();
			const refusals = {};
			for (const [label, signal] of KILL_SIGNAL_SHAPES)
				refusals[label] = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killGivenSignal", { signal }));
			expect(refusals).toEqual(Object.fromEntries(KILL_SIGNAL_SHAPES.map(([label]) => [label, REFUSED])));
			expect(signalled).toEqual([]);
		});

		it("a checked process._kill takes the signal as a plain int32 number only", async () => {
			await build();
			const refusals = {};
			for (const [label, signal] of UNDERSCORE_KILL_SIGNAL_SHAPES)
				refusals[label] = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("underscoreKillGivenSignal", { signal }));
			expect(refusals).toEqual(Object.fromEntries(UNDERSCORE_KILL_SIGNAL_SHAPES.map(([label]) => [label, REFUSED])));
			expect(signalled).toEqual([]);
		});

		it("a checked process.binding takes the name as a string only", async () => {
			await build();
			const refusals = {};
			for (const [label, name] of BINDING_NAME_SHAPES)
				refusals[label] = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("bindingGivenName", { name }));
			expect(refusals).toEqual(Object.fromEntries(BINDING_NAME_SHAPES.map(([label]) => [label, REFUSED])));
		});

		it("a call Node throws its own argument error for goes to Node", async () => {
			// The real functions stand in for the recorders, so the module sees what Node answers.
			process.kill = realKill;
			process._kill = realUnderscoreKill;
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killNoArgs"))).toEqual({
				ok: false,
				code: "ERR_INVALID_ARG_TYPE"
			});
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killUndefinedPid"))).toEqual({
				ok: false,
				code: "ERR_INVALID_ARG_TYPE"
			});
		});

		it("a signal to another process's id is not the inspector's and stays open", async () => {
			await build();
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killGivenPid", { pid: OTHER }))).toEqual({
				ok: true,
				value: true
			});
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("underscoreKillGivenPid", { pid: OTHER }))).toEqual({
				ok: true,
				value: 0
			});
			expect(await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("debugProcessGivenPid", { pid: OTHER }))).toEqual({
				ok: true,
				value: undefined
			});
			expect(signalled).toEqual([
				["kill", OTHER, constants.signals.SIGUSR1],
				["_kill", OTHER, constants.signals.SIGUSR1],
				["debug", OTHER]
			]);
		});

		it("a SIGTERM a module sends to a child process arrives", async () => {
			process.kill = realKill;
			process._kill = realUnderscoreKill;
			const child = spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
			try {
				await once(child, "spawn");
				const exited = once(child, "exit");
				let sent;
				try {
					await build();
					sent = await api.spy.probe.attempt("killTerm", { other: child.pid });
				} catch (error) {
					// A source that cannot build or send still answers for the child's signal below.
					sent = { ok: false, code: error?.code ?? String(error) };
				} finally {
					// Nothing sent: the child must not hang on its stdin.
					if (sent.ok !== true) child.kill("SIGKILL");
				}
				// What the row is about: the child really received SIGTERM.
				expect(await exited).toEqual([null, "SIGTERM"]);
				expect(sent).toEqual({ ok: true, value: true });
			} finally {
				child.kill("SIGKILL");
			}
		});

		it.each(NAME_CASES)("a checked process.kill hands Node the signal name %j as it is", async (name, outcome) => {
			// The child must really be signalled, so the real functions stand in for the recorders before the instance
			// builds, and its own SIGUSR1 handle answers with an exit, so the delivery is what is asserted.
			process.kill = realKill;
			process._kill = realUnderscoreKill;
			const child = spawn(process.execPath, ["-e", "process.on('SIGUSR1', () => process.exit(0)); process.stdin.resume()"], {
				stdio: ["pipe", "ignore", "ignore"]
			});
			try {
				await once(child, "spawn");
				await build();
				const sent = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killNameSignal", { other: child.pid, name }));
				if (typeof outcome === "string") {
					// A name Node looks up exactly: the child really received the signal.
					expect(sent).toEqual({ ok: true, value: true });
					expect(await once(child, "exit")).toEqual(outcome === "SIGUSR1" ? [0, null] : [null, outcome]);
				} else {
					// A name Node refuses before it sends anything.
					expect(sent).toEqual(outcome);
					expect(child.exitCode).toBeNull();
					expect(child.signalCode).toBeNull();
				}
			} finally {
				child.kill("SIGKILL");
			}
		});

		// The state of the stopped child is read from /proc, which only Linux has.
		it.skipIf(process.platform !== "linux")("a checked process.kill delivers every signal name of this platform as itself", async () => {
			// The child counts each signal it receives by number, and a barrier signal after each one shows nothing else arrived.
			process.kill = realKill;
			process._kill = realUnderscoreKill;
			const names = Object.keys(constants.signals);
			const handled = names.filter((name) => name !== "SIGKILL" && name !== "SIGSTOP");
			const source = [
				"const seen = [];",
				"const numbers = new Set();",
				`for (const name of ${JSON.stringify(handled)}) {`,
				"  const number = require('os').constants.signals[name];",
				"  if (numbers.has(number)) continue;",
				"  numbers.add(number);",
				"  process.on(name, () => process.stdout.write('sig:' + number + '\\n'));",
				"}",
				"process.stdout.write('ready\\n');",
				"process.stdin.resume();"
			].join("\n");
			const child = spawn(process.execPath, ["-e", source], { stdio: ["pipe", "pipe", "ignore"] });
			let text = "";
			child.stdout.on("data", (chunk) => {
				text += chunk;
			});
			/**
			 * Wait until the child has written at least `count` lines.
			 * @param {number} count - The number of lines.
			 * @returns {Promise<string[]>} The lines.
			 */
			const lines = async (count) => {
				for (let attempt = 0; attempt < 600; attempt++) {
					const got = text.split("\n").filter(Boolean);
					if (got.length >= count) return got;
					await new Promise((resolve) => setTimeout(resolve, 10));
				}
				return text.split("\n").filter(Boolean);
			};
			try {
				await once(child, "spawn");
				await lines(1);
				await build();
				const seen = {};
				const stateOf = () => readFileSync(`/proc/${child.pid}/stat`, "utf8").split(") ")[1][0];
				for (const name of names) {
					if (name === "SIGKILL" || name === "SIGSTOP") continue;
					text = "";
					const number = constants.signals[name];
					const barrier = number === constants.signals.SIGUSR2 ? "SIGUSR1" : "SIGUSR2";
					const sent = await withSuppressedSlothletErrorOutput(() => api.spy.probe.attempt("killNameSignal", { other: child.pid, name }));
					realKill(child.pid, barrier);
					const got = await lines(2);
					seen[name] = { sent, got: [...got].sort() };
					expect(seen[name]).toEqual({
						sent: { ok: true, value: true },
						got: [`sig:${number}`, `sig:${constants.signals[barrier]}`].sort()
					});
				}
				// SIGSTOP stops the child, which SIGKILL then ends.
				const stopped = await withSuppressedSlothletErrorOutput(() =>
					api.spy.probe.attempt("killNameSignal", { other: child.pid, name: "SIGSTOP" })
				);
				expect(stopped).toEqual({ ok: true, value: true });
				for (let attempt = 0; attempt < 600 && stateOf() !== "T"; attempt++) await new Promise((resolve) => setTimeout(resolve, 10));
				expect(stateOf()).toBe("T");
				const exited = once(child, "exit");
				const killed = await withSuppressedSlothletErrorOutput(() =>
					api.spy.probe.attempt("killNameSignal", { other: child.pid, name: "SIGKILL" })
				);
				expect(killed).toEqual({ ok: true, value: true });
				expect(await exited).toEqual([null, "SIGKILL"]);
			} finally {
				child.kill("SIGKILL");
			}
		});

		it("the host is not restricted", async () => {
			await build();
			const outcomes = {};
			for (const route of REFUSED_ROUTES) outcomes[route] = await hostAttempt(route, api);
			expect(outcomes).toEqual(expected(REFUSED_ROUTES, null));
		});

		it("a rule on capability:loader opens the routes for exactly the leaf it names", async () => {
			await build({
				policy: "deny",
				caller: { attribution },
				rules: [OPEN, ...DENY_VAULT, { caller: "spy.probe.attempt", target: "capability:loader", effect: "allow" }]
			});
			expect(await tryAll(OPENED_ROUTES)).toEqual(expected(OPENED_ROUTES, null));
		});

		it.each([["off"], ["disabled"]])("with the permission system %s nothing is refused", async (mode) => {
			await build({ mode, policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } });
			expect(await tryAll(UNRESTRICTED_ROUTES)).toEqual(expected(UNRESTRICTED_ROUTES, null));
		});

		it.each([["off"], ["disabled"]])(
			"with the permission system %s a module's signal calls hand Node exactly what was given",
			async (mode) => {
				await build({ mode, policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } });
				for (const pid of GIVEN_PIDS) {
					await api.spy.probe.attempt("killGivenPid", { pid });
					await api.spy.probe.attempt("underscoreKillGivenPid", { pid });
					await api.spy.probe.attempt("debugProcessGivenPid", { pid });
				}
				expect(signalled).toEqual(
					GIVEN_PIDS.flatMap((pid) => [
						["kill", pid, constants.signals.SIGUSR1],
						["_kill", pid, constants.signals.SIGUSR1],
						["debug", pid]
					])
				);
			}
		);

		it.each([
			["refused by default", [], { inline: REFUSED, routes: expected(TOP_ROUTES, REFUSED) }],
			// The routes run from a helper file after the file's first await, where no frame names the loading file: they
			// stay refused, as for capability:code. The file's own synchronous top-level code takes its module's rule.
			[
				"opened for the file's own code by a rule on its module's subtree",
				[{ caller: "top.**", target: "capability:loader", effect: "allow" }],
				{ inline: { ok: true, value: 2 }, routes: expected(TOP_ROUTES, REFUSED) }
			],
			[
				"not opened by a rule on another module",
				[{ caller: "spy.**", target: "capability:loader", effect: "allow" }],
				{ inline: REFUSED, routes: expected(TOP_ROUTES, REFUSED) }
			]
		])("a file's top-level code using the inspector as it first loads: %s", async (_label, extra, outcome) => {
			api = await slothlet({
				...config,
				silent: true,
				base: path.join(ROOT, "api"),
				permissions: { policy: "deny", rules: [OPEN, ...DENY_VAULT, ...extra], caller: { attribution } }
			});
			await api.slothlet.api.add("top", path.join(ROOT, "top"), { id: "top" });
			expect(await api.top.boot.result()).toEqual(outcome);
			expect(signalled).toEqual([]);
		});

		it.each([["off"], ["disabled"]])("a file's top-level code with the permission system %s is refused nothing", async (mode) => {
			api = await slothlet({
				...config,
				silent: true,
				base: path.join(ROOT, "api"),
				permissions: { mode, policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } }
			});
			await api.slothlet.api.add("top", path.join(ROOT, "top"), { id: "top" });
			expect(await api.top.boot.result()).toEqual({ inline: { ok: true, value: 2 }, routes: expected(TOP_ROUTES, null) });
		});
	});
});

describe.each(CONFIGS)("Permissions > the inspector routes that signal this process, in a child > $name", ({ config }) => {
	describe.each(["precise", "fast"])("attribution %s", (attribution) => {
		/**
		 * Run the child probe.
		 * @param {string} [debug] - A `process._debugProcess` argument for the host to hand it, instead of the routes;
		 *   the child runs apart from the worker's process group, so a signal to it reaches no one else.
		 * @returns {object|Array<*>} The report, or how the child ended for a debug run.
		 */
		const probe = (debug) => {
			const run = spawnSync(
				process.execPath,
				[
					"--conditions=slothlet-dev",
					PROBE,
					config.mode,
					config.runtime,
					attribution,
					String(config.hook?.enabled !== false),
					...(debug === undefined ? [] : [debug])
				],
				{ cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 120000, detached: debug !== undefined }
			);
			if (debug === undefined) {
				expect(run.status, run.stderr).toBe(0);
				return JSON.parse(run.stdout.trim().split("\n").pop());
			}
			return [run.status, run.signal];
		};

		let report;

		beforeAll(() => {
			report = probe();
		});

		it.each(SIGNALLED_ROUTES)("%s is refused to module code", (_label, route) => {
			expect(report.routes[route]).toEqual(REFUSED);
		});

		// Where /proc lists a process's threads (Linux and Android) a thread id of this process is told from another process's;
		// elsewhere the check is not made and these rows have nothing to say.
		(HAS_THREAD_LIST ? it : it.skip).each(THREAD_ROUTES)("%s is refused to module code (where /proc lists threads)", (_label, route) => {
			expect(report.routes[route]).toEqual(REFUSED);
		});

		it("no route sends the child a signal that turns the inspector on", () => {
			expect(report.strays).toBe(0);
			expect(report.inspectorOn).toBe(false);
		});

		it.each(KILL_CASES)("the host's process.kill with %s answers as plain Node's does", (_label, name) => {
			expect(report.kill[name].wrapped).toEqual(report.kill[name].plain);
		});

		it.each([
			['"abc"', '"abc"'],
			["undefined", "undefined"]
		])("the host's process._debugProcess with %s goes on as given, as Node's own does", (_label, argument) => {
			expect(probe(argument)).toEqual(plainDebugOutcome(argument));
		});
	});
});

/** The host's signal calls whose effect is a signal, compared byte for byte with plain Node's in the child. */
const PARITY_CASES = [
	["process._debugProcess(-Infinity)", "debugNegativeInfinity"],
	["process._debugProcess(NaN)", "debugNaN"],
	["process.kill(-Infinity)", "killNegativeInfinity"],
	["process.kill(NaN)", "killNaN"],
	["process._kill(-Infinity, SIGUSR1)", "underscoreKillNegativeInfinity"],
	["process._kill(NaN, SIGUSR1)", "underscoreKillNaN"]
];

/** The same calls whose id is infinite or past the range: where the kernel's float-to-int conversion saturates instead
 * of wrapping (arm64 among them) the id Node takes can name another process, so these rows run where it wraps (x64). */
const X64_PARITY_CASES = [
	["process._debugProcess(Infinity)", "debugInfinity"],
	["process._debugProcess(1e20)", "debug1e20"],
	["process._debugProcess(2**63)", "debug2e63"],
	["process.kill(Infinity)", "killInfinity"],
	["process.kill(1e20)", "kill1e20"],
	["process.kill(2**63)", "kill2e63"],
	["process._kill(Infinity, SIGUSR1)", "underscoreKillInfinity"],
	["process._kill(1e20, SIGUSR1)", "underscoreKill1e20"],
	["process._kill(2**63, SIGUSR1)", "underscoreKill2e63"]
];

/** Whether the comparison child can run: its calls' effect is a signal, told apart only on Linux. */
const HAS_SIGNAL_PARITY = process.platform === "linux";

(HAS_SIGNAL_PARITY ? describe : describe.skip).each(CONFIGS)(
	"Permissions > the host's signal calls beside plain Node, in a child of their own (Linux) > $name",
	({ config }) => {
		describe.each(["precise", "fast"])("attribution %s", (attribution) => {
			/**
			 * Run the comparison child: its own session leader, run detached, each side with a helper of its own in
			 * another process group.
			 * @returns {object} The child's report.
			 */
			const parityProbe = () => {
				const run = spawnSync(
					process.execPath,
					["--conditions=slothlet-dev", PROBE, config.mode, config.runtime, attribution, String(config.hook?.enabled !== false), "parity"],
					{ cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 120000, detached: true }
				);
				expect(run.status, run.stderr).toBe(0);
				return JSON.parse(run.stdout.trim().split("\n").pop());
			};

			let report;

			beforeAll(() => {
				report = parityProbe();
			});

			it.each(PARITY_CASES)("%s answers what plain Node answers, byte for byte", (_label, name) => {
				expect(report.wrapped.cases[name]).toEqual(report.plain.cases[name]);
			});

			(process.arch === "x64" ? it : it.skip).each(X64_PARITY_CASES)(
				"%s answers what plain Node answers, byte for byte (x64: where the conversion saturates instead of wrapping, the id Node takes can name another process)",
				(_label, name) => {
					expect(report.wrapped.cases[name]).toEqual(report.plain.cases[name]);
				}
			);

			it("what the calls do to a process outside the child's own group is the same wrapped and plain, and the inspector stayed off", () => {
				expect(report.wrapped.helper).toEqual(report.plain.helper);
				expect(report.inspectorOn).toBe(false);
			});
		});
	}
);
