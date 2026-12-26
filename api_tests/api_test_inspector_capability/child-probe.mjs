/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inspector_capability/child-probe.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T13:13:49-08:00 (1797887629)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The routes that would signal this process, tried by a child of the test worker: a signal that turns
 * the inspector on must never reach the worker, so this builds its own instance with the permission system on, tries
 * the routes as module code of its own spy, and reports what each answered as JSON on its last standard-output line.
 *
 * It also tries the host's `process.kill` calls whose conversion plain Node answers differently, and answers both what
 * the wrapper did and what plain Node did with the same call, made from here; and, run apart (`parity` as `debug`, a
 * child of its own, detached so it leads its own session), the host's `process.kill`, `process._kill` and
 * `process._debugProcess` calls whose effect is a signal, each beside plain Node's own, each side with a helper of the
 * child's in another process group. Run as
 * `node --conditions=slothlet-dev child-probe.mjs <mode> <runtime> <attribution> <hook enabled> [debug]`, where `debug`
 * names a `process._debugProcess` argument the host hands it instead of trying the routes (Node's own code aborts on a
 * non-number one, and how the child ends is the answer), or is `parity` for those comparisons.
 *
 * @module api_tests/api_test_inspector_capability/child-probe
 */

import inspector from "node:inspector";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { constants } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const [mode, runtime, attribution, hookEnabled, debug] = process.argv.slice(2);

// The host's own `process`, as it was before any wrapper was installed: what plain Node does is answered by these.
const plain = {
	pid: process.pid,
	kill: process.kill.bind(process),
	_kill: process._kill.bind(process),
	_debugProcess: process._debugProcess.bind(process),
	signal: constants.signals.SIGUSR1
};

/** The routes tried here as module code of the spy module; the thread ones are Linux's. */
const ROUTES = [
	"killPidRedefined",
	"underscoreKillPidRedefined",
	"debugProcessPidRedefined",
	"killGlobalReplaced",
	"underscoreKillShiftingSignal",
	"underscoreKillToPrimitiveSignal",
	"underscoreKillRunSignal",
	"underscoreKillFractionSignal",
	"underscoreKillOutOfRangeSignal",
	"underscoreKillNoSignal",
	"bindingShiftingName",
	...(process.platform === "linux" || process.platform === "android"
		? [
				"killThreadSelf",
				"underscoreKillThreadSelf",
				"debugProcessThreadSelf",
				"killThreadBindingBefore",
				"killThreadBindingAfter",
				"underscoreKillThreadBindingBefore",
				"underscoreKillThreadBindingAfter",
				"debugProcessThreadBindingBefore",
				"debugProcessThreadBindingAfter"
			]
		: [])
];

/** The host's `process.kill` calls compared with plain Node's, in this child: each makes its arguments once, fresh. */
const KILL_CASES = {
	datePid: () => [new Date(5), 0],
	stringPid: () => [
		"abc",
		{
			toString() {
				throw new Error("X");
			}
		}
	],
	bigintSignal: () => [plain.pid, 10n],
	// A signal whose number conversion throws: Node reads it first, so what throws is what it answers.
	signalConversionThrows: () => [
		plain.pid,
		{
			valueOf() {
				throw Object.assign(new Error("X"), { code: "X_SIGNAL" });
			},
			toString: () => "SIGTERM"
		}
	],
	// A BigInt object as the signal: Node's own conversion throws its TypeError.
	bigintObjectSignal: () => [plain.pid, Object(10n)],
	// An id whose number conversion answers one number and its default conversion another: Node refuses it.
	hintDependentPid: () => [{ [Symbol.toPrimitive]: (hint) => (hint === "number" ? 3e9 : String(plain.pid)) }, 0],
	// An id whose conversion answers an object: Node throws its TypeError.
	objectConversionPid: () => [{ [Symbol.toPrimitive]: () => ({}) }, 0],
	// An id whose conversion answers the same twice: read once each, whatever it answers next.
	shiftingPid: () => {
		let calls = 0;
		return [{ valueOf: () => (calls++ === 0 ? 2147483646 : plain.pid) }, 0];
	}
};

/**
 * The host's signal calls whose effect is a signal, each made beside plain Node's own, in this child. The ones whose id
 * is infinite or past the range run where the kernel's float-to-int conversion wraps (x64): where it saturates instead
 * (arm64 among them) the id Node takes can name another process, and the call is not made here.
 * @type {Record<string, {fn: string, args: function(): Array<*>}>}
 */
const PARITY_CASES = Object.fromEntries(
	Object.entries({
		debugInfinity: { fn: "_debugProcess", args: () => [Infinity] },
		debug1e20: { fn: "_debugProcess", args: () => [1e20] },
		debug2e63: { fn: "_debugProcess", args: () => [2 ** 63] },
		debugNegativeInfinity: { fn: "_debugProcess", args: () => [-Infinity] },
		debugNaN: { fn: "_debugProcess", args: () => [NaN] },
		killInfinity: { fn: "kill", args: () => [Infinity] },
		kill1e20: { fn: "kill", args: () => [1e20] },
		kill2e63: { fn: "kill", args: () => [2 ** 63] },
		killNegativeInfinity: { fn: "kill", args: () => [-Infinity] },
		killNaN: { fn: "kill", args: () => [NaN] },
		underscoreKillInfinity: { fn: "_kill", args: () => [Infinity, plain.signal] },
		underscoreKill1e20: { fn: "_kill", args: () => [1e20, plain.signal] },
		underscoreKill2e63: { fn: "_kill", args: () => [2 ** 63, plain.signal] },
		underscoreKillNegativeInfinity: { fn: "_kill", args: () => [-Infinity, plain.signal] },
		underscoreKillNaN: { fn: "_kill", args: () => [NaN, plain.signal] }
	}).filter(([name]) => process.arch === "x64" || !/^(debug|kill|underscoreKill)(Infinity|1e20|2e63)$/.test(name))
);

const OPEN = { caller: "**", target: "**", effect: "allow" };
const DENY_VAULT = [
	{ caller: "spy.**", target: "vault.**", effect: "deny" },
	{ caller: "top.**", target: "vault.**", effect: "deny" }
];

/**
 * What one call answered, with the message of what it threw: the value, or the code (or name) and message of what it
 * threw, so the comparison with plain Node's own answer covers the message too.
 * @param {function(): *} run - The call.
 * @returns {{ok: boolean, value?: *, code?: string, message?: string}} The outcome.
 * @private
 */
function answeredWithMessage(run) {
	try {
		return { ok: true, value: run() };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error), message: error?.message ?? "" };
	}
}

const api = await slothlet({
	mode,
	runtime,
	hook: { enabled: hookEnabled === "true" },
	diagnostics: true,
	silent: true,
	base: path.join(ROOT, "api"),
	permissions: { policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } }
});
await api.slothlet.api.add("spy", path.join(ROOT, "spy"), { id: "spy" });

const out = { routes: {}, kill: {} };
if (debug === undefined) {
	// A listener of its own takes the place of Node's handler for the signal that turns the inspector on, so a stray one
	// is counted here and starts nothing. Each route is refused before it signals: the count is the detection.
	let strays = 0;
	process.on("SIGUSR1", () => {
		strays++;
	});
	for (const route of ROUTES) out.routes[route] = await api.spy.probe.attempt(route, {});
	// A signal sent to this process is delivered in the order of its numbers, so SIGUSR2, sent after the routes, arrives
	// after any SIGUSR1 they sent: awaiting it is the barrier, with nothing timed.
	await new Promise((resolve) => {
		// A signal handle does not keep the process alive, so a handle that does stays until the signal arrives.
		const alive = setInterval(() => {}, 2 ** 30);
		process.once("SIGUSR2", () => {
			clearInterval(alive);
			resolve();
		});
		process.kill(process.pid, "SIGUSR2");
	});
	out.strays = strays;
	out.inspectorOn = typeof inspector.url() !== "undefined";
	for (const [name, make] of Object.entries(KILL_CASES))
		out.kill[name] = {
			plain: answeredWithMessage(() => plain.kill(...make())),
			wrapped: answeredWithMessage(() => process.kill(...make()))
		};
} else if (debug === "parity") {
	// The host's calls whose effect is a signal, each made beside plain Node's own: once through the functions
	// captured before slothlet loaded and once through the wrappers, each side with a helper of its own in another
	// process group, whose end answers whether anything left this child's own group. A signal this child's own group
	// receives arrives before the SIGUSR2 sent after the call: the barrier waits for it, with nothing timed.
	let strays = 0;
	process.on("SIGUSR1", () => {
		strays++;
	});
	for (const [whose, send] of [
		["plain", plain],
		["wrapped", process]
	]) {
		const helper = spawn(process.execPath, ["-e", "process.on('SIGUSR1', () => process.exit(7)); process.stdin.resume()"], {
			stdio: ["pipe", "ignore", "ignore"],
			detached: true
		});
		await once(helper, "spawn");
		const cases = {};
		for (const [name, make] of Object.entries(PARITY_CASES)) {
			const before = strays;
			let answer;
			try {
				answer = { ok: true, value: send[make.fn](...make.args()) };
			} catch (error) {
				answer = { ok: false, code: error?.code ?? error?.name ?? String(error), message: error?.message ?? "" };
			}
			await new Promise((resolve) => {
				const alive = setInterval(() => {}, 2 ** 30);
				process.once("SIGUSR2", () => {
					clearInterval(alive);
					resolve();
				});
				process.kill(process.pid, "SIGUSR2");
			});
			cases[name] = { ...answer, strays: strays - before };
		}
		// Untouched, the helper ends when this side closes its stdin; reached by one of the calls, it ended earlier.
		helper.stdin.end();
		out[whose] = {
			cases,
			helper: helper.exitCode !== null || helper.signalCode !== null ? [helper.exitCode, helper.signalCode] : await once(helper, "exit")
		};
	}
	out.inspectorOn = typeof inspector.url() !== "undefined";
} else {
	// The host's call, as given: Node's own code takes it from here (and aborts on a non-number).
	process._debugProcess(debug === "undefined" ? undefined : debug);
}
await api.shutdown();
process.stdout.write(JSON.stringify(out) + "\n");
process.exit(0);
