/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/capability-context.mjs
 *	@Date: 2026-11-16T00:00:00-08:00 (1794816000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:37:39-08:00 (1798879059)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Refuses module code the built-in capabilities a host has not opened for it, while an instance with the
 * permission system on is up.
 * @module @cldmv/slothlet/helpers/capability-context
 * @internal
 *
 * @description
 * The language and Node offer ways to turn a string into code, to import code a module writes out as a URL, and to
 * change how every later file loads. The permission system already refuses evaluated code any standing of a module's
 * (its frames name no file), but the code still runs. While an instance with the permission system configured is up,
 * this file wraps each entry point, the way the other boundary patches wrap theirs (see
 * {@link module:@cldmv/slothlet/helpers/boundary-patch-layers}), and asks every such instance first whether the code
 * calling it is a module's that no rule opens the capability for. Host code, and everything while the permission
 * system is off or disabled, passes straight through to the function wrapped, with exactly what it was given. A
 * module's call with the permission system on is asked, and the asking alone decides from the arguments as
 * given, never converting one: a `process.kill` or `process._kill` signal that is not a plain number (or, for `kill`, a
 * string), and a binding name that is not a string, are refused as they are, and — where a signal call names one — a thread id of this
 * process is told from `/proc`.
 *
 * - `capability:code`: the `Function`, `AsyncFunction`, `GeneratorFunction` and `AsyncGeneratorFunction`
 *   constructors, by every route to them (the global, each prototype's `constructor`, a subclass, `Reflect.construct`),
 *   a string given to `setTimeout` / `setInterval` (see the scheduler patch), the `vm` functions that compile a string,
 *   `Module.prototype._compile` called by anything but Node's own loader, and Node's `contextify` binding.
 * - `capability:imports`: an `import()` of a `data:` or `blob:` URL (see the resolve hook in `instance-imports`).
 * - `capability:loader`: `module.registerHooks()` and `module.register()`.
 *   Also the inspector: an `inspector.Session`'s `connect`, `connectToMainThread` and `post` (and the `post` of a
 *   `node:inspector/promises` session, whose `connect` is the one it inherits), `inspector.open` and `inspector.url`,
 *   `process.binding("inspector")`, and `process._debugProcess` and `SIGUSR1` sent with `process.kill` or
 *   `process._kill`, each to this process.
 *   Also every other binding `process.binding` answers: it hands out one of Node's own internal objects, which are
 *   shared with everything in the process, slothlet included — a function replaced on one changes what Node's own
 *   functions do from then on, slothlet's own checks among them (#1817).
 *
 * Direct `eval` is not wrapped: wrapping the global would make every direct `eval` an indirect one. Its code names no
 * file, so it already has no module's standing.
 */

import { openLayer, closeLayer, holdsValue, markLayer } from "#helpers/boundary-patch-layers";
import {
	ArrayMethods,
	Arrays,
	copyList,
	decodeURIComponent,
	FunctionMethods,
	listFromIterable,
	listPush,
	listSplice,
	Map,
	MapMethods,
	mapValues,
	NativeProxy,
	Objects,
	Processes,
	Reflect,
	regExpReplace,
	RegExpMethods,
	StringMethods,
	Symbol,
	PrototypeFunctions,
	Symbols,
	URL,
	URLMethods,
	Set,
	SetMethods,
	splitText,
	String,
	URLSearchParams,
	URLSearchParamsMethods,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { readStack, stackSites } from "#helpers/stack-read";
import { isOwnTopLevelOf, ownBindingsRefusal, internals as instanceImportsInternals } from "#helpers/instance-imports";
import { isForeignScript, isFrameworkPath, toComparablePath, internals as framePlacementInternals } from "#handlers/frame-placement";
import { identityCeilings } from "#handlers/trusted-root";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const {
	fileNodes,
	frameDefiner,
	runtime_captureFrames,
	runtime_codeWritersOnStack,
	runtime_frameInstanceTag,
	runtime_frameModuleTag,
	runtime_loadingFileRunning,
	runtime_loadingHelper
} = framePlacementInternals("lib/helpers/capability-context");

const { setCapabilityCheck, instanceClaimed, moduleCodeName } = instanceImportsInternals("lib/helpers/capability-context");

/**
 * The checks of the instances that are up with the permission system configured, by instance id: each throws
 * `PERMISSION_CAPABILITY_REFUSED` for module code of its own that no rule opens a capability for.
 * @type {Map<string, function(string, string, ?string): void>}
 * @private
 */
const CHECKS = new Map();

/**
 * The callers a guarded built-in's hand-off runs as, while a bound one a module's code made is being called (#1954):
 * the caller each instance's check computed as the code binding it ran, by instance, set only around the invocation.
 * Null outside one. Keyed weakly: the hand-off's bound call a module's code retains must not pin the instances the
 * bind read the callers of — only the instances' own callers (their wrappers) ride on their being alive.
 * @type {WeakMap<object, object>|null}
 * @private
 */
let HANDED_CALLERS = null;

/**
 * The caller a call the instance's permission system judges is made by, read from the stack: the code running it, as
 * the identity machinery, the frames and the instance's own writers on the stack tell it (see {@link assertCapability},
 * whose caller this is). Null when no module's code is running it — the host's call.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The caller, or null for the host's.
 * @private
 */
function runtime_callerOf(slothlet, identity) {
	const contextManager = slothlet?.contextManager;
	let caller = null;
	if (identity?.currentWrapper) caller = identity.currentWrapper;
	// Calls the live runtime cannot tell apart are in flight: code that is no file of the instance's (the host's, a
	// package's, Node's own) is still not a module's; anything else could be any of them, and is refused.
	else if (identity?.unresolved && !identity.unaccounted) {
		const writers = runtime_codeWritersOnStack(slothlet);
		caller = writers === null || writers.length > 1 ? UNATTRIBUTED_READER : writers.length ? writers[0] : null;
	} else {
		const definer = frameDefiner(contextManager?.runningInstanceID?.() ?? null);
		if (definer?.wrapper) caller = definer.wrapper.____slothlet === slothlet ? definer.wrapper : null;
		else if (definer?.unplaced || definer?.leaves) caller = runtime_loadCallerOf(slothlet);
		// Code of a file of the instance's no node stands for yet (a file's top level as it first loads) or no leaf
		// accounts for is the instance's, never the host's.
		else if (runtime_codeWritersOnStack(slothlet) === null) caller = runtime_loadCallerOf(slothlet);
	}
	return caller;
}

/**
 * The frames of a capture as an array, innermost first: the capture is the engine's array of them, or an iterable
 * its reader made (see `runtime_captureFrames`).
 * @param {Array<object>|Iterable<object>} frames - The capture.
 * @returns {Array<object>} The frames.
 * @private
 */
function framesOfCapture(frames) {
	return Arrays.isArray(frames) ? frames : listFromIterable(frames);
}

/**
 * Whose top level the file whose frame runs now is, while a load runs (a file's top level as it first loads, code no
 * leaf accounts for): the frame's own instance tag names the instance whose copy of the file the code runs in, and
 * the loaders running tell whose load the file is in. The instance's own is its own top level; a file another
 * running instance is loading is not this instance's code; a file no tag names (a CommonJS load) that both are
 * loading stays refused, as an unattributed caller is (#1954, #2762). Evaluated code and code no load accounts for
 * stay refused: no load answers for their frame, so no other instance's does either.
 * @param {object} slothlet - The instance whose check is asking.
 * @returns {object|null} The caller: `UNATTRIBUTED_READER` for the instance's own top level or for code no load
 *   accounts for, null when the code is not the instance's.
 * @private
 */
function runtime_loadCallerOf(slothlet) {
	// The instances whose loaders are loading anything, asked together: with none, the frame's file no load accounts
	// for, and the answer is refused without a walk over the frames.
	const asks = [];
	for (const check of mapValues(CHECKS)) {
		const ref = WeakMapMethods.get(CHECK_INSTANCES, check);
		if (ref === undefined) continue;
		const of = WeakRefMethods.deref(ref);
		if (of === undefined) continue;
		const loaders = of._loaders();
		for (let loaderIndex = 0; loaderIndex < loaders.length; loaderIndex++) {
			const loader = loaders[loaderIndex];
			if (loader?.isLoading?.() === true) listPush(asks, { of, loader });
		}
	}
	if (asks.length === 0) return UNATTRIBUTED_READER;
	// The frame whose file a load is running: the one the load walk reads (see `runtime_loadingFileRunning`), which
	// the loads are asked against below. A capture that ended before the walk could say (a boot's own stack runs
	// deeper than the first budget) is read again whole, as the load walk reads a truncated one (`runtime_topLevelLoadIn`).
	let frame = null;
	let frames = runtime_captureFrames(24);
	for (let round = 0; round < 2 && frame === null; round++) {
		const walked = framesOfCapture(frames);
		for (let at = 0; at < walked.length; at++) {
			const step = walked[at];
			if ((isFrameworkPath(step.path) && !step.evaluated) || StringMethods.startsWith(step.path, "node:")) continue;
			if (step.evaluated || isForeignScript(step)) return UNATTRIBUTED_READER;
			frame = step;
			break;
		}
		if (frame === null && frames.truncated === true) frames = runtime_captureFrames(Infinity);
		else break;
	}
	// No frame the loads can be asked against (a capture that ended, and no walk again whole): the code is refused,
	// as an unattributed caller is.
	if (frame === null) return UNATTRIBUTED_READER;
	const mount = runtime_frameModuleTag(frame.line);
	const tag = runtime_frameInstanceTag(frame.line);
	let mine = false;
	let other = false;
	for (let askIndex = 0; askIndex < asks.length; askIndex++) {
		const { of, loader } = asks[askIndex];
		const load = loader.loadingFile(frame.path, mount) ?? (tag !== null ? runtime_loadingHelper(of, frame.path) : null);
		if (load === null) continue;
		if (of === slothlet) mine = true;
		else other = true;
	}
	// A frame whose instance tag names this instance runs the instance's own copy: its top level, whoever else loads
	// the file. A tag naming another instance is not this instance's code. No tag (a CommonJS load): this instance's
	// own load is its top level, another instance's is not its code, and both loading it at once stays refused.
	if (tag !== null) return tag === slothlet.instanceID ? UNATTRIBUTED_READER : null;
	if (mine && !other) return UNATTRIBUTED_READER;
	if (other && !mine) return null;
	return UNATTRIBUTED_READER;
}

/**
 * The caller each instance whose capability check is up would judge the code binding a guarded built-in by, read now
 * (#1954): what the makers test answers for its own instance — the one module whose code is on the stack, or
 * unattributed when the test cannot tell one maker from another — and null for every other's — that instance is not
 * the binding one, and its check is never handed the hand-off. Null when no instance's code is binding (the host's,
 * a package's).
 * @returns {WeakMap<object, object>|null} The callers, by instance, or null.
 * @private
 */
function runtime_handoffCallers() {
	if (MapMethods.size(CHECKS) === 0) return null;
	let callers = null;
	for (const check of mapValues(CHECKS)) {
		const ref = WeakMapMethods.get(CHECK_INSTANCES, check);
		// The instance rides its check only as a WeakRef (see CHECK_INSTANCES): a collected one is gone, and a collected
		// instance's code cannot be the code binding anything.
		if (ref === undefined) continue;
		const of = WeakRefMethods.deref(ref);
		if (of === undefined) continue;
		const identity = of.contextManager?.getCallerIdentity?.(of.instanceID);
		const caller = runtime_callerOf(of, identity);
		// A caller the machinery could not place, or a module's own, is what the hand-off runs as. The host's (null) is
		// not: that instance is not the binding one.
		if (caller === null) continue;
		// A file's top level binding while the file loads is read as unattributed, and by the time the hand-off runs
		// nothing is loading: the load's paths and file are read here, at the bind, and kept with the record, so the
		// call judges them as the file's direct call is judged (#1954). No load answering at the bind stays refused, as
		// an unattributed caller is.
		const record = caller === UNATTRIBUTED_READER ? loadOfBind(of) : caller;
		if (callers === null) callers = new WeakMap();
		WeakMapMethods.set(callers, of, record);
	}
	return callers;
}

/**
 * The record a hand-off bound by a loading file's top level carries: the load the file's own direct call would be
 * judged by, with its paths and its file, marked as the unattributed reader the bind was read as. Null when no load
 * answers at the bind — the hand-off then keeps the plain unattributed reader, which is refused at the call.
 * @param {object} slothlet - The instance whose file is binding.
 * @returns {object|object} The record, or the plain unattributed reader.
 * @private
 */
function loadOfBind(slothlet) {
	const load = runtime_loadingFileRunning(slothlet);
	return load?.paths?.length
		? { __proto__: null, reader: UNATTRIBUTED_READER, paths: copyList(load.paths), path: load.path }
		: UNATTRIBUTED_READER;
}

/**
 * Ask every instance whether the code running may use a capability.
 * @param {string} name - The capability.
 * @param {string} route - What the code used.
 * @param {string|null} [importer=null] - The importing file's URL, for an import being linked.
 * @param {*} [filename=null] - The file name the code is compiled under, when one is given.
 * @param {boolean|null} [runnerCompile=false] - Whether the compile is vitest's own compile of the code its server
 *   sent for that file (see {@link module:@cldmv/slothlet/helpers/vitest-worker-setup}); null, under vitest only, for
 *   a compile shaped as vitest's runner makes one when no worker setup records the server's replies, so it cannot be
 *   told either way.
 * @param {function(object): {name: string, route: string}|null} [inspect=null] - A question the call
 *   carries, put only to code the check decides for (the host's call is never asked): it answers the capability and
 *   route to refuse with, or that this call is not one the question is about, in which case nothing is asked and the
 *   call goes on as given. It reads the arguments as they are and converts none.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_CAPABILITY_REFUSED`.
 * @internal
 * @example
 * checkCapability("code", "setTimeout");
 */
export function checkCapability(name, route, importer = null, filename = null, runnerCompile = false, inspect = null) {
	if (MapMethods.size(CHECKS) === 0) return;
	// One instance can be registered under two ids for a moment (a reload holds the new id before the old one goes): it
	// is asked once per call, as a check can count what it lets through (vitest's one compile per load).
	let asked = null;
	for (const check of mapValues(CHECKS)) {
		const owner = WeakMapMethods.get(CHECK_OWNERS, check);
		if (owner !== undefined) {
			if (asked === null) asked = new Set();
			if (SetMethods.has(asked, owner)) continue;
			SetMethods.add(asked, owner);
		}
		check(name, route, importer, filename, runnerCompile, inspect);
	}
}

/**
 * What stands for the instance each check registered through the `code-capabilities` patch asks for (see
 * {@link holdCapabilityCheck}): one token per instance, so an instance registered under two ids is asked once. A token,
 * not the instance: {@link CHECKS} is the process's, and an entry in it must not keep an instance alive.
 * @type {WeakMap<Function, object>}
 * @private
 */
const CHECK_OWNERS = new WeakMap();

/**
 * The instance each check registered through the `code-capabilities` patch judges for (see
 * {@link holdCapabilityCheck}), held as a WeakRef: what a hand-off's bind asks the callers of (see
 * {@link runtime_handoffCallers}). The check is the process's ({@link CHECKS} holds it strongly), so the instance
 * must not be reachable strongly from here — the same contract {@link holdCapabilityCheck}'s own closure keeps — or
 * an instance dropped without shutting down is pinned for as long as its check stands and is never collected.
 * @type {WeakMap<Function, WeakRef<object>>}
 * @private
 */
const CHECK_INSTANCES = new WeakMap();

/**
 * Each instance's token in {@link CHECK_OWNERS}.
 * @type {WeakMap<object, object>}
 * @private
 */
const OWNER_TOKENS = new WeakMap();

/**
 * Whether an instance is up with a capability check of its own registered: code compiled under a name tagged with
 * that instance's id is then judged by that instance's check, not by any other's.
 * @param {*} instanceID - The instance id a name is tagged with.
 * @returns {boolean} True while that instance's check is registered.
 * @internal
 * @example
 * hasCapabilityCheck("b"); // true while instance "b" is up with the permission system configured
 */
export function hasCapabilityCheck(instanceID) {
	return typeof instanceID === "string" && MapMethods.has(CHECKS, instanceID);
}

/**
 * Whether an instance id is held by an instance that is up, in any permission mode (one with the permission system off
 * registers no capability check, see {@link hasCapabilityCheck}). An id no instance holds (an unknown one, or one
 * released as its instance shut down or took a new id) answers false.
 * @param {*} instanceID - The instance id a name is tagged with.
 * @returns {boolean} True while an instance holds that id.
 * @internal
 * @example
 * instanceIsUp("b"); // true while instance "b" is up
 */
export function instanceIsUp(instanceID) {
	return instanceClaimed(instanceID) === true;
}

/**
 * `node:fs`, `node:path` and `node:url`, as slothlet loaded: what a file name compiled under is resolved with.
 * @type {{fs: object|null, path: object|null, url: object|null}}
 * @private
 */
const FILES = (() => {
	const fs = runtime_builtin("node:fs");
	const path = runtime_builtin("node:path");
	const url = runtime_builtin("node:url");
	return {
		realpath: fs?.realpathSync ? FunctionMethods.bind(fs.realpathSync, fs) : null,
		exists: fs?.existsSync ? FunctionMethods.bind(fs.existsSync, fs) : null,
		resolve: path?.resolve ? FunctionMethods.bind(path.resolve, path) : null,
		dirname: path?.dirname ? FunctionMethods.bind(path.dirname, path) : null,
		sep: path?.sep ?? "/",
		fileURLToPath: url?.fileURLToPath ? FunctionMethods.bind(url.fileURLToPath, url) : null
	};
})();

/**
 * A name code is compiled under, as the real path of the file it names, or null for a name no file holds (or where
 * Node's file system is not there to tell). A `file:` URL is read as the file it names; a relative name is resolved
 * against the working directory; a symbolic link and `..` are followed to the file.
 * @param {*} filename - The name given.
 * @returns {string|null} The file's real path, or null.
 * @private
 */
function runtime_realFile(filename) {
	if (typeof filename !== "string" || filename === "" || !FILES.realpath || !FILES.resolve) return null;
	let candidate = filename;
	try {
		if (RegExpMethods.exec(/^file:/i, candidate) !== null) {
			if (!FILES.fileURLToPath) return null;
			candidate = FILES.fileURLToPath(RegExpMethods.symbolReplace(/[?#].*$/, candidate, ""));
		} else if (RegExpMethods.exec(/^[a-z][a-z0-9+.-]+:/i, candidate) !== null) return null;
		candidate = FILES.resolve(candidate);
		if (!FILES.exists(candidate)) return null;
		return FILES.realpath(candidate);
	} catch {
		/* v8 ignore next -- a name the file system cannot resolve names no file code could be taken for. */
		return null;
	}
}

/**
 * Whether code compiled under a name would name a real file outside a leaf's own folder: the folder holding the file
 * the leaf was built from, and everything beneath it. A name no file holds, or a file in that folder, is not.
 * @param {*} filename - The name code is compiled under.
 * @param {string} leafFile - The leaf's file.
 * @returns {boolean} True for a file outside the folder.
 * @internal
 * @example
 * namesForeignFile("/app/node_modules/pkg/index.js", "/app/api/ext/render.mjs"); // true
 */
export function namesForeignFile(filename, leafFile) {
	if (filename === BINDING_NAME) return true;
	const target = runtime_realFile(filename);
	if (target === null) return false;
	const own = typeof leafFile === "string" ? runtime_realFile(leafFile) : null;
	if (own === null || !FILES.dirname) return true;
	const folder = FILES.dirname(own);
	return target !== folder && !StringMethods.startsWith(target, StringMethods.endsWith(folder, FILES.sep) ? folder : folder + FILES.sep);
}

/**
 * The file name a `vm` function or `Module#_compile` is asked to compile under: its `filename` option or argument, a
 * `vm.SourceTextModule`'s `identifier`.
 * @param {string} key - The function.
 * @param {Array<*>} args - Its arguments.
 * @returns {*} The name, or undefined when none is given.
 * @private
 */
function runtime_compiledName(key, args) {
	const option = (value, field) => (typeof value === "string" ? value : value && typeof value === "object" ? value[field] : undefined);
	switch (key) {
		case "runInThisContext":
		case "createScript":
		case "Script":
			return option(args[1], "filename");
		case "runInNewContext":
		case "runInContext":
			return option(args[2], "filename");
		case "compileFunction":
			return option(args[2], "filename");
		case "SourceTextModule":
			return option(args[1], "identifier");
		default:
			return args[1];
	}
}

/**
 * Builds a builtin module's exports where the platform has the builtin; null elsewhere.
 * @param {string} id - The builtin's id.
 * @returns {object|null} Its exports, or null.
 * @private
 */
function runtime_builtin(id) {
	try {
		return Processes.getBuiltinModule?.(id) ?? null;
	} catch {
		/* v8 ignore next -- a platform that refuses the lookup has no such builtin to patch. */
		return null;
	}
}

/**
 * The verifier the vitest worker setup published (see {@link module:@cldmv/slothlet/helpers/vitest-worker-setup}): its
 * `verify(filename, code)`, bound, or null. The slot is fixed in place when the setup publishes it; when no setup ran
 * before slothlet loaded, slothlet fixes it in place as null, so no code running later can publish one.
 * @type {function(*, *): boolean|null}
 * @private
 */
const RUNNER_VERIFY = (() => {
	const slot = Symbols.for("@cldmv/slothlet.vitestFetched");
	let held;
	try {
		held = Reflect.getOwnPropertyDescriptor(globalThis, slot);
		if (held === undefined) {
			Reflect.defineProperty(globalThis, slot, { __proto__: null, value: null, writable: false, configurable: false, enumerable: false });
			return null;
		}
	} catch {
		/* v8 ignore next -- a global object that refuses the read or the definition gets no verifier. */
		return null;
	}
	if (!("value" in held) || held.writable !== false || held.configurable !== false) return null;
	const verifier = held.value;
	if (verifier === null || typeof verifier !== "object" || !Objects.isFrozen(verifier)) return null;
	const verify = Reflect.getOwnPropertyDescriptor(verifier, "verify")?.value;
	return typeof verify === "function" ? FunctionMethods.bind(verify, verifier) : null;
})();

/**
 * The `vm` functions vitest's module evaluator compiles a module with, and where each takes the code.
 * @type {ReadonlyArray<string>}
 * @private
 */
const RUNNER_COMPILES = ["runInThisContext", "runInContext", "Script", "createScript"];

/**
 * Whether this process is a vitest worker, read from vitest's worker global as slothlet loads (before any module code
 * runs). Outside vitest no module runner compiles module files, so there is no runner compile to leave to its caller.
 * @type {boolean}
 * @private
 */
const UNDER_VITEST_RUNNER = globalThis.__vitest_worker__ != null;

/**
 * Whether a `vm` call is vitest's compile of exactly the code its server last sent for the file it names (one use per
 * reply, see {@link RUNNER_VERIFY}). Under vitest with no verifier published (no worker setup ran first: vitest without
 * the `@cldmv/slothlet/vite` plugin), a compile of the shape vitest's runner makes cannot be told apart by its code,
 * and is answered null. Outside vitest no compile is the runner's.
 * @param {string} key - The `vm` function.
 * @param {Array<*>} args - Its arguments.
 * @param {*} filename - The name it compiles under.
 * @returns {boolean|null} True for that compile; null for a runner-shaped compile under vitest no verifier can check.
 * @private
 */
function runtime_runnerCompile(key, args, filename) {
	if (typeof filename !== "string" || !ArrayMethods.includes(RUNNER_COMPILES, key)) return false;
	if (RUNNER_VERIFY === null) return UNDER_VITEST_RUNNER ? null : false;
	try {
		return RUNNER_VERIFY(filename, args[0]) === true;
	} catch {
		/* v8 ignore next -- the setup's verifier does not throw; one that did verifies nothing. */
		return false;
	}
}

/** `node:vm`, `node:module` and `module.syncBuiltinESMExports`, as slothlet loaded. */
const VM = runtime_builtin("node:vm");
const NODE_MODULE = runtime_builtin("node:module");
const SYNC_BUILTIN_ESM_EXPORTS = NODE_MODULE?.syncBuiltinESMExports;
const MODULE_PROTOTYPE = NODE_MODULE?.Module?.prototype ?? null;

/** `node:inspector` and `node:inspector/promises`, as slothlet loaded (null where the platform has no inspector). */
const INSPECTOR = runtime_builtin("node:inspector");
const INSPECTOR_PROMISES = runtime_builtin("node:inspector/promises");
const SESSION_PROTOTYPE = INSPECTOR?.Session?.prototype ?? null;
const PROMISES_SESSION_PROTOTYPE = INSPECTOR_PROMISES?.Session?.prototype ?? null;

/**
 * The platform's signal numbers by name, copied when this file loads, for the name Node looks a signal up by.
 * @type {object}
 * @private
 */
const SIGNALS = (() => {
	const copy = { __proto__: null };
	const signals = runtime_builtin("node:os")?.constants?.signals;
	const names = signals ? Objects.keys(signals) : [];
	for (let index = 0; index < names.length; index++) copy[names[index]] = signals[names[index]];
	return copy;
})();

/**
 * The number of `SIGUSR1`, the signal that turns on Node's inspector, on this platform (null where it has none).
 * @type {number|null}
 * @private
 */
const DEBUG_SIGNAL = SIGNALS.SIGUSR1 ?? null;

/**
 * This process's id, as a primitive, copied when this file loads. Module code can make `process.pid` answer something
 * else while a signal is on its way to the process's own id — a define of its own, or a `process` put on `globalThis`
 * in this one's place — and the wrappers ask about this process by the id kept here, not by reading it back. If the
 * app forks after load, each process loads its own copy of this file, so the id kept is the right one there; a worker
 * thread shares the process's id.
 * @type {number|null}
 * @private
 */
const PROCESS_PID = globalThis.process?.pid ?? null;

/**
 * Whether an id that is not this process's own is a thread of this process: where `/proc/self/task` can be read (Linux,
 * and Android's Linux kernel) it is when that directory names it, and a signal sent to a thread id of this process is
 * delivered to the whole process, so it turns the inspector on here as this process's own id would. The directory is read
 * with the native function Node's own `fs.readdirSync` calls, taken off the `fs` binding when this file loads and
 * called from here as it was taken: module code can replace what the binding or `fs.readdirSync` answers
 * (`process.binding("fs")` hands it the binding), but not the function this file already holds. Where that function
 * cannot be taken, does not answer for `/proc/self/task` the way it is tried at load, or the read fails, every id counts
 * as this process's, and the capability stays refused. Elsewhere a thread id is another process's, which stays open, as
 * documented.
 * @type {function(number): boolean|null}
 * @private
 */
const THREAD_HERE = (() => {
	const platform = globalThis.process?.platform;
	if (platform !== "linux" && platform !== "android") return null;
	const TASKS = "/proc/self/task";
	// What `fs.readdirSync` hands the binding changed between Node's versions: the shapes are tried once, here.
	const shapes = [
		[TASKS, "utf8", false],
		[TASKS, "utf8", false, undefined, {}]
	];
	let binding = null;
	let native = null;
	try {
		binding = globalThis.process.binding("fs");
		native = binding.readdir;
	} catch {
		return () => true;
	}
	if (typeof native !== "function") return () => true;
	let shape = null;
	for (let index = 0; shape === null && index < shapes.length; index++) {
		try {
			const names = Reflect.apply(native, binding, shapes[index]);
			if (names !== undefined && names !== null && ArrayMethods.includes(names, `${PROCESS_PID}`)) shape = shapes[index];
		} catch {
			// This shape is not the one this Node takes.
		}
	}
	if (shape === null) return () => true;
	return (pid) => {
		try {
			return ArrayMethods.includes(Reflect.apply(native, binding, shape), `${pid}`);
		} catch {
			/* v8 ignore next -- Reachable: /proc can become unreadable under a restricted mount, and the capability then stays refused. The suite cannot make /proc unreadable for one call. */
			return true;
		}
	};
})();

/**
 * Whether a process id, as a 32-bit integer, takes in this process: its own id, or a process group (zero or a
 * negative id), which this process may be in. For a signal that turns the inspector on, a thread id of this process
 * takes too (see {@link THREAD_HERE}); a signal to any other process stays open, as documented.
 * @param {number} pid - The id, converted.
 * @param {boolean} [inspector=false] - Whether the signal is one that turns the inspector on.
 * @returns {boolean} True for this process's id, a group, or — for the inspector — one of this process's threads.
 * @private
 */
function runtime_signalsSelf(pid, inspector = false) {
	if (pid === PROCESS_PID || pid <= 0) return true;
	// The question is answered only while an instance is being asked (see `checkCapability`), so `/proc` is read then only.
	return inspector && THREAD_HERE !== null && THREAD_HERE(pid);
}

/**
 * The question a signal call is put once its caller is the code a capability is being asked for: whether the call
 * sends the inspector's signal to this process — its own id, a process group it may be in, or, where `/proc` lists a
 * process's threads, one of its threads. The signal is not read here: a checked call carries it as the plain value
 * Node reads it as, so whether it is the inspector's is told before the question is made. The id is read, and `/proc`
 * with it, here only: a host call is neither converted nor read.
 * @param {Array<*>} args - The arguments given.
 * @param {string} route - The route the inspector's send is refused as.
 * @returns {function(): {name: string, route: string}|null} The question, answered once the code
 *   calling is known to be one the check decides for; it answers the capability and route to refuse with, or that
 *   this call is not one the question is about.
 * @private
 */
function runtime_signalQuestion(args, route) {
	return () => (runtime_signalsSelf(args[0], true) ? { name: "loader", route } : null);
}

/**
 * The language's function constructors, as slothlet loaded, with the prototype each is reached through.
 * @type {Array<{label: string, prototype: object}>}
 * @private
 */
const CONSTRUCTORS = [
	{ label: "Function", prototype: Objects.getPrototypeOf(function () {}) },
	{ label: "AsyncFunction", prototype: Objects.getPrototypeOf(async function () {}) },
	{ label: "GeneratorFunction", prototype: Objects.getPrototypeOf(function* () {}) },
	{ label: "AsyncGeneratorFunction", prototype: Objects.getPrototypeOf(async function* () {}) }
];

/**
 * What this copy installed, for removal: each host, key, layer and the value installed.
 * @type {Array<{host: object, key: string, layer: object, value: *, descriptor: boolean}>}
 * @private
 */
const patched = [];

/**
 * The `Function` constructor this copy installed, which the other constructors' wrappers answer as their prototype.
 * @type {Function|null}
 * @private
 */
let functionWrapper = null;

const runtime_descriptorValue = (descriptor) => descriptor?.value;

/**
 * The arguments a function constructor or a `vm` function is to compile with: for code a module's code compiles, the
 * code ends with a name of slothlet's own (see `moduleCodeName` in `helpers/instance-imports`), so that what it
 * imports or requires stays the module's whoever calls it. The host's code, and slothlet's own, compile with exactly
 * what they gave. A function constructor's arguments are each made a string, in order, as the constructor makes them
 * (a symbol throws its TypeError here), and its body (the last, or an empty one) is named; a `vm` function's code is
 * its first argument, named when it is a string (the function refuses any other).
 * @param {Array<*>} args - The arguments given.
 * @param {boolean} functionConstructor - Whether they are a function constructor's.
 * @returns {Array<*>|undefined} The arguments to compile with, or undefined to pass on those given.
 * @private
 */
function runtime_namedArgs(args, functionConstructor) {
	if (!functionConstructor && typeof args[0] !== "string") return undefined;
	const name = moduleCodeName();
	if (name === null) return undefined;
	const named = [];
	for (let index = 0; index < args.length; index++) listPush(named, functionConstructor ? `${args[index]}` : args[index]);
	if (!functionConstructor) {
		named[0] += name;
		return named;
	}
	if (named.length === 0) listPush(named, "");
	named[named.length - 1] += name;
	return named;
}

/**
 * Wrap a function in a Proxy that asks first whether the code calling or constructing it may use a capability. The
 * Proxy keeps the function's identity in every other respect: its `prototype`, `name`, `length`, own members and
 * `Function.prototype.toString` (which answers native code for it, as for the function itself).
 * @param {Function} target - The function.
 * @param {object} layer - Its layer: an inactive one passes straight through.
 * @param {function(Array<*>): (Array<*>|void)} check - Throws for a caller that may not use it, given the arguments;
 *   may answer the arguments to pass on instead (see {@link runtime_namedArgs}).
 * @param {boolean} [constructorOfFunctions=false] - One of the function constructors other than `Function`: its own
 *   prototype answers this copy's `Function`.
 * @returns {Function} The Proxy.
 * @private
 */
function runtime_guarded(target, layer, check, constructorOfFunctions = false) {
	const handler = {
		apply(fn, thisArg, args) {
			const given = layer.active ? check(args) : undefined;
			return Reflect.apply(fn, thisArg, given ?? args);
		},
		construct(fn, args, newTarget) {
			const given = layer.active ? check(args) : undefined;
			return Reflect.construct(fn, given ?? args, newTarget === proxy ? fn : newTarget);
		},
		get(fn, key, receiver) {
			if (!layer.active || key !== "bind") return Reflect.get(fn, key, receiver);
			const bind = Reflect.get(fn, key, fn);
			if (typeof bind !== "function") return bind;
			return function bindOfGuarded() {
				// The bind binds `this`, the function it is taken from, as plain JS binds it: `Function.bind.call(greet, …)`
				// binds `greet`, not the built-in (#1954).
				const bound = Reflect.apply(bind, this, copyList(arguments));
				// The code binding the guarded built-in itself hands it away (#1954): what it makes runs later with no
				// module code on the stack, and is judged as the binding module's own call, refused as that call would
				// be. Only that bind is the hand-off — a `bind` of another function taken off the built-in binds that
				// one, and belongs to whoever makes it — and the host's binds are handed back as they are.
				if (this !== receiver) return bound;
				const callers = runtime_handoffCallers();
				if (callers === null) return bound;
				// The hand-off stays a plain function and constructs like the bound class does: constructed, it constructs
				// the bound one with the same callers around it, the construct's own `new.target` kept (the wrapper's
				// only when the wrapper is what was constructed, as the guarded copy's own construct passes its
				// function's). It answers `name` and `length` as the bound one answers them, and carries a
				// `Symbol.hasInstance` that asks the bound one, so a node reading it or asking `new S() instanceof S`
				// reads what the bound function it replaced would have answered (#1954).
				const handed = function handedCall() {
					const args = copyList(arguments);
					const saved = HANDED_CALLERS;
					HANDED_CALLERS = callers;
					try {
						if (new.target !== undefined) return Reflect.construct(bound, args, new.target === handedCall ? bound : new.target);
						return Reflect.apply(bound, this, args);
					} finally {
						HANDED_CALLERS = saved;
					}
				};
				Objects.defineProperty(handed, "name", {
					__proto__: null,
					value: bound.name,
					writable: false,
					enumerable: false,
					configurable: true
				});
				Objects.defineProperty(handed, "length", {
					__proto__: null,
					value: bound.length,
					writable: false,
					enumerable: false,
					configurable: true
				});
				Objects.defineProperty(handed, Symbol.hasInstance, {
					__proto__: null,
					// Asked on the hand-off itself it answers as the bound one does; asked on a subclass of it, the ordinary
					// answer — the subclass decides its own instances (#1954).
					value: function handedHasInstance(instance) {
						return this === handed ? instance instanceof bound : Reflect.apply(PrototypeFunctions.Function.hasInstance, this, [instance]);
					},
					writable: false,
					enumerable: false,
					configurable: false
				});
				return handed;
			};
		}
	};
	if (constructorOfFunctions)
		handler.getPrototypeOf = (fn) => (layer.active && functionWrapper !== null ? functionWrapper : Reflect.getPrototypeOf(fn));
	const proxy = new NativeProxy(target, handler);
	return proxy;
}

/**
 * Replace `host[key]` with a guarded copy of what is there, as an own data property, and remember it.
 * @param {object|null|undefined} host - The object carrying it.
 * @param {string} key - Its key.
 * @param {function(Array<*>): (Array<*>|void)} check - Throws for a caller that may not use it, given the arguments;
 *   may answer the arguments to pass on instead.
 * @param {boolean} [constructorOfFunctions=false] - See {@link runtime_guarded}.
 * @returns {Function|null} The guarded copy, or null when nothing was installed.
 * @private
 */
function runtime_install(host, key, check, constructorOfFunctions = false) {
	let descriptor;
	try {
		descriptor = host ? Reflect.getOwnPropertyDescriptor(host, key) : undefined;
	} catch {
		/* v8 ignore next -- a host whose descriptor cannot be read keeps what it has. */
		return null;
	}
	if (!descriptor || typeof descriptor.value !== "function" || (!descriptor.configurable && !descriptor.writable)) return null;
	const layer = openLayer(descriptor, runtime_descriptorValue);
	const value = runtime_guarded(layer.below.value, layer, check, constructorOfFunctions);
	try {
		if (!Reflect.defineProperty(host, key, { __proto__: null, ...descriptor, value })) return null;
	} catch {
		/* v8 ignore next -- a host that refuses the definition keeps what it has. */
		return null;
	}
	markLayer(value, layer);
	listPush(patched, { host, key, layer, value });
	return value;
}

/**
 * Slothlet's own code folder, as a URL and as a path: frames there are passed over when the caller is read.
 * @type {string[]}
 * @private
 */
const OWN_FOLDERS = (() => {
	const href = URLMethods.href(new URL("../../", import.meta.url));
	const path = StringMethods.startsWith(href, "file://") ? decodeURIComponent(StringMethods.slice(href, "file://".length)) : href;
	return [href, path];
})();

/**
 * Whether the code that called `Module#_compile` is Node's own module loader: the nearest frame with a location that
 * is not slothlet's own (the wrapper's) and not the engine's (a builtin has none).
 * @returns {boolean} True when that frame is a file of Node's own module loader.
 * @private
 */
function runtime_calledByNodeLoader() {
	const read = readStack(stackSites, { limit: 16 });
	const sites = read?.value;
	if (!sites || typeof sites[Symbol.iterator] !== "function") return false;
	for (let index = 0; index < sites.length; index++) {
		const site = sites[index];
		const location = site?.getFileName?.() ?? null;
		if (!location || ArrayMethods.some(OWN_FOLDERS, (folder) => StringMethods.startsWith(location, folder))) continue;
		return StringMethods.startsWith(location, "node:internal/modules/");
	}
	return false;
}

/**
 * What Node's `contextify` binding is checked as compiling under: a name {@link namesForeignFile} always finds foreign,
 * since the names the binding is later given cannot be read where it is taken.
 * @type {symbol}
 * @internal
 */
export const BINDING_NAME = Symbol("slothlet.capability.binding");

/**
 * Install every wrapper. Idempotent.
 * @returns {void}
 * @private
 */
function runtime_enable() {
	if (patched.length) return;
	// The function constructors: each prototype's `constructor`, and the global `Function`.
	for (let ofIndex = 0, ofList = CONSTRUCTORS; ofIndex < ofList.length; ofIndex++) {
		const { label, prototype } = ofList[ofIndex];
		const guarded = runtime_install(
			prototype,
			"constructor",
			(args) => {
				checkCapability("code", label);
				return runtime_namedArgs(args, true);
			},
			label !== "Function"
		);
		if (label === "Function" && guarded) {
			functionWrapper = guarded;
			let globalDescriptor;
			try {
				globalDescriptor = Reflect.getOwnPropertyDescriptor(globalThis, "Function");
			} catch {
				/* v8 ignore next */
				globalDescriptor = undefined;
			}
			if (globalDescriptor && "value" in globalDescriptor) {
				const layer = openLayer(globalDescriptor, runtime_descriptorValue);
				if (Reflect.defineProperty(globalThis, "Function", { __proto__: null, ...globalDescriptor, value: guarded })) {
					listPush(patched, { host: globalThis, key: "Function", layer, value: guarded });
				}
			}
		}
	}
	if (VM) {
		for (
			let ofIndex = 0,
				ofList = ["runInThisContext", "runInNewContext", "runInContext", "compileFunction", "createScript", "Script", "SourceTextModule"];
			ofIndex < ofList.length;
			ofIndex++
		) {
			const key = ofList[ofIndex];
			runtime_install(VM, key, (args) => {
				const filename = runtime_compiledName(key, args) ?? null;
				const runnerCompile = runtime_runnerCompile(key, args, filename);
				checkCapability("code", `vm.${key}`, null, filename, runnerCompile);
				// vitest's runner compiling a file's code (or a compile shaped as one) keeps the file's own name.
				return runnerCompile === false ? runtime_namedArgs(args, false) : undefined;
			});
		}
	}
	// `Module#_compile` is how Node's own loader runs every CommonJS file: only a call from anything else is checked.
	runtime_install(MODULE_PROTOTYPE, "_compile", (args) => {
		if (!runtime_calledByNodeLoader()) checkCapability("code", "Module#_compile", null, runtime_compiledName("_compile", args) ?? null);
	});
	// Of Node's bindings, only the one that compiles strings is the capability, and only by a name that is already a
	// string: Node makes a string of anything else, and that conversion can answer differently the second time. Every
	// other binding hands out one of Node's own internal objects, shared with everything in the process, slothlet
	// included: a function replaced on one changes what Node's own functions do from then on, slothlet's own checks
	// among them (#1817), so it is asked about as the loader's routes are.
	runtime_install(globalThis.process, "binding", (args) => {
		const name = args[0];
		if (typeof name !== "string") {
			checkCapability("loader", "process.binding");
			return undefined;
		}
		if (name === "contextify") checkCapability("code", "process.binding('contextify')", null, BINDING_NAME);
		else if (name === "inspector") checkCapability("loader", "process.binding('inspector')");
		else checkCapability("loader", `process.binding('${name}')`);
	});
	if (NODE_MODULE) {
		runtime_install(NODE_MODULE, "registerHooks", () => checkCapability("loader", "module.registerHooks"));
		runtime_install(NODE_MODULE, "register", () => checkCapability("loader", "module.register"));
	}
	// The inspector reads and changes the process past what slothlet sees of a file's load and values.
	if (INSPECTOR) {
		runtime_install(SESSION_PROTOTYPE, "connect", () => checkCapability("loader", "inspector.Session#connect"));
		runtime_install(SESSION_PROTOTYPE, "connectToMainThread", () => checkCapability("loader", "inspector.Session#connectToMainThread"));
		runtime_install(SESSION_PROTOTYPE, "post", () => checkCapability("loader", "inspector.Session#post"));
		runtime_install(INSPECTOR, "open", () => checkCapability("loader", "inspector.open"));
		runtime_install(INSPECTOR, "url", () => checkCapability("loader", "inspector.url"));
	}
	if (PROMISES_SESSION_PROTOTYPE) {
		runtime_install(PROMISES_SESSION_PROTOTYPE, "post", () => checkCapability("loader", "inspector/promises.Session#post"));
	}
	// A host call, and every call while the permission system is off or disabled, goes to Node with exactly what it
	// was given. A module's call with the permission system on is asked about the inspector's routes: its process id
	// must already be a plain 32-bit integer, the signal and the binding name must already be the plain values Node
	// reads them as — nothing is converted, so nothing can answer differently the second time — and `/proc` is read
	// for a thread id, each only while that call is being asked.
	runtime_install(globalThis.process, "_debugProcess", (args) => {
		// With no id Node throws for the missing argument: the call goes on as given.
		if (args.length < 1) return undefined;
		const pid = args[0];
		// The id here is a plain 32-bit integer or the call is refused to module code, as given.
		if (typeof pid !== "number" || pid !== (pid | 0)) {
			checkCapability("loader", "process._debugProcess");
			return undefined;
		}
		// The call turns this process's inspector on by the id it is given: its own, a group it may be in, or one of its
		// threads where the thread list can be read.
		checkCapability("loader", "process._debugProcess", null, null, false, runtime_signalQuestion(args, "process._debugProcess"));
		return undefined;
	});
	runtime_install(globalThis.process, "kill", (args) => {
		// With no id (an omitted or undefined one) Node throws for the missing argument: the call goes on as given.
		if (args.length < 1 || args[0] === undefined) return undefined;
		// The id is a plain 32-bit integer or the call is refused to module code, as given.
		if (typeof args[0] !== "number" || args[0] !== (args[0] | 0)) {
			checkCapability("loader", "process.kill");
			return undefined;
		}
		// The signal: a plain 32-bit integer number, a string, or nothing. Anything else Node converts, and a conversion
		// can answer differently the second time, so the call is refused. A string is handed to Node as it is: a name is
		// looked up exactly, so an unknown or odd-case one makes Node throw and send nothing, and an empty one stays the
		// default signal it is to Node.
		const signal = args[1];
		if (signal === undefined) return undefined;
		let inspector;
		if (typeof signal === "number") {
			if (signal !== (signal | 0)) {
				checkCapability("loader", "process.kill");
				return undefined;
			}
			inspector = signal === DEBUG_SIGNAL;
		} else if (typeof signal === "string") {
			inspector = SIGNALS[signal] === DEBUG_SIGNAL;
		} else {
			checkCapability("loader", "process.kill");
			return undefined;
		}
		// The one signal that turns the inspector on is asked about, of the call being asked.
		if (inspector) checkCapability("loader", "process.kill", null, null, false, runtime_signalQuestion(args, "process.kill(SIGUSR1)"));
		return undefined;
	});
	// What Node's own `process.kill` sends a signal with, given a signal number; public on `process` as well. Node's own
	// `process.kill` hands it a number it has read off the name, so a string here is one module code gave it directly.
	runtime_install(globalThis.process, "_kill", (args) => {
		// With no id Node throws for the missing argument: the call goes on as given.
		if (args.length < 1) return undefined;
		// The id is a plain 32-bit integer or the call is refused to module code, as given.
		if (typeof args[0] !== "number" || args[0] !== (args[0] | 0)) {
			checkCapability("loader", "process._kill");
			return undefined;
		}
		// The signal: a plain 32-bit integer number, and nothing else. Node's own read of it converts whatever it gets —
		// `"10"` becomes the inspector's signal, `10.5` is truncated to it — and a conversion can answer differently the
		// second time, so a signal that is missing, or anything but the number, is refused.
		if (args.length < 2 || typeof args[1] !== "number" || args[1] !== (args[1] | 0)) {
			checkCapability("loader", "process._kill");
			return undefined;
		}
		// The one signal that turns the inspector on is asked about, of the call being asked.
		if (args[1] === DEBUG_SIGNAL)
			checkCapability("loader", "process._kill(SIGUSR1)", null, null, false, runtime_signalQuestion(args, "process._kill(SIGUSR1)"));
		return undefined;
	});
	runtime_syncBuiltins();
}

/**
 * Remove every wrapper this copy installed, putting back what it wrapped where it is still the one installed.
 * @returns {void}
 * @private
 */
function runtime_disable() {
	for (let ofIndex = 0, ofList = listSplice(patched, 0); ofIndex < ofList.length; ofIndex++) {
		const { host, key, layer, value } = ofList[ofIndex];
		const restore = closeLayer(layer, runtime_descriptorValue);
		try {
			if (holdsValue(host, key, value)) Reflect.defineProperty(host, key, restore);
		} catch {
			// A host that no longer lets the member be defined keeps the wrapper, which passes through.
		}
	}
	functionWrapper = null;
	runtime_syncBuiltins();
}

/**
 * Refresh the ES module namespaces of Node's builtins, so a named import of any of them sees what is installed.
 * @returns {void}
 * @private
 */
function runtime_syncBuiltins() {
	if (typeof SYNC_BUILTIN_ESM_EXPORTS === "function") Reflect.apply(SYNC_BUILTIN_ESM_EXPORTS, NODE_MODULE, []);
}

/**
 * Start asking an instance about the capabilities. Only the check registry changes: the wrappers are the
 * `code-capabilities` patch's, put on and taken off by the patch manager (see `helpers/patch-system`).
 * @param {string} instanceID - The instance.
 * @param {function(string, string, ?string): void} check - Its check (see {@link CHECKS}).
 * @returns {void}
 * @internal
 * @example
 * registerCapabilityCheck(instanceID, (name, route, importer) => assertCapability(slothlet, name, route, importer));
 */
function registerCapabilityCheck(instanceID, check) {
	MapMethods.set(CHECKS, instanceID, check);
}

/**
 * Stop asking an instance. Only the check registry changes (see {@link registerCapabilityCheck}).
 * @param {string} instanceID - The instance.
 * @returns {void}
 * @internal
 * @example
 * releaseCapabilityCheck(instanceID);
 */
function releaseCapabilityCheck(instanceID) {
	MapMethods.delete(CHECKS, instanceID);
}

/**
 * Whether a URL is one of an instance's own files: it carries the instance's tag, or that of the instance it was
 * reloaded from. The instance's id is read at each call, so a check registered before a reload still knows the
 * instance's files after it.
 * @param {{instanceID: string}} instance - The instance.
 * @param {string|null} url - An importer's URL.
 * @returns {boolean} True for the instance's file.
 * @private
 */
function importsAsOwnFile(instance, url) {
	if (typeof url !== "string") return false;
	const tag = URLSearchParamsMethods.get(
		new URLSearchParams(StringMethods.includes(url, "?") ? StringMethods.slice(url, StringMethods.indexOf(url, "?") + 1) : ""),
		"slothlet_instance"
	);
	if (!tag) return false;
	const own = `${instance.instanceID ?? ""}`;
	return (
		tag === own || StringMethods.startsWith(own, `${tag}_reload_`) || StringMethods.startsWith(tag, `${splitText(own, "_reload_")[0]}`)
	);
}

/**
 * Register one holder's check: the `code-capabilities` patch's `hold`. A lifecycle token (no instance) registers none:
 * between a restart's teardown and its rebuild no instance's check is registered, as before (see `docs/LIFECYCLE.md`).
 * @param {string} holder - The instance ID, or a lifecycle token.
 * @param {object|null} instance - The instance, or null for a token.
 * @returns {void}
 * @private
 */
function holdCapabilityCheck(holder, instance) {
	if (instance === null || instance === undefined) return;
	// The check is the process's (see CHECKS) and holds the instance weakly: an instance dropped without shutting down is
	// collected, and the patch manager then lets its holder go, which takes the check out.
	const ref = new WeakRef(instance);
	const check = (name, route, importer, filename, runnerCompile, inspect) => {
		const of = WeakRefMethods.deref(ref);
		if (of === undefined) return;
		assertCapability(of, name, route, importsAsOwnFile(of, importer) ? importer : null, filename, runnerCompile, inspect);
	};
	let token = WeakMapMethods.get(OWNER_TOKENS, instance);
	if (token === undefined) {
		token = Objects.freeze({ __proto__: null });
		WeakMapMethods.set(OWNER_TOKENS, instance, token);
	}
	WeakMapMethods.set(CHECK_OWNERS, check, token);
	WeakMapMethods.set(CHECK_INSTANCES, check, new WeakRef(instance));
	registerCapabilityCheck(holder, check);
}

setCapabilityCheck(checkCapability);

/**
 * Reader of a node read through `self` by code the live runtime could not attribute to one call. It owns
 * nothing.
 * @type {object}
 * @private
 */
const UNATTRIBUTED_READER = Objects.freeze({ reader: "unattributed" });

/**
 * The loads whose file vitest's module runner has compiled (see {@link runnerCompilesLoad}).
 * @type {WeakSet<object>}
 * @private
 */
const RUNNER_COMPILED_LOADS = new WeakSet();

/**
 * The name each counted load was compiled under (see {@link runnerCompilesLoad}): a load the runner compiles twice
 * under the same name — a re-transform the shared server makes while the load runs — is allowed its second compile,
 * and no other name is (#1565).
 * @type {WeakMap<object, string>}
 * @private
 */
const RUNNER_COMPILED_LOAD_NAMES = new WeakMap();

/**
 * Every name a load of this instance's was compiled under by vitest's runner (see {@link runnerCompilesLoad}), by
 * instance. The runner compiles one name once and serves its later imports from its own cache, so a load that imports
 * under a name already compiled — a second reload under the first's stamp, running at once or after it — is never
 * compiled again, and a compile with no worker setup to verify it is then no load's.
 * @type {WeakMap<object, Set<string>>}
 * @private
 */
const RUNNER_COMPILED_NAMES = new WeakMap();

/**
 * The query a name or URL carries, in the spelling a URL gives it (`?a=1&b=2`, empty for none).
 * @param {string} text - The name or URL.
 * @returns {string} The query.
 * @private
 */
function queryOf(text) {
	return URLMethods.search(new URL(`file:///${regExpReplace(/^[^?]*/, String(text), "")}`));
}

/**
 * Whether a name code is compiled under is the URL a load imports its file from: the same file and the same query,
 * every parameter as the load gave it.
 * @param {string} filename - The name.
 * @param {string|null} url - The URL the load imports (null before it builds one).
 * @returns {boolean} True for the load's own name.
 * @private
 */
function namesLoadURL(filename, url) {
	return toComparablePath(filename) === toComparablePath(url) && queryOf(filename) === queryOf(url);
}

/**
 * The helper files of this instance's whose first compile shaped as vitest's runner makes one, with no worker setup to
 * verify it, was left to the code making it (see {@link runnerCompilesHelper}): by instance, each file as its
 * instance id and comparable path.
 * @type {WeakMap<object, Set<string>>}
 * @private
 */
const RUNNER_COMPILED_HELPERS = new WeakMap();

/**
 * Whether a name code is compiled under is a copy of a helper file this instance judges: tagged with this instance's
 * id, or with an id no instance that is up holds (an unknown instance, or one that has shut down or taken a new id,
 * whose copies are no running instance's), and naming a file the loader is not loading as a leaf and, for the instance's
 * own tag, no file its leaves were built from. The loader imports only leaves; every other file under an instance's tag
 * is a file a leaf imports, directly or through other helpers (see `helpers/instance-imports`).
 * @param {object} slothlet - The instance.
 * @param {*} filename - The name the code is compiled under.
 * @returns {"own"|"orphan"|null} "own" for a copy of a helper file of the instance's, "orphan" for a copy under an id no
 *   instance that is up holds, null otherwise.
 * @private
 */
function namesHelperCopy(slothlet, filename) {
	if (typeof filename !== "string") return null;
	const tag = RegExpMethods.exec(/[?&]slothlet_instance=([^&#]+)/, filename)?.[1] ?? null;
	if (tag === null) return null;
	const kind = tag === String(slothlet.instanceID) ? "own" : instanceIsUp(tag) ? null : "orphan";
	if (kind === null) return null;
	const loader = slothlet?.processors?.loader;
	if (typeof loader?.loadsOfFile !== "function") return null;
	if (loader.loadsOfFile(toComparablePath(filename)).length !== 0) return null;
	// A file the instance built leaves from is a leaf file, not a helper, once its load is over: code compiled under its
	// name is placed by the frames it runs in, as any code is (a supplier's code under a leaf's name runs as the supplier,
	// with the leaf's call as its ceiling).
	if (kind === "own" && fileNodes(slothlet, filename).length !== 0) return null;
	return kind;
}

/**
 * Whether a compile vitest's module runner makes of the code its server sent (see `helpers/vitest-worker-setup`) is
 * the loader's: the compile of a file this instance is loading now (the name it compiles under carries this instance's
 * tag and names a file the loader is loading, and that load's file has not been compiled yet; the load is then marked
 * compiled), or of this instance's own `self` module, which the vite plugin writes for a runtime import of one of the
 * instance's files (`slothlet-self:<instanceID>|…`), while the instance has a load running. A load is told apart from
 * another load of the file by the reload stamp it imports under: a compile is a load's only when the name carries that
 * load's stamp (a name with none, a load with none). A further verified compile of a name a counted, still-running load
 * was compiled under is that load's compile again: the shared vite server re-transforms a module under load, and the
 * runner's compile of what it sends then fires twice for one load (#1565). A first compile is a load's only under the
 * exact URL the load imports, and an unverified one never under a name the runner compiled a load under before.
 * @param {object} slothlet - The instance.
 * @param {*} filename - The name the code is compiled under (the module's id).
 * @param {boolean|null} runnerCompile - See {@link assertCapability}: only a verified compile (true) can be a repeat.
 * @returns {boolean} True for such a compile.
 * @private
 */
function runnerCompilesLoad(slothlet, filename, runnerCompile) {
	if (typeof filename !== "string") return false;
	// vite names a virtual module with a leading NUL.
	const selfName = StringMethods.startsWith(filename, "\0") ? StringMethods.slice(filename, 1) : filename;
	if (StringMethods.startsWith(selfName, "slothlet-self:")) {
		if (!StringMethods.startsWith(selfName, `slothlet-self:${String(slothlet.instanceID)}|`)) return false;
		const loader = slothlet?.processors?.loader;
		return typeof loader?.isLoading === "function" && loader.isLoading();
	}
	if (RegExpMethods.exec(/[?&]slothlet_instance=([^&#]+)/, filename)?.[1] !== String(slothlet.instanceID)) return false;
	// One compile per load, not per file: two loads of one file at once (two reloads of the path racing, #1565) compile
	// the file twice, and each compile is the load's own. Only the loads of the mount the name tags, under the reload
	// stamp it carries, can be this compile's: a name under another stamp, or a stamp no running load has (the repeat of
	// a load that is over), is no running load's.
	const loader = slothlet?.processors?.loader;
	const stamp = RegExpMethods.exec(/[?&]_reload=([^&#]+)/, filename)?.[1] ?? null;
	const loads =
		typeof loader?.loadsOfFile === "function" ? loader.loadsOfFile(toComparablePath(filename), runtime_frameModuleTag(filename)) : [];
	// A load whose compile was counted can be compiled again while it still runs: the server re-transforming the
	// module fires the runner's compile a second time for the same name. That second compile is the loader's own
	// too when it is verified as exactly the code the server sent for the name, so a verified compile is allowed when
	// a counted load of the file recorded this name as its compile. An unverified compile is told by nothing but its
	// name, and code of any module can compile under that name, so it is never taken as a repeat. The check comes first
	// so a repeat never takes the allowance of another load of the file that has not compiled yet, which would leave
	// that load's own compile refused.
	if (runnerCompile === true) {
		for (let index = 0; index < loads.length; index++) {
			if (WeakMapMethods.get(RUNNER_COMPILED_LOAD_NAMES, loads[index]) === filename) return true;
		}
	}
	// An unverified compile under a name the runner already compiled a load under is no load's: the runner compiled
	// that name once, and every later import of it, by this load or another, comes from its cache.
	let compiledNames = WeakMapMethods.get(RUNNER_COMPILED_NAMES, slothlet);
	if (runnerCompile !== true && compiledNames !== undefined && SetMethods.has(compiledNames, filename)) return false;
	// Otherwise the first load of the file, of the mount and under the stamp the compile names, whose compile has not
	// been counted yet and whose URL the name is exactly, is this compile's; loads whose compile was counted are passed
	// over. A name no load can take stays refused.
	for (let index = 0; index < loads.length; index++) {
		const load = loads[index];
		if (load.stamp !== stamp || WeakSetMethods.has(RUNNER_COMPILED_LOADS, load) || !namesLoadURL(filename, load.url)) continue;
		WeakSetMethods.add(RUNNER_COMPILED_LOADS, load);
		WeakMapMethods.set(RUNNER_COMPILED_LOAD_NAMES, load, filename);
		if (compiledNames === undefined) WeakMapMethods.set(RUNNER_COMPILED_NAMES, slothlet, (compiledNames = new Set()));
		SetMethods.add(compiledNames, filename);
		return true;
	}
	return false;
}

/**
 * Whether a compile vitest's module runner would make of a copy of a helper file of this instance's is left to the code
 * making it, as any other code's is, rather than placed as the helper's code. A verified compile (`runnerCompile` true:
 * exactly the code vitest's server sent for the name, one compile per reply) always is. An unverified one (no worker
 * setup records what the server sent) is so only for the name slothlet gives the instance's copy of a helper file (the
 * file's path with the instance's id as its only query parameter), while the helper is evaluated for the first time
 * inside a load of a file importing it, as the instance's import record has it (see `runtime_loadingHelper` in
 * `frame-placement`), and only for the first compile of the helper file: an instance has one copy of each helper file,
 * which vitest compiles once, and every other compile under a name of a copy of the file is placed as the helper's, as
 * every later compile of a loading file is.
 * @param {object} slothlet - The instance.
 * @param {*} filename - The name the code is compiled under (the module's id).
 * @param {boolean|null} runnerCompile - See {@link assertCapability}.
 * @returns {boolean} True for such a compile.
 * @private
 */
function runnerCompilesHelper(slothlet, filename, runnerCompile) {
	if (runnerCompile === false || namesHelperCopy(slothlet, filename) !== "own") return false;
	if (runnerCompile === true) return true;
	if (RegExpMethods.exec(/^[^?#]*\?slothlet_instance=[^&#]+$/, filename) === null) return false;
	if (!runtime_loadingHelper(slothlet, toComparablePath(filename))?.paths?.length) return false;
	let compiled = WeakMapMethods.get(RUNNER_COMPILED_HELPERS, slothlet);
	if (compiled === undefined) WeakMapMethods.set(RUNNER_COMPILED_HELPERS, slothlet, (compiled = new Set()));
	const key = `${String(slothlet.instanceID)}\u0000${toComparablePath(filename)}`;
	if (SetMethods.has(compiled, key)) return false;
	SetMethods.add(compiled, key);
	return true;
}

/**
 * Refuse code compiled under the name of a file this instance is loading now (every load of it) a capability that no
 * rule opens for that load's module path; a load whose paths are not known yet is refused it. Code compiled under the
 * name of a copy of one of the instance's helper files is placed as that helper's code: decided as the paths of the
 * api files importing it while one of them loads, and refused otherwise; under the name of a helper copy tagged with an
 * id no instance that is up holds, it is refused. A name tagged with another instance's id is
 * that instance's to judge while it is up with a check of its own registered (two instances load the same file under
 * their own tags, and the compile hooks are shared by the process); a name tagged with an id no registered check holds
 * (an unknown instance, or one that has shut down) is judged here as any other.
 * @param {object} slothlet - The instance.
 * @param {object} permissionManager - Its permission manager.
 * @param {string} name - The capability.
 * @param {string} route - What the code used.
 * @param {*} filename - The name the code is compiled under.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_CAPABILITY_REFUSED`.
 * @private
 */
function assertNamedLoads(slothlet, permissionManager, name, route, filename) {
	if (typeof filename !== "string") return;
	const loader = slothlet?.processors?.loader;
	if (typeof loader?.loadsOfFile !== "function") return;
	const tag = RegExpMethods.exec(/[?&]slothlet_instance=([^&#]+)/, filename)?.[1] ?? null;
	if (tag !== null && tag !== String(slothlet.instanceID) && hasCapabilityCheck(tag)) return;
	const loads = loader.loadsOfFile(toComparablePath(filename));
	for (let index = 0; index < loads.length; index++) {
		const paths = loads[index].paths;
		if (paths?.length) permissionManager.assertCapabilityForPaths(paths, name, route);
		else permissionManager.assertCapability(UNATTRIBUTED_READER, name, route);
	}
	if (loads.length) return;
	const copy = namesHelperCopy(slothlet, filename);
	if (copy === null) return;
	const helper = copy === "own" ? runtime_loadingHelper(slothlet, toComparablePath(filename)) : null;
	if (helper?.paths?.length) permissionManager.assertCapabilityForPaths(helper.paths, name, route);
	else permissionManager.assertCapability(UNATTRIBUTED_READER, name, route);
}

/**
 * Refuse module code of this instance a built-in capability no rule opens for it (see
 * `PermissionManager#assertCapability`), told as any other access is: the call running, read from the stack where
 * calls are in flight; while no call runs, the code's own frames (a function a module handed out, run by the host, is
 * its definer's). Code the live runtime cannot attribute is refused; the host's own code, a package's run by the host,
 * and another instance's code are left to their own checks.
 *
 * @param {object} slothlet - The instance.
 * @param {string} name - The capability.
 * @param {string} route - What the code used, for the error.
 * @param {string|null} [moduleFile=null] - A file of this instance's the code is known to belong to (an import it
 *   makes as it links), so that code is never taken for the host's.
 * @param {*} [filename=null] - The file name the code is compiled under, when one is given: a real file outside the
 *   caller's own folder is refused even where a rule opens the capability.
 * @param {boolean|null} [runnerCompile=false] - Whether the call is vitest's compile of exactly the code its server sent
 *   for `filename` (see `helpers/vitest-worker-setup`): allowed once for a file of this instance's that is loading now,
 *   as Node's own loader compiling the file would be. Null when no worker setup records what the server sent: the first
 *   such compile of a loading file is then decided by the code that makes it, as any other code is.
 * @param {function(object): {name: string, route: string}|null} [inspect=null] - A question the call
 *   carries, put only to code this check decides for (the host's call is never asked): it answers the capability and
 *   route to refuse with, or that this call is not one the question is about, in which case nothing is asked and the
 *   call goes on as given.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_CAPABILITY_REFUSED`.
 * @internal
 * @example
 * assertCapability(slothlet, "code", "new Function");
 */

function assertCapability(slothlet, name, route, moduleFile = null, filename = null, runnerCompile = false, inspect = null) {
	const permissionManager = slothlet?.handlers?.permissionManager;
	if (!permissionManager?.isEnabled?.()) return;
	// vitest's module runner compiling the code its server sent for a file of this instance's that is loading now: the
	// loader's own compile of the file, as Node's loader compiling it would be. One such compile per load.
	if (runnerCompile === true && runnerCompilesLoad(slothlet, filename, true)) return;
	// With no worker setup recording what vitest's server sent (vitest without the vite plugin, `server.deps.inline`
	// only), the runner's compile of a loading file cannot be told from other code by what it compiles. The first
	// runner-shaped compile of each load is then decided by the code making it, as below: vitest's runner is no
	// module's code, and a module's own code compiling under the name is still its own and refused. Every later compile
	// under the name is placed as the file's code.
	const unverifiedRunnerCompile = runnerCompile === null && runnerCompilesLoad(slothlet, filename, null);
	// vitest's runner compiling a copy of one of the instance's helper files: decided by the code making it, as below
	// (vitest's runner is no module's code). A helper is no load, so the verified compile is not answered above.
	const runnerHelperCompile = runnerCompilesHelper(slothlet, filename, runnerCompile);
	// Any other code compiled under the name of a file this instance is loading now, or of a copy of one of its helper
	// files, is placed as that file's code, whoever compiles it: decided as the file's module path, as its own top-level
	// code is.
	if (!unverifiedRunnerCompile && !runnerHelperCompile) assertNamedLoads(slothlet, permissionManager, name, route, filename);
	const contextManager = slothlet.contextManager;
	const identity = contextManager?.getCallerIdentity?.(slothlet.instanceID);
	let caller = runtime_callerOf(slothlet, identity);
	// A guarded built-in a module's code bound and handed away runs later with no module code on the stack (#1954): the
	// call is the binding module's own, judged as its direct call would be. Only a hand-off's own invocation carries the
	// callers, and only for the instances whose code bound it.
	if (caller === null && HANDED_CALLERS !== null) {
		const handed = WeakMapMethods.get(HANDED_CALLERS, slothlet);
		if (handed !== undefined) caller = handed;
	}
	// A file of the instance's linking an import: its own code, whatever the stack says (nothing of the file's runs yet).
	if (caller === null && moduleFile !== null) caller = UNATTRIBUTED_READER;
	// A call being asked may put its own question once the code calling is known to be one this check decides for: the
	// signal a kill call carries and a binding name, read as they are given.
	// It answers the capability and route to refuse with, or that this call is not one the question is about — nothing
	// is then asked of it, and the call goes on as given. The host's call is never asked.
	let askedName = name;
	let asked = route;
	if (inspect !== null && caller !== null) {
		const found = inspect(caller);
		if (found === null) return;
		askedName = found.name;
		asked = found.route;
	}
	// A file's own top-level code as it first loads, or an import it links, before any node stands for it: decided as the
	// file's module path (S4), as the loader reads it ahead of the build. Code that names no file loading (a helper's top
	// level, code no load accounts for) stays refused. A hand-off a loading file's top level bound carries the load's
	// paths and file with it (#1954): by the call nothing is loading, so its record answers them, and they are judged
	// here as the file's own direct call is.
	if (caller === UNATTRIBUTED_READER || caller?.reader === UNATTRIBUTED_READER) {
		const load = caller === UNATTRIBUTED_READER ? runtime_loadingFileRunning(slothlet, moduleFile) : caller;
		if (load?.paths?.length) {
			permissionManager.assertCapabilityForPaths(load.paths, askedName, asked);
			if (filename !== null && namesForeignFile(filename, load.path)) {
				permissionManager.assertCapabilityForPaths(
					load.paths,
					askedName,
					asked,
					filename === BINDING_NAME ? "binding" : "foreign-filename"
				);
			}
			return;
		}
	}
	permissionManager.assertCapability(caller, askedName, asked);
	// Code a leaf wrote running inside another leaf's call (a closure it handed out, run by that call's code) has the
	// call it runs inside as its ceiling, as for any access: each of those leaves has to be allowed too, also when both
	// are leaves of one module.
	if (identity?.currentWrapper && caller === identity.currentWrapper) {
		for (let i = 0, ceilings = identityCeilings(identity); i < ceilings.length; i++) {
			permissionManager.assertCapability(ceilings[i], askedName, asked);
		}
	}
	// Opened for the caller: compiling under the name of a real file outside its own folder is still refused, since the
	// code would be placed as that file's (a package's, another module's, the host's).
	if (filename === null || caller === null || caller === UNATTRIBUTED_READER) return;
	if (namesForeignFile(filename, caller.____slothletInternal?.filePath ?? null)) {
		permissionManager.assertCapability(caller, askedName, asked, filename === BINDING_NAME ? "binding" : "foreign-filename");
	}
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them (see `ownBindingsRefusal` in
 * `helpers/instance-imports`).
 * @param {string} consumer - The file asking.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"lib/handlers/unified-wrapper/rules",
			"lib/handlers/unified-wrapper/views",
			"lib/patches/code-capabilities"
		])
	)
		throw ownBindingsRefusal("lib/helpers/capability-context", import.meta.url);
	if (consumer === "lib/patches/code-capabilities")
		return {
			installCapabilityWrappers: runtime_enable,
			removeCapabilityWrappers: runtime_disable,
			holdCapabilityCheck,
			releaseCapabilityCheck
		};
	return { UNATTRIBUTED_READER };
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}).
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet.
 * @param {string} consumer - The file asking.
 * @param {string[]} consumers - The files that take them.
 * @returns {boolean} True, once, for each file listed.
 * @private
 */
function mayTakeInternals(consumer, consumers) {
	if (internalsTaken === undefined) internalsTaken = { __proto__: null };
	let listed = false;
	for (let i = 0; i < consumers.length; i++) if (consumers[i] === consumer) listed = true;
	if (!listed || typeof consumer !== "string") return false;
	if (internalsTaken[consumer] === true) return isOwnTopLevelOf(consumer);
	internalsTaken[consumer] = true;
	return true;
}
