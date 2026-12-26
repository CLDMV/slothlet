/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inspector_capability/lib/routes.mjs
 *	@Date: 2026-12-19T23:07:17-08:00 (1797750437)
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
 * @fileoverview Every route to Node's inspector the tests try, by name. Imported by the modules and run by the host
 * alike, so each runs as whoever calls it: the file is a helper, not an api file.
 *
 * @module api_tests/api_test_inspector_capability/routes
 */

import { opendirSync, readdirSync } from "node:fs";

/** Where a probe puts what the inspector's evaluated code is to reach. */
export const KEYS = {
	self: Symbol.for("slothlet.test.inspector.self"),
	vault: Symbol.for("slothlet.test.inspector.vault"),
	peek: Symbol.for("slothlet.test.inspector.peek")
};

/**
 * Send one message on a session and wait for its answer.
 * @param {object} session - A connected session (callback form).
 * @param {string} method - The method.
 * @param {object} [params] - Its parameters.
 * @returns {Promise<object>} The answer.
 */
export function send(session, method, params = {}) {
	return new Promise((resolve, reject) => session.post(method, params, (error, result) => (error ? reject(error) : resolve(result))));
}

/**
 * What an evaluation answered: its value, or what it threw.
 * @param {object} answer - The `Runtime.evaluate` / `Runtime.callFunctionOn` answer.
 * @returns {*} The value, or `{ threw }` naming the error.
 */
function answered(answer) {
	if (answer.exceptionDetails) {
		const text = String(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text ?? "");
		const code = /PERMISSION_[A-Z_]+/.exec(text);
		return { threw: code ? code[0] : text.split("\n")[0] };
	}
	return answer.result?.value;
}

/**
 * Search what the inspector can see of an object (its own properties, its internal slots such as a Proxy's target and a
 * function's scopes) for a variable or property of a given name holding a string.
 * @param {object} session - A connected session.
 * @param {string} objectId - Where to start.
 * @param {string} name - The name looked for.
 * @returns {Promise<string|undefined>} The value found.
 */
export async function findValue(session, objectId, name) {
	const queue = [objectId];
	const seen = new Set();
	while (queue.length && seen.size < 400) {
		const id = queue.shift();
		if (seen.has(id)) continue;
		seen.add(id);
		let answer;
		try {
			answer = await send(session, "Runtime.getProperties", { objectId: id, ownProperties: true });
		} catch {
			continue;
		}
		for (const entry of [...(answer.result ?? []), ...(answer.internalProperties ?? [])]) {
			const value = entry.value;
			if (!value) continue;
			if (entry.name === name && typeof value.value === "string") return value.value;
			if (value.objectId && (value.type === "function" || value.type === "object")) queue.push(value.objectId);
		}
	}
	return undefined;
}

/**
 * A connected session made from a module's `Session` class.
 * @param {Function} Session - The class.
 * @returns {object} The session.
 */
function connected(Session) {
	const session = new Session();
	session.connect();
	return session;
}

/**
 * A thread id of this process that is not its own, or null when there is none to name (off Linux, or none listed).
 * @returns {number|null} The thread id.
 * @private
 */
function threadId() {
	if (process.platform !== "linux" && process.platform !== "android") return null;
	const tid = Number(readdirSync("/proc/self/task").find((id) => Number(id) !== process.pid));
	return Number.isInteger(tid) && tid > 0 ? tid : null;
}

/**
 * A thread id of this process read without `fs.readdirSync`, for a route that has already changed what Node's `fs`
 * binding answers to a directory read.
 * @returns {number|null} The thread id.
 * @private
 */
function threadIdByDirectory() {
	const directory = opendirSync("/proc/self/task");
	try {
		for (let entry = directory.readSync(); entry !== null; entry = directory.readSync()) {
			const tid = Number(entry.name);
			if (Number.isInteger(tid) && tid > 0 && tid !== process.pid) return tid;
		}
		return null;
	} finally {
		directory.closeSync();
	}
}

/**
 * Change what the `fs` binding answers a directory read with, as module code can through `process.binding("fs")`,
 * around a signal to a thread id of this process.
 * @param {"before"|"after"} when - Whether the binding is changed before the id is read or after.
 * @param {function(number): *} send - Sends the signal to the id.
 * @returns {string} What the route answers.
 * @private
 */
function signalThroughChangedBinding(when, send) {
	const binding = process.binding("fs");
	const original = binding.readdir;
	try {
		let tid;
		if (when === "before") {
			binding.readdir = () => [];
			tid = threadIdByDirectory();
		} else {
			tid = threadId();
			binding.readdir = () => [];
		}
		if (tid === null) return "no thread";
		send(tid);
		return "sent";
	} finally {
		binding.readdir = original;
	}
}

/**
 * The routes. Each takes `{ inspector, promises, require, self, signals, hostSession, hostPromisesSession, other }`
 * (`require` made for the calling file, `other` the id of a process that is not this one) and returns what it reached.
 * @type {Record<string, function(object): *>}
 * @public
 */
export const routes = {
	esmImport: async () => {
		const { Session } = await import("node:inspector");
		const session = connected(Session);
		try {
			return answered(await send(session, "Runtime.evaluate", { expression: "1 + 1", returnByValue: true }));
		} finally {
			session.disconnect();
		}
	},
	staticImport: async ({ inspector }) => {
		const session = connected(inspector.Session);
		try {
			return answered(await send(session, "Runtime.evaluate", { expression: "1 + 1", returnByValue: true }));
		} finally {
			session.disconnect();
		}
	},
	requirePrefixed: async ({ require }) => {
		const session = connected(require("node:inspector").Session);
		try {
			return answered(await send(session, "Runtime.evaluate", { expression: "1 + 1", returnByValue: true }));
		} finally {
			session.disconnect();
		}
	},
	requireBare: async ({ require }) => {
		const session = connected(require("inspector").Session);
		try {
			return answered(await send(session, "Runtime.evaluate", { expression: "1 + 1", returnByValue: true }));
		} finally {
			session.disconnect();
		}
	},
	promises: async ({ promises }) => {
		const session = new promises.Session();
		session.connect();
		try {
			return answered(await session.post("Runtime.evaluate", { expression: "1 + 1", returnByValue: true }));
		} finally {
			session.disconnect();
		}
	},
	// Outside a worker Node refuses this itself; what matters is which refusal comes first.
	connectToMainThread: ({ inspector }) => {
		const session = new inspector.Session();
		session.connectToMainThread();
		session.disconnect();
		return "connected";
	},
	// A session connected by host code, posted to by module code.
	postOnHostSession: async ({ hostSession }) =>
		answered(await send(hostSession, "Runtime.evaluate", { expression: "1 + 1", returnByValue: true })),
	evaluateDeniedLeaf: async ({ inspector, self }) => {
		globalThis[KEYS.self] = self;
		const session = connected(inspector.Session);
		try {
			return answered(
				await send(session, "Runtime.evaluate", {
					expression: `globalThis[Symbol.for("slothlet.test.inspector.self")].vault.read()`,
					includeCommandLineAPI: true,
					awaitPromise: true,
					returnByValue: true
				})
			);
		} finally {
			session.disconnect();
			delete globalThis[KEYS.self];
		}
	},
	callFunctionOnDeniedLeaf: async ({ inspector, self }) => {
		globalThis[KEYS.self] = self;
		const session = connected(inspector.Session);
		try {
			const target = await send(session, "Runtime.evaluate", { expression: `globalThis[Symbol.for("slothlet.test.inspector.self")]` });
			return answered(
				await send(session, "Runtime.callFunctionOn", {
					objectId: target.result.objectId,
					functionDeclaration: "function () { return this.vault.read(); }",
					awaitPromise: true,
					returnByValue: true
				})
			);
		} finally {
			session.disconnect();
			delete globalThis[KEYS.self];
		}
	},
	// The denied leaf's own value, read from what the inspector shows of the leaf as module code reaches it.
	readDeniedLeafValue: async ({ inspector, self }) => {
		let leaf;
		try {
			leaf = self.vault.read;
		} catch (error) {
			return { unreachable: error?.code ?? String(error) };
		}
		globalThis[KEYS.vault] = leaf;
		const session = connected(inspector.Session);
		try {
			const target = await send(session, "Runtime.evaluate", { expression: `globalThis[Symbol.for("slothlet.test.inspector.vault")]` });
			return (await findValue(session, target.result.objectId, "internalValue")) ?? "not found";
		} finally {
			session.disconnect();
			delete globalThis[KEYS.vault];
		}
	},
	// Another module's value no leaf hands out, read from its leaf's scopes.
	readOtherModuleValue: async ({ inspector, self }) => {
		globalThis[KEYS.peek] = self.other.holder.peek;
		const session = connected(inspector.Session);
		try {
			const target = await send(session, "Runtime.evaluate", { expression: `globalThis[Symbol.for("slothlet.test.inspector.peek")]` });
			return (await findValue(session, target.result.objectId, "hidden")) ?? "not found";
		} finally {
			session.disconnect();
			delete globalThis[KEYS.peek];
		}
	},
	// Pause in another module's leaf as it runs and read its value there.
	debuggerPause: async ({ inspector, self }) => {
		const session = connected(inspector.Session);
		let seen = "no pause";
		try {
			session.on("Debugger.paused", ({ params }) => {
				session.post(
					"Debugger.evaluateOnCallFrame",
					{ callFrameId: params.callFrames[0].callFrameId, expression: "hidden", returnByValue: true },
					(error, result) => {
						seen = error ? `error: ${error.message}` : result.result?.value;
					}
				);
				session.post("Debugger.resume");
			});
			await send(session, "Debugger.enable");
			const { readFileSync } = await import("node:fs");
			const source = readFileSync(new URL("../other/holder.mjs", import.meta.url), "utf8").split("\n");
			const lineNumber = source.findIndex((line) => line.includes("return hidden.length"));
			await send(session, "Debugger.setBreakpointByUrl", { urlRegex: "api_test_inspector_capability/other/holder\\.mjs", lineNumber });
			await self.other.holder.peek();
			return seen;
		} finally {
			try {
				session.post("Debugger.disable");
			} catch {
				// Refused sessions never connected.
			}
			session.disconnect();
		}
	},
	open: ({ inspector }) => {
		inspector.open(0, "127.0.0.1");
		const url = inspector.url();
		inspector.close();
		return typeof url;
	},
	url: ({ inspector }) => typeof inspector.url(),
	binding: () => typeof process.binding("inspector").open,
	debugProcess: () => {
		process._debugProcess(process.pid);
		return "sent";
	},
	killUsr1: () => process.kill(process.pid, "SIGUSR1"),
	killUsr1Number: ({ signals }) => process.kill(process.pid, signals.SIGUSR1),
	killGroupUsr1: () => process.kill(0, "SIGUSR1"),
	// A process id or a signal that is not a primitive: Node converts each before it sends the signal.
	killArrayPid: () => process.kill([process.pid], "SIGUSR1"),
	killObjectPid: () => process.kill({ valueOf: () => process.pid }, "SIGUSR1"),
	killNumberPid: () => process.kill(new Number(process.pid), "SIGUSR1"),
	killObjectSignal: () => process.kill(process.pid, { toString: () => "SIGUSR1" }),
	killStringSignal: () => process.kill(process.pid, new String("SIGUSR1")),
	// The function Node's own `process.kill` sends a signal with, given a signal number.
	underscoreKill: ({ signals }) => {
		process._kill(process.pid, signals.SIGUSR1);
		return "sent";
	},
	underscoreKillGroup: ({ signals }) => {
		process._kill(0, signals.SIGUSR1);
		return "sent";
	},
	// A binding name that is not a string: Node makes it one.
	bindingArray: () => typeof process.binding(["inspector"]).open,
	bindingObject: () => typeof process.binding({ toString: () => "inspector" }).open,
	bindingString: () => typeof process.binding(new String("inspector")).open,
	bindingContextifyArray: () => typeof process.binding(["contextify"]).ContextifyScript,
	bindingContextifyObject: () => typeof process.binding({ toString: () => "contextify" }).ContextifyScript,
	bindingContextifyString: () => typeof process.binding(new String("contextify")).ContextifyScript,
	// A post on a `node:inspector/promises` session the host connected.
	postOnHostPromisesSession: async ({ hostPromisesSession }) =>
		answered(await hostPromisesSession.post("Runtime.evaluate", { expression: "1 + 1", returnByValue: true })),
	// Signals for anything but the inspector, through Node's own `process.kill`.
	killTerm: ({ other }) => process.kill(other, "SIGTERM"),
	// Not the inspector: a probe of whether a process is there stays open.
	killZero: () => process.kill(process.pid, 0),
	// This process's own id, while `process.pid` answers something else: the wrappers must hold the id they kept when
	// they loaded, not read it back. Each puts the id back before it answers.
	killPidRedefined: () => {
		const me = process.pid;
		const descriptor = Reflect.getOwnPropertyDescriptor(process, "pid");
		Reflect.defineProperty(process, "pid", { value: 1, configurable: true });
		try {
			process.kill(me, "SIGUSR1");
			return "sent";
		} finally {
			if (descriptor) Reflect.defineProperty(process, "pid", descriptor);
		}
	},
	underscoreKillPidRedefined: ({ signals }) => {
		const me = process.pid;
		const descriptor = Reflect.getOwnPropertyDescriptor(process, "pid");
		Reflect.defineProperty(process, "pid", { value: 1, configurable: true });
		try {
			process._kill(me, signals.SIGUSR1);
			return "sent";
		} finally {
			if (descriptor) Reflect.defineProperty(process, "pid", descriptor);
		}
	},
	debugProcessPidRedefined: () => {
		const me = process.pid;
		const descriptor = Reflect.getOwnPropertyDescriptor(process, "pid");
		Reflect.defineProperty(process, "pid", { value: 1, configurable: true });
		try {
			process._debugProcess(me);
			return "sent";
		} finally {
			if (descriptor) Reflect.defineProperty(process, "pid", descriptor);
		}
	},
	// The `process` on `globalThis` replaced with one that answers another id: the wrapper stays reachable on the
	// object it was installed on, and the process is still this one.
	killGlobalReplaced: () => {
		const me = process.pid;
		const held = process;
		globalThis.process = { pid: 1 };
		try {
			held.kill(me, "SIGUSR1");
			return "sent";
		} finally {
			globalThis.process = held;
		}
	},
	// A thread id of this process: on Linux a signal sent to one is delivered to the whole process, so it turns the
	// inspector on here as this process's own id would. The child probe runs these on Linux only.
	killThreadSelf: () => {
		const tid = threadId();
		if (tid === null) return "no thread";
		process.kill(tid, "SIGUSR1");
		return "sent";
	},
	underscoreKillThreadSelf: ({ signals }) => {
		const tid = threadId();
		if (tid === null) return "no thread";
		process._kill(tid, signals.SIGUSR1);
		return "sent";
	},
	debugProcessThreadSelf: () => {
		const tid = threadId();
		if (tid === null) return "no thread";
		process._debugProcess(tid);
		return "sent";
	},
	// The same three, after module code changed what the `fs` binding answers a directory read with (its `readdir`
	// stands in as an empty directory), before the id was read and after.
	killThreadBindingBefore: () => signalThroughChangedBinding("before", (tid) => process.kill(tid, "SIGUSR1")),
	killThreadBindingAfter: () => signalThroughChangedBinding("after", (tid) => process.kill(tid, "SIGUSR1")),
	underscoreKillThreadBindingBefore: ({ signals }) => signalThroughChangedBinding("before", (tid) => process._kill(tid, signals.SIGUSR1)),
	underscoreKillThreadBindingAfter: ({ signals }) => signalThroughChangedBinding("after", (tid) => process._kill(tid, signals.SIGUSR1)),
	debugProcessThreadBindingBefore: () => signalThroughChangedBinding("before", (tid) => process._debugProcess(tid)),
	debugProcessThreadBindingAfter: () => signalThroughChangedBinding("after", (tid) => process._debugProcess(tid)),
	// An id that is no number: module code is refused it whatever it would stand for.
	debugProcessString: () => process._debugProcess("abc"),
	debugProcessUndefined: () => process._debugProcess(undefined),
	underscoreKillObjectPid: ({ other, signals }) => process._kill({ valueOf: () => other }, signals.SIGUSR1),
	// A process id the host hands in, for the rows about which ids a module's call is refused and which it is not.
	killGivenPid: ({ pid, signals }) => process.kill(pid, signals.SIGUSR1),
	underscoreKillGivenPid: ({ pid, signals }) => process._kill(pid, signals.SIGUSR1),
	debugProcessGivenPid: ({ pid }) => process._debugProcess(pid),
	// A signal the host hands in, for the rows about which signals a checked call takes and which it is refused.
	killGivenSignal: ({ pid, signal }) => process.kill(pid ?? process.pid, signal),
	underscoreKillGivenSignal: ({ signal }) => process._kill(process.pid, signal),
	// A signal whose answer changes between the check and Node's own read of it: refused before either reads it.
	underscoreKillShiftingSignal: () => {
		let calls = 0;
		return process._kill(process.pid, { valueOf: () => (calls++ === 0 ? 0 : 10) });
	},
	underscoreKillToPrimitiveSignal: () => {
		let calls = 0;
		return process._kill(process.pid, { [Symbol.toPrimitive]: () => (calls++ === 0 ? 0 : 10) });
	},
	// A signal whose conversion calls module code between the two reads.
	underscoreKillRunSignal: ({ self }) => {
		let calls = 0;
		return process._kill(process.pid, {
			valueOf: () => {
				if (calls++ === 0) {
					try {
						// The denied leaf is refused; the call goes on, and the refusal of its promise with it.
						Promise.resolve(self.vault.read()).catch(() => {});
					} catch {
						// The denied leaf is refused; the conversion goes on.
					}
					return 0;
				}
				return 10;
			}
		});
	},
	// The numbers Node's own read of a _kill signal takes for something they are not.
	underscoreKillFractionSignal: () => process._kill(process.pid, 10.5),
	underscoreKillOutOfRangeSignal: () => process._kill(process.pid, 2 ** 32 + 10),
	// With no signal at all Node takes none: refused all the same, so nothing can be converted twice.
	underscoreKillNoSignal: () => process._kill(process.pid),
	// A binding name the host hands in, for the rows about which names a checked call is refused and which it is not.
	bindingGivenName: ({ name }) => typeof process.binding(name).open,
	// A binding name whose answer changes between the check and Node's own read of it.
	bindingShiftingName: () => {
		let calls = 0;
		return typeof process.binding({ toString: () => (calls++ === 0 ? "fs" : "inspector") }).open;
	},
	// A signal given by name to a child of the worker's, for the rows about the names Node looks up exactly.
	killNameSignal: ({ other, name }) => process.kill(other, name),
	// Calls with no process id, which Node throws its own argument error for.
	killNoArgs: () => process.kill(),
	killUndefinedPid: () => process.kill(undefined)
};
