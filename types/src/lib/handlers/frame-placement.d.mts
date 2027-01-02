/**
 * Reduce a source location — a filesystem path or a URL — to a form two spellings of the same file
 * compare equal in.
 *
 * A stack frame names a module by URL (`file:///…/x.mjs?slothlet_instance=…`, percent-encoded),
 * while a wrapper records its file and a module its root folder as whatever the loader was handed —
 * usually a plain path. The scheme, query, hash and percent-encoding are dropped from a URL,
 * separators are made forward slashes, and a trailing slash is removed, so a root compares as a
 * prefix of the files inside it.
 *
 * @param {string} value - A path or URL.
 * @returns {string} The comparable form.
 * @internal
 *
 * @example
 * toComparablePath("file:///srv/app/api/x.mjs?slothlet_instance=a"); // "/srv/app/api/x.mjs"
 * toComparablePath("C:\\app\\api\\"); // "C:/app/api"
 */
export function toComparablePath(value: string): string;
/**
 * Whether a stack frame's function text names a suspended call's entry function. Only the text before
 * the location is searched, so a name inside the path cannot match by accident.
 * @param {string} head - The frame's text before its location.
 * @param {{fnNames?: string[], fnName?: string}} entry - A suspended call.
 * @returns {boolean} True when the frame is that function.
 * @private
 */
export function runtime_namesEntry(head: string, entry: {
    fnNames?: string[];
    fnName?: string;
}): boolean;
/**
 * Frames from a stack formatted as text (an engine without V8's call-site hook: Firefox, Safari), innermost first.
 *
 * Code compiled from a string is marked `evaluated`, whichever engine wrote the line, so it is never taken for the
 * code of the file that compiled it:
 *
 * - V8: `at f (eval at g (file.js:3:9), <anonymous>:1:1)`.
 * - SpiderMonkey (Firefox): the location names the file and line the code was compiled at, then what compiled it:
 *   `f@file.js line 3 > eval:1:1`, `anonymous@file.js line 3 > Function:1:1`, nested `… line 3 > eval line 1 > eval:1:1`.
 *   Any location with a ` line N > ` step is taken as compiled code.
 * - JavaScriptCore (Safari): eval and `Function` code has no location at all: `eval code@`, `anonymous@`. A line whose
 *   location is empty is taken as compiled code, whatever its function name says, as a function name is not to be
 *   trusted (see {@link parseStackFrame}).
 *
 * A built-in's frame (`map@[native code]`) has no location and is passed over.
 *
 * @param {string} text - The stack.
 * @param {number} limit - The frame budget the stack was captured with.
 * @returns {Array<{head: string, path: string, line: string, async: boolean, evaluated: boolean, hash: null, key: null, enter: "leaf"|"call"|null, gap: boolean}> & {truncated: boolean, trailingGap: boolean}} The frames.
 * @internal
 * @example
 * textFrames("@http://host/api/run.mjs line 3 > eval:1:1\nrun@http://host/api/run.mjs:3:9", 10);
 * // [{ path: "http://host/api/run.mjs line 3 > eval", evaluated: true, … }, { path: "http://host/api/run.mjs", evaluated: false, … }]
 */
export function textFrames(text: string, limit: number): Array<{
    head: string;
    path: string;
    line: string;
    async: boolean;
    evaluated: boolean;
    hash: null;
    key: null;
    enter: "leaf" | "call" | null;
    gap: boolean;
}> & {
    truncated: boolean;
    trailingGap: boolean;
};
/**
 * The frames that walk has visited so far: the cost of telling code outside every export of a file from the leaf that
 * called it, which grows with the depth of such code and is what a test of the walk compares.
 * @returns {number} The count.
 * @internal
 * @example
 * const before = frameWalkCount();
 * api.leaf();
 * frameWalkCount() - before; // the frames the call's walk visited
 */
export function frameWalkCount(): number;
/**
 * How many instances the classes of code at a site are kept for (see {@link runtime_siteClass}): an instance that has shut
 * down keeps none.
 * @returns {number} The count.
 * @internal
 * @example
 * siteClassInstances(); // 1 while one instance runs
 */
export function siteClassInstances(): number;
/**
 * How many locations have scripts learned (see {@link SCRIPT_HASHES}).
 * @returns {number} The count.
 * @internal
 * @example
 * learnedScriptCount(); // 8
 */
export function learnedScriptCount(): number;
/**
 * Whether a frame runs in a script other than every one its location's code was seen to run in: code compiled under
 * that location by someone else (`vm.runInThisContext`, `new vm.Script`, `vm.compileFunction`, `Module#_compile`),
 * which can name any file it likes (#597). A location with no script known, or an engine that reports no hash, says
 * nothing either way.
 * @param {{hash: string|null, key: string|null}} frame - A frame.
 * @returns {boolean} True when the frame cannot be the location's own code.
 * @internal
 */
export function isForeignScript(frame: {
    hash: string | null;
    key: string | null;
}): boolean;
/**
 * Whether a frame the frame placer placed by its plain path alone (a module's folder, a CommonJS file) does not run
 * that file's own source (#597, #691): code compiled under a file name in a module's folder that is not there, or
 * whose source is something else. Such code is no module's, wherever it is read.
 * @param {{path: string, hash: string|null, key: string|null}} frame - A frame.
 * @param {{unverified?: boolean}|null} placement - What the placer answered for it.
 * @returns {boolean} True when the frame cannot be the code its placement names.
 * @internal
 */
export function isUnverifiedCode(frame: {
    path: string;
    hash: string | null;
    key: string | null;
}, placement: {
    unverified?: boolean;
} | null): boolean;
/**
 * Split one stack-trace line into the text naming the function and the location it runs at.
 *
 * Attribution must be decided by the location alone. The function name is printed first and is not
 * trustworthy — a computed method key (`{ ["/path/to/other/module.mjs"]() {} }`) puts arbitrary text,
 * including another module's path, into it. So the location is taken from where each engine puts
 * it, never searched for anywhere in the line:
 *
 * - V8: `at name (location)` — the last balanced parenthesis group — or `at [async ]location`.
 * - SpiderMonkey / JavaScriptCore: `name@location` — after the last `@` that starts a URL or path.
 *
 * The trailing `:line:column` is removed and the location reduced with {@link toComparablePath}.
 *
 * @param {string} line - One line of `Error#stack`.
 * @returns {{head: string, path: string}|null} The text before the location and the location's
 *   comparable path, or null for a line that is not a frame (the message line, an unbalanced one).
 * @internal
 *
 * @example
 * parseStackFrame("    at run (file:///srv/app/api/run.mjs?q=1:4:9)"); // { head: "at run ", path: "/srv/app/api/run.mjs" }
 * parseStackFrame("run@http://host/api/run.mjs:4:9"); // { head: "run", path: "http://host/api/run.mjs" }
 */
export function parseStackFrame(line: string): {
    head: string;
    path: string;
} | null;
/**
 * Whether a frame's path is slothlet's own code: this copy's sources. A frame of the brand-patch registry's file is
 * not one: it stands for the built-in member it wraps (see {@link isRegistryPath}).
 * @param {string} path - The frame's comparable path.
 * @returns {boolean} True for a framework frame.
 * @internal
 */
export function isFrameworkPath(path: string): boolean;
/**
 * Whether a frame's path is the brand-patch registry's file (#981, MF-1): a wrapper's frame stands for the built-in it
 * wraps, which has no location, so a walk treats it as it treats a builtin's (passed over, marking a gap). Never a
 * framework frame, or an engine-only chain a module queues through a wrapper would read as slothlet's own work.
 * @param {string} path - The frame's comparable path.
 * @returns {boolean} True for a registry frame.
 * @internal
 */
export function isRegistryPath(path: string): boolean;
/**
 * A new empty list with no prototype, for lists of slothlet's own entries kept inside slothlet's own code: an element is
 * written to it as `list[list.length] = value` without any check, as nothing a module puts on `Array.prototype` or
 * `Object.prototype` is on its chain. Read by index and length only (it has no iterator).
 * @returns {Array<object>} The list.
 * @internal
 */
export function bareList(): Array<object>;
/**
 * The calls of a list whose entry function a stack frame's text names (see {@link runtime_namesEntry}).
 *
 * Calls of one function go by the same names, so the list is grouped by them once and each group's names are tested
 * once; a list read again (a placement's matches, a caller's candidates) answers for the same frame text by a lookup.
 * The list is only read, and the answer may be the list itself or shared, so it is only read too.
 *
 * @param {ArrayLike<{fnNames?: string[], fnName?: string}>} list - The calls. The list is not changed afterwards.
 * @param {string} head - The frame's text before its location.
 * @returns {ArrayLike<object>} The calls the frame names, in the list's order.
 * @internal
 */
export function runtime_namedAmong(list: ArrayLike<{
    fnNames?: string[];
    fnName?: string;
}>, head: string): ArrayLike<object>;
/**
 * Whether a frame is one the microtask runner puts below a resumed function: a resumed function has
 * nothing of its own below it. Node also drains the microtask queue between the callbacks of one timer list and of
 * the immediate queue, so a function resumed there has the timers' own frames (`listOnTimeout`, `processTimers`,
 * `processImmediate`) below the runner's. While async hooks are enabled (with `AsyncContextFrame` off by any
 * `AsyncLocalStorage` in use, slothlet's own included; in any case by `async_hooks.createHook()`), Node calls those queues through
 * `callbackTrampoline` as well, which is one more of Node's own frames below them. That frame counts only when its
 * script hashes as Node's own.
 * @param {{path: string, head: string, hash?: string|null}} frame - A frame.
 * @returns {boolean} True for a runner frame.
 * @internal
 */
export function isRunnerFrame(frame: {
    path: string;
    head: string;
    hash?: string | null;
}): boolean;
/**
 * Whether a value a module's call returned is a prototype of a module's class (or a view of one), which the host gets
 * as the object itself under either runtime and with the permission system on or off (#667, #726).
 * @param {object} wrapper - The call's wrapper.
 * @param {*} value - What the call returned.
 * @returns {boolean} True for such a prototype.
 * @internal
 */
export function isHostPrototype(wrapper: object, value: any): boolean;
/**
 * Whether a value is a stand-in slothlet hands a module's code out as (#597), already set up to run as its module.
 * @param {*} value - The value.
 * @returns {boolean} True for a stand-in.
 * @internal
 */
export function isHandedOut(value: any): boolean;
/**
 * Whether a call is handed anything that can run its caller's code while it executes: a receiver or an
 * argument with a `toString`, a getter, a Proxy trap or a callback of the caller's (#597). Plain data does not
 * count (see {@link runtime_isPlainData}). Only such a call ever reads the stack to find who supplied the code
 * that is running.
 *
 * @param {*} thisArg - The call's receiver.
 * @param {ArrayLike<*>|null|undefined} args - The call's arguments.
 * @param {object|null} [slothlet=null] - The instance the call is made in, whose `permissions.search` bounds the search.
 * @returns {boolean} True when the call is to be checked for supplied code.
 * @internal
 */
export function carriesCallerCode(thisArg: any, args: ArrayLike<any> | null | undefined, slothlet?: object | null): boolean;
/**
 * The code a module's call into another leaf is handed, as its caller handed it (#1026): each argument that can carry
 * code, and the functions and code objects nested in plain data among them, within the instance's `permissions.search`
 * ({@link searchDepth}, {@link searchProperties}). What the callee returns of these is handed back to the caller as the
 * very value it handed in, as in plain JavaScript: the caller already holds it, so nothing is granted.
 *
 * Read from the arguments as the caller handed them, recorded before the class prototype guard and the hand-in turn
 * them into what the callee holds, and as the call starts, before the callee's code runs, so nothing the callee puts
 * into the caller's data counts. A list nothing recorded (made by a hook) gives nothing. A view the caller holds (a
 * Proxy) counts as itself and is not looked into, and an accessor is not read: decided from `typeof` and property
 * descriptors, so nothing of the caller's runs.
 *
 * @param {ArrayLike<*>|null|undefined} args - The arguments the call's code receives.
 * @param {object|null} [slothlet=null] - The instance whose `permissions.search` bounds the search.
 * @returns {WeakSet<object>|null} The values, or null when there are none.
 * @internal
 * @example
 * callerHeldCode([fn, { inner: { cb } }], slothlet); // holds fn and cb, when the caller handed that list
 */
export function callerHeldCode(args: ArrayLike<any> | null | undefined, slothlet?: object | null): WeakSet<object> | null;
/**
 * The definer of code of the instance that no call on the stack accounts for, picking up in a job of its own (a then
 * getter the engine runs while it resolves a call's promise, #1455): the leaf its file was built for, or, for a helper
 * file's code, the modules whose api files import the helper — the author answer's definer, without the call it runs
 * inside (the job has no call of its own; the async runtime's ambient there names no module). Null when neither names
 * anyone, or the frame does not run the file's own source.
 * @param {{wrapper: object}} record - A call of the instance (any genuine wrapper of it, for the instance and nothing
 *   else).
 * @param {{path: string, line: string}} frame - The code's frame.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|null} The definer, with several authors among its
 *   ceiling.
 * @internal
 */
export function runtime_orphanDefiner(record: {
    wrapper: object;
}, frame: {
    path: string;
    line: string;
}): {
    wrapper: object;
    ceiling: object | ReadonlyArray<object>;
} | null;
/**
 * The load records an instance holds (see {@link createModuleLoad}): one per file the instance's loads loaded, each
 * carrying the mount it was loaded for, the work its generation still holds, and whether it was drained (#1041). The
 * records themselves, so the drain decision and the tests read and act on the ones the counting holds. Given the api
 * the instance returned (its `boundApi`), the instance it stands for answers instead: the proxy is what a host holds,
 * and it is the same proxy across a reload and a restart.
 * @param {object} slothlet - The instance, or the api the instance returned.
 * @returns {Array<object>} The records.
 * @internal
 *
 * @example
 * generationRecords(slothlet);
 */
export function generationRecords(slothlet: object): Array<object>;
/**
 * Whether what a module hands out and is handed is set up as that module's code (#597, #726): only while the
 * permission system of the wrapper's instance is on and `permissions.caller.attribution` is `"precise"` (the default). Then a
 * value that is itself code (a function, a class, a class instance, a generator, a promise, a Proxy export) is a
 * stand-in recording the module as its definer; plain data passes as itself unsearched, and code nested in it is told
 * by its frames when it runs. With `"fast"`, or with the permission system not on (no `permissions` config,
 * `mode: "off"`, `enabled: false` or `mode: "disabled"`), nothing is wrapped and frames tell every definer.
 * @param {object|null|undefined} wrapper - A wrapper of the module.
 * @returns {boolean} True while code is handed out as stand-ins.
 * @internal
 */
export function handsOutAsModule(wrapper: object | null | undefined): boolean;
/**
 * Whether a module call's result is passed through {@link attributeResult} (#726): while the permission system of the
 * wrapper's instance is on, under either `permissions.caller.attribution`. `"precise"` hands out code as stand-ins there;
 * `"fast"` hands back only a node's own Proxy export as the node's member.
 * @param {object|null|undefined} wrapper - A wrapper of the module.
 * @returns {boolean} True while results are attributed.
 * @internal
 */
export function attributesResults(wrapper: object | null | undefined): boolean;
/**
 * How many references the instance's file index holds at a file (see {@link LEAF_FILES}): the pass a query at the
 * file makes over them (see {@link runtime_leavesAtFile}). Test-facing, as stack-read's read counter is: a reload
 * or remove that leaves the wrappers it replaced indexed grows it past the nodes the tree holds (#1236).
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, named as the code does; converted here the way registration does.
 * @returns {number} The references indexed at the file.
 *
 * @example
 * leafFileRegistryCount(slothlet, addFilePath); // the references the index holds at the file
 */
export function leafFileRegistryCount(slothlet: object, path: string): number;
/**
 * Whether a call's identity is resolved from the stack (see {@link resolveSupplier}) rather than taken as its leaf's.
 * @param {{wrapper: object, flagged: boolean}|null|undefined} record - The call.
 * @returns {boolean} True when it is.
 * @internal
 */
export function resolvesSupplier(record: {
    wrapper: object;
    flagged: boolean;
} | null | undefined): boolean;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/**
 * Directory holding slothlet's own sources (`src/` or `dist/`).
 *
 * The frames at the top of every capture are the framework's — the gate, the wrapper, this
 * resolver. They are never attributed to a module by folder, even when a module's root folder
 * happens to contain slothlet's install (a base of `./` with slothlet in `node_modules`).
 * @type {string}
 * @private
 */
export const FRAMEWORK_DIR: string;
/**
 * The record a wrapper is registered with (see {@link registerLeafFileCollected}), which the finalizer prunes from: the
 * instance it belongs to, held weakly so a dying instance's index is not held for the callback, and the wrapper's
 * reference record in the index (see {@link LEAF_FILE_REFERENCES}).
 */
export type LeafFileCollectedHeld = {
    /**
     * - The instance the wrapper belongs to.
     */
    instance: WeakRef<object>;
    /**
     * - The wrapper's reference record.
     */
    references: Map<string, WeakRef<object>>;
};
/** @type {typeof runtime_importedLocations} */
declare const guarded_runtime_importedLocations: typeof runtime_importedLocations;
/** @type {typeof runtime_realComparablePath} */
declare const guarded_runtime_realComparablePath: typeof runtime_realComparablePath;
/** @type {typeof runtime_entryNames} */
declare const guarded_runtime_entryNames: typeof runtime_entryNames;
/** @type {typeof runtime_captureFrames} */
declare const guarded_runtime_captureFrames: typeof runtime_captureFrames;
/** @type {typeof runtime_captureBudget} */
declare const guarded_runtime_captureBudget: typeof runtime_captureBudget;
/** @type {typeof runtime_windowHoldsOnlyOwn} */
declare const guarded_runtime_windowHoldsOnlyOwn: typeof runtime_windowHoldsOnlyOwn;
/** @type {typeof forgetInstanceScripts} */
declare const guarded_forgetInstanceScripts: typeof forgetInstanceScripts;
/** @type {typeof enterCall} */
declare const guarded_enterCall: typeof enterCall;
/** @type {typeof describeCall} */
declare const guarded_describeCall: typeof describeCall;
/** @type {typeof createFramePlacer} */
declare const guarded_createFramePlacer: typeof createFramePlacer;
/** @type {typeof stackHoldsInstanceCode} */
declare const guarded_stackHoldsInstanceCode: typeof stackHoldsInstanceCode;
/** @type {typeof setApiValueCheck} */
declare const guarded_setApiValueCheck: typeof setApiValueCheck;
/** @type {typeof setResultAttributor} */
declare const guarded_setResultAttributor: typeof setResultAttributor;
/** @type {typeof attributeResult} */
declare const guarded_attributeResult: typeof attributeResult;
/** @type {typeof setHostPrototypeCheck} */
declare const guarded_setHostPrototypeCheck: typeof setHostPrototypeCheck;
/** @type {typeof setHandedOutCheck} */
declare const guarded_setHandedOutCheck: typeof setHandedOutCheck;
/** @type {typeof setInboundOriginal} */
declare const guarded_setInboundOriginal: typeof setInboundOriginal;
/** @type {typeof handedLeafFunctions} */
declare const guarded_handedLeafFunctions: typeof handedLeafFunctions;
/** @type {typeof supplierChainCeiling} */
declare const guarded_supplierChainCeiling: typeof supplierChainCeiling;
/** @type {typeof resolveSupplier} */
declare const guarded_resolveSupplier: typeof resolveSupplier;
/** @type {typeof recordInstanceOwner} */
declare const guarded_recordInstanceOwner: typeof recordInstanceOwner;
/** @type {typeof isInstanceOwnerFile} */
declare const guarded_isInstanceOwnerFile: typeof isInstanceOwnerFile;
/** @type {typeof installViteHostRegistry} */
declare const guarded_installViteHostRegistry: typeof installViteHostRegistry;
/** @type {typeof installViteLoadedRegistry} */
declare const guarded_installViteLoadedRegistry: typeof installViteLoadedRegistry;
/** @type {typeof setModuleNodeResolver} */
declare const guarded_setModuleNodeResolver: typeof setModuleNodeResolver;
/** @type {typeof createModuleLoad} */
declare const guarded_createModuleLoad: typeof createModuleLoad;
/** @type {typeof loadOnStack} */
declare const guarded_loadOnStack: typeof loadOnStack;
/** @type {typeof outerCallerCeiling} */
declare const guarded_outerCallerCeiling: typeof outerCallerCeiling;
/** @type {typeof ownReceiver} */
declare const guarded_ownReceiver: typeof ownReceiver;
/** @type {typeof frameDefiner} */
declare const guarded_frameDefiner: typeof frameDefiner;
/** @type {typeof runtime_resumedCall} */
declare const guarded_runtime_resumedCall: typeof runtime_resumedCall;
/** @type {typeof isLeafFileFunction} */
declare const guarded_isLeafFileFunction: typeof isLeafFileFunction;
/** @type {typeof registerLeafFile} */
declare const guarded_registerLeafFile: typeof registerLeafFile;
/** @type {typeof dropLeafFileReferences} */
declare const guarded_dropLeafFileReferences: typeof dropLeafFileReferences;
/** @type {typeof releaseLeafFileRefs} */
declare const guarded_releaseLeafFileRefs: typeof releaseLeafFileRefs;
/** @type {typeof runtime_acceptedRegistryPath} */
declare const guarded_runtime_acceptedRegistryPath: typeof runtime_acceptedRegistryPath;
/** @type {typeof runtime_codeWritersOnStack} */
declare const guarded_runtime_codeWritersOnStack: typeof runtime_codeWritersOnStack;
/** @type {typeof runtime_loadingFileRunning} */
declare const guarded_runtime_loadingFileRunning: typeof runtime_loadingFileRunning;
/** @type {typeof runtime_loadingTopLevel} */
declare const guarded_runtime_loadingTopLevel: typeof runtime_loadingTopLevel;
/**
 * The locations a suspended call's module was imported from, in the comparable form a stack frame's
 * location is reduced to (#601): a browser resolver's URL, or a TypeScript leaf's compiled copy.
 *
 * @param {object|null} wrapper - The wrapper being called.
 * @param {string|null} filePath - Its file.
 * @returns {Set<string>|null} Comparable locations, or null when none were recorded.
 * @private
 */
declare function runtime_importedLocations(wrapper: object | null, filePath: string | null): Set<string> | null;
/**
 * The comparable form of a file's real path, when it differs from the path given (#601 review).
 *
 * Node reports a module in a stack frame by its real path, symlinks resolved, while slothlet records
 * the path it scanned. A base reached through a symlink (a package in a pnpm `node_modules`, a linked
 * workspace) therefore names every one of its files differently in a frame. Resolved once per path;
 * outside Node, or for a path that does not resolve, there is nothing to add.
 *
 * @param {string|null} filePath - A scanned path.
 * @returns {string|null} The real path's comparable form, or null when it is the same or unknown.
 * @private
 */
declare function runtime_realComparablePath(filePath: string | null): string | null;
/**
 * The names a suspended call's entry function can appear under in a stack frame.
 * @param {string} apiPath - The call's api path.
 * @param {object|null} currentWrapper - The wrapper entered.
 * @returns {string[]} Its api key, and the function's own name when that is another.
 * @private
 */
declare function runtime_entryNames(apiPath: string, currentWrapper: object | null): string[];
/**
 * Read the current call stack as frames, innermost first: each frame's function text, its location in
 * comparable form, and the raw text to look for an instance's import tag in.
 *
 * On V8 (Node, Chromium) the engine hands over structured call sites, which skips formatting and
 * re-parsing every frame as text: the capture runs on every identity read while a call is suspended, so
 * that cost is paid per api call and per promise reaction. Elsewhere the formatted trace is parsed.
 *
 * The frame budget is set for this capture only: the caller's frame sits below slothlet's own wrapper
 * frames, and the default of 10 can cut it off in a deep chain. The trace reports whether the budget cut it
 * short, so a reader that found nothing can look deeper. The formatter is slothlet's own, set for this
 * capture by {@link readStack}, which also holds the global `Error` and the frame budget as plain values for
 * the read: a formatter, an accessor or another `Error` a leaf installed could otherwise blank or forge the
 * frames this resolver matches on, and a caller that cannot be attributed would be let through as though it
 * were the host. Everything is put back immediately, so a legitimate consumer's formatter is unaffected.
 * When the read cannot be held that way (a setting fixed in place) the access is refused.
 *
 * @param {number} limit - The most frames to capture.
 * @returns {Iterable<{head: string, path: string, line: string, async: boolean, evaluated: boolean, hash: string|null, key: string|null, enter: "leaf"|"call"|null, gap: boolean}> & {truncated: boolean, trailingGap: boolean}} The frames.
 * @throws {SlothletError} PERMISSION_DENIED when the stack cannot be read with slothlet's own formatter.
 * @private
 */
declare function runtime_captureFrames(limit: number): Iterable<{
    head: string;
    path: string;
    line: string;
    async: boolean;
    evaluated: boolean;
    hash: string | null;
    key: string | null;
    enter: "leaf" | "call" | null;
    gap: boolean;
}> & {
    truncated: boolean;
    trailingGap: boolean;
};
/**
 * A capture read again at a smaller frame budget: the same sites, stopped at the budget, with the
 * truncated flag and the trailing gap a capture taken at that budget would carry. The budget counts
 * every site the engine walked, as a capture's own does, so a trace cut off at the smaller budget is
 * exactly the trace a fresh capture at it would hold. Structured captures only: the text path's frames
 * are parsed from text that drops a builtin's and an unparseable line (and an engine without the
 * call-site hook may ignore the stack limit), so a view of its deeper capture is not the capture a
 * fresh one at the smaller budget holds — its reads capture their own at each budget.
 * @param {{structured: true, callSites: Array<object>, seen: number}} capture - The capture, as
 *   {@link runtime_captureFrames} returned it on the structured path.
 * @param {number} budget - The frame budget to read to.
 * @returns {Iterable<{head: string, path: string, line: string, async: boolean, evaluated: boolean, hash: string|null, key: string|null, enter: "leaf"|"call"|null, gap: boolean}> & {structured: true, truncated: boolean, trailingGap: boolean, callSites: Array<object>, seen: number}} The frames, iterable innermost first, at the budget.
 * @internal
 * @example
 * const full = runtime_captureFrames(50);
 * runtime_captureBudget(full, 25); // the first 25 sites, truncated when the stack went past 25
 */
declare function runtime_captureBudget(capture: {
    structured: true;
    callSites: Array<object>;
    seen: number;
}, budget: number): Iterable<{
    head: string;
    path: string;
    line: string;
    async: boolean;
    evaluated: boolean;
    hash: string | null;
    key: string | null;
    enter: "leaf" | "call" | null;
    gap: boolean;
}> & {
    structured: true;
    truncated: boolean;
    trailingGap: boolean;
    callSites: Array<object>;
    seen: number;
};
/**
 * Whether every frame a capture read is a frame of slothlet's own that enters nothing, or of a verified script of
 * Node's own: the reading of such a window decides nothing — nothing of anyone's is in it, and the record's own frame
 * (a frame of the module's file, which passes neither test) is past it — so a reader that would walk the window can
 * read past it instead (#2051). Read over the raw call sites, before any frame is converted: the pass is what makes
 * a deep walk cheap, so it converts nothing. A window that was not read to its budget never passes, so the window's
 * own reading — the verdict its last frames give — is taken as before.
 *
 * The pass keeps the table's key: a script is Node's own by its path and the hash it was loaded as
 * ({@link NODE_SCRIPTS}), never by its path and line — a script compiled under a `node:` name carries that path, and
 * only its hash says it is not Node's.
 * @param {object} capture - A structured capture (see {@link runtime_captureFrames}).
 * @param {number} limit - The budget the capture was read to.
 * @returns {boolean} True when every frame the capture read passes.
 * @private
 */
declare function runtime_windowHoldsOnlyOwn(capture: object, limit: number): boolean;
/**
 * Forget the scripts learned for an instance's own copies of its files, when it shuts down (#597), and remember its
 * CommonJS files as a gone instance's (see {@link RETIRED_COMMONJS}). Called before the instance's scope is released.
 * @param {string} instanceID - The instance.
 * @returns {void}
 * @internal
 * @example
 * forgetInstanceScripts(instanceID);
 */
declare function forgetInstanceScripts(instanceID: string): void;
/**
 * Enter a module call's function: every call a context manager runs under a module's identity goes through here,
 * so the frames of the call's own code end at a frame of this function's (#597). A leaf's own function is entered
 * through {@link slothlet_enterLeaf}, which also lets its script be learned.
 * @param {object} wrapper - The call's wrapper.
 * @param {Function} fn - The function to run.
 * @param {*} thisArg - Its receiver.
 * @param {ArrayLike<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @internal
 */
declare function enterCall(wrapper: object, fn: Function, thisArg: any, args: ArrayLike<any>): any;
/**
 * How a call's wrapper is recognised in a stack frame: its file in comparable form (and its real path
 * when a symlink makes that differ), the locations its module was imported from, its mount and api path,
 * and the names its function goes by. Built once per wrapper and implementation.
 *
 * @param {object} wrapper - A genuine UnifiedWrapper.
 * @returns {{filePath: string|null, comparablePath: string, realComparablePath: string|null, locations: Set<string>|null, moduleID: string|null, apiPath: string, fnName: string, fnNames: string[]}} The description.
 * @internal
 */
declare function describeCall(wrapper: object): {
    filePath: string | null;
    comparablePath: string;
    realComparablePath: string | null;
    locations: Set<string> | null;
    moduleID: string | null;
    apiPath: string;
    fnName: string;
    fnNames: string[];
};
/**
 * Build the frame placer for a set of calls.
 *
 * A frame is placed by its location (never by its function name alone, see {@link parseStackFrame}):
 *
 * - **a call's file** — the file it entered through, or a URL the browser loader imported that file from
 *   (a resolver's `blob:` / `data:` URL need not end in the manifest path);
 * - **instance code** — a frame carrying an instance's import tag, or in one of its CommonJS copies, is that
 *   instance's code, and belongs to the calls of that instance whose leaves import its file (the import
 *   graph the instance's resolve hook records). Instance code that none of the calls imports is an orphan:
 *   some module is running that none of them accounts for;
 * - **a module's folder** — an untagged frame (a browser leaf's own imports carry no tag) in a module's root
 *   folder belongs to that module's calls (#512); the deepest root wins, so a module mounted inside
 *   another's folder owns its files.
 *
 * What the calls alone decide is indexed once per list (see runtime_candidateIndex): a caller placing frames among the
 * same calls again passes the same list, unchanged, and places them by lookups. The `matches` lists placements answer
 * can be shared between placements, so they are only read.
 *
 * @param {Array<{currentWrapper: object, family: string|null, comparablePath: string, realComparablePath: string|null, locations: Set<string>|null, moduleID: string|null}>} candidates - The calls, each with a file.
 * @returns {{place: function(object): ({matches: Array<object>, byFile: boolean, byModule?: boolean}|null), families: Set<string>}}
 *   `place` answers a frame's placement — `{ matches }` (possibly none: an orphan), or null when the frame is
 *   no instance's code and in no module's folder; `byFile` marks a frame in a call's own file, whose
 *   function name may pin one of several. `families` are the instances the calls belong to.
 * @internal
 */
declare function createFramePlacer(candidates: Array<{
    currentWrapper: object;
    family: string | null;
    comparablePath: string;
    realComparablePath: string | null;
    locations: Set<string> | null;
    moduleID: string | null;
}>): {
    place: (arg0: object) => ({
        matches: Array<object>;
        byFile: boolean;
        byModule?: boolean;
    } | null);
    families: Set<string>;
};
/**
 * Whether the current stack holds code of an instance's own (#597): a frame carrying the instance's import tag, in one
 * of its CommonJS files, at a location its loader imported or its import graph names, or under one of its modules'
 * folders or a folder being built for it. A stack with none of these is the host's.
 *
 * Read in full: a stack deeper than the first capture reads is captured again with no frame limit, so only a frame
 * of the instance's own makes it so.
 *
 * @param {Array<{family: string, slothlet: object|null, roots: Array<string>}>} sources - The instances, each with the
 *   absolute folders being built for it.
 * @returns {boolean} True when a frame is code of one of them.
 * @internal
 */
declare function stackHoldsInstanceCode(sources: Array<{
    family: string;
    slothlet: object | null;
    roots: Array<string>;
}>): boolean;
/**
 * Register the test that recognises slothlet's own api values (node proxies, per-reader views), which carry
 * no code of a caller's.
 * @param {function(*): boolean} check - The test.
 * @param {function(*): boolean} [harborsCode] - Whether such a value holds a caller's code all the same.
 * @param {function(*): boolean} [standIn] - Whether a value is a lazy node's stand-in.
 * @returns {void}
 * @internal
 */
declare function setApiValueCheck(check: (arg0: any) => boolean, harborsCode?: (arg0: any) => boolean, standIn?: (arg0: any) => boolean): void;
/**
 * Register how a module call's result is attributed to the module (see {@link attributeResult}).
 * @param {function(object, *, boolean): *} attributor - Takes the call's wrapper, its result, and whether the host made
 *   the call; returns what the caller gets.
 * @returns {void}
 * @internal
 */
declare function setResultAttributor(attributor: (arg0: object, arg1: any, arg2: boolean) => any): void;
/**
 * What a module call's result is handed back as: code the module made — a function, a Proxy, a generator, an object
 * holding code — runs as that module whoever runs it, with no ceiling from them (#597).
 * @param {object} wrapper - The call's wrapper.
 * @param {*} value - What the call returned.
 * @param {boolean} [callerIsHost=false] - Whether the host made the call, so is the one receiving what it returned.
 * @param {object|null} [caller=null] - The wrapper of the module that made the call, when one did.
 * @param {object|null} [receiver=null] - The call whose own code receives the value (see {@link ownReceiver}).
 * @param {WeakSet<object>|null} [held=null] - The code the caller handed the call (see {@link callerHeldCode}): what of
 *   it comes back is the caller's value as it handed it.
 * @returns {*} What the caller gets.
 * @internal
 */
declare function attributeResult(wrapper: object, value: any, callerIsHost?: boolean, caller?: object | null, receiver?: object | null, held?: WeakSet<object> | null): any;
/**
 * Register how a prototype of a module's class handed to the host is recognised (see {@link isHostPrototype}).
 * @param {function(object, *): boolean} check - Takes the call's wrapper and its result; true for such a prototype.
 * @returns {void}
 * @internal
 */
declare function setHostPrototypeCheck(check: (arg0: object, arg1: any) => boolean): void;
/**
 * Register how a stand-in is recognised (see {@link isHandedOut}).
 * @param {function(*): boolean} check - True for a stand-in.
 * @returns {void}
 * @internal
 */
declare function setHandedOutCheck(check: (arg0: any) => boolean): void;
/**
 * Register how the caller's value behind a module's view of it is found (see {@link handedLeafFunctions}).
 * @param {function(*): *} unwrap - The value behind a view, or the value itself.
 * @returns {void}
 * @internal
 */
declare function setInboundOriginal(unwrap: (arg0: any) => any): void;
/**
 * The api nodes whose own leaf functions a call is handed as values (#597): a receiver or an argument that is a leaf
 * function slothlet wraps — imported raw from its file instead of read from `self` — or one held in plain data the
 * call is handed, within the instance's `permissions.search` ({@link searchDepth}, {@link searchProperties}). A leaf
 * function nested deeper than that, or past the property budget, is not found. Each is gated for the caller as
 * though it had called it through `self`.
 *
 * Decided from `typeof`, a registry lookup and property descriptors, so nothing of the caller's runs: a Proxy is not
 * looked into, an accessor is not read, and a function hidden behind either (or bound, so it is another function)
 * is not recognised.
 *
 * @param {*} thisArg - The call's receiver.
 * @param {ArrayLike<*>|null|undefined} args - The call's arguments.
 * @param {object|null} [slothlet=null] - The instance whose modules' copies of its leaf files count as well (see
 *   {@link leafOfCopy}), and whose `permissions.search` bounds the search.
 * @param {Array<object>|null} [unresolved=null] - When given, the functions slothlet cannot name that the call is
 *   handed are pushed here, each with the module that handed it out (#1606): the unread getters of that module
 *   decide what the caller may do with it. Decided by the crossings the call is handed, so nothing of the caller's
 *   runs.
 * @returns {Array<object>|null} The wrappers, or null when there are none.
 * @internal
 */
declare function handedLeafFunctions(thisArg: any, args: ArrayLike<any> | null | undefined, slothlet?: object | null, unresolved?: Array<object> | null): Array<object> | null;
/**
 * The calls that handed code down to a call (#726): its parent when the call was handed anything that can carry code,
 * that call's parent when it was too, and so on up, each with the ceiling it already carried. Another module's code
 * running inside the call may be code those calls handed in, however it got there (bound, behind a getter or a Proxy,
 * nested in data, kept from an earlier call), so it runs under all of them: returning a closure to a module lends that
 * module nothing it can pass on. The one exception is a stand-in slothlet handed to the call's own code and has seen
 * handed nowhere else, run by that code (see {@link outerCallerCeiling}).
 * @param {{parent?: object|null, flagged?: boolean}|null|undefined} record - The call.
 * @returns {object|ReadonlyArray<object>|null} The suppliers as a ceiling, or null when the call was handed no code
 *   by a module.
 * @internal
 * @example
 * combineCeilings(leaf, supplierChainCeiling(record));
 */
declare function supplierChainCeiling(record: {
    parent?: object | null;
    flagged?: boolean;
} | null | undefined): object | ReadonlyArray<object> | null;
/**
 * Who supplied the code that is running inside a call that was handed code (#597).
 *
 * A leaf converting, reading or calling a value its caller handed it runs the caller's code — a `toString`,
 * a getter, a Proxy trap, a callback — and that code is the caller's, not the leaf's. The call record is the
 * leaf's: `{ wrapper, parent, flagged }`, `parent` being the record of the call that made it.
 *
 * The first frame below slothlet's own decides, and it fails closed. The code is the leaf's own only when that
 * frame is placed on the leaf and on no other call of the chain. A frame placed on calls further up names the
 * nearest of them. Anything else — evaluated code (it names whatever source it likes), a frame no call can be
 * placed on, instance code none of them accounts for, or no frame at all — is taken to be the code of the call that made the leaf's.
 * A frame of a helper the leaf shares with another call (one both import) is the exception when it sits below the
 * leaf's own code: the leaf called the helper, so the frame is skipped and the walk goes on to the frames further out,
 * where any frame of another module still names that module. Whatever is
 * named runs with the leaf as its ceiling, so the answer can only narrow what the leaf may do, never widen it.
 *
 * A flagged call with a module above it is resolved as above. Any other call is read for another module's code
 * running inside it when it was entered by code no call accounts for (see runtime_unaccountedInside), or, while the
 * permission system's `provenance` is on, for the code doing the access (see runtime_foreignCodeRunning), so a
 * function a module passed by any route — a callback, a shared object, a global, a built-in it replaced — runs as no
 * module inside a call it was not handed to; otherwise it answers without reading the stack.
 *
 * The ceiling is the leaf the code is running inside. With `permissions.caller.ceiling: "chain"` it is cumulative instead: the
 * leaf, every call between it and the supplier (the supplier's code runs inside each of them), and every ceiling
 * those calls and the supplier's own call already carried, so a nested resolution cannot shed one an earlier
 * resolution imposed.
 *
 * @param {{wrapper: object, parent: object|null, flagged: boolean, ceiling?: object|null, unaccountedCaller?: boolean}|null|undefined} record - The running call.
 * @param {Iterable<object>|null} [capture=null] - A capture of the stack taken at this same point, inside slothlet's own
 *   code, by a caller that read it already: read first instead of a capture of its own (see
 *   runtime_foreignCodeRunning).
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|{unaccounted: true}|null} The supplier's wrapper and
 *   the ceiling it runs under when it is a call above the leaf, `{unaccounted: true}` for code no call accounts for,
 *   otherwise null (the leaf's own code is running).
 * @internal
 */
declare function resolveSupplier(record: {
    wrapper: object;
    parent: object | null;
    flagged: boolean;
    ceiling?: object | null;
    unaccountedCaller?: boolean;
} | null | undefined, capture?: Iterable<object> | null): {
    wrapper: object;
    ceiling: object | ReadonlyArray<object>;
} | {
    unaccounted: true;
} | null;
/**
 * Record which package created an instance (#714): the package of the innermost code on the stack that is neither
 * slothlet's nor Node's, read when `slothlet()` is called. A host installed as a package (rummage, under
 * `node_modules/@cldmv/rummage`) is loaded before slothlet, so slothlet's loader records no importer for its files; its
 * own files are the host's, and run inside a module's call as that call, as the host's files anywhere else do. Code
 * compiled under some location (`eval`, `vm`) names no package.
 * @param {object} slothlet - The new instance.
 * @returns {void}
 * @internal
 * @example
 * recordInstanceOwner(instance);
 */
declare function recordInstanceOwner(slothlet: object): void;
/**
 * Whether a file belongs to the package that created an instance (see {@link recordInstanceOwner}): its own nearest
 * package root is that package's, so a package installed inside the owner's folder is not the owner's.
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, in comparable form.
 * @returns {boolean} True when it does.
 * @internal
 * @example
 * isInstanceOwnerFile(instance, "/app/node_modules/host/lib/context.mjs"); // true when host created the instance
 */
declare function isInstanceOwnerFile(slothlet: object, path: string): boolean;
/**
 * Fix the registry of {@link VITE_HOST_REGISTRY} on a global object (#714): take over what registrations already
 * pushed onto a plain array there, and put in its place, unchangeable, an array with a frozen `registered(key, hash)`
 * reader. A registry another copy of slothlet already fixed is used as it is.
 * @param {object} target - The global object.
 * @returns {{registered: (key: string, hash: string) => boolean}|null} The registry, or null when the one in place
 *   offers no reader.
 * @internal
 * @example
 * installViteHostRegistry(globalThis).registered(frame.key, frame.hash);
 */
declare function installViteHostRegistry(target: object): {
    registered: (key: string, hash: string) => boolean;
} | null;
/**
 * Fix the registry of {@link VITE_LOADED_REGISTRY} on a global object (#714): read what records were already pushed
 * onto a plain array there, and put in its place, unchangeable, a frozen object whose `push` reads each record as it
 * comes and whose `importersOf(path)` gives the ids of the modules recorded as loading a file, or null when no record
 * of it was made. A registry another copy of slothlet already fixed is used as it is.
 * @param {object} target - The global object.
 * @returns {{importersOf: (path: string) => Array<string>|null}|null} The registry, or null when the one in place
 *   offers no reader.
 * @internal
 * @example
 * installViteLoadedRegistry(globalThis).importersOf("/app/exts/x/extension.mjs"); // [] when only the host loaded it
 */
declare function installViteLoadedRegistry(target: object): {
    importersOf: (path: string) => Array<string> | null;
} | null;
/**
 * Register how the node at an api path is found: the file's module node of a lazy tree, built with no file of its own,
 * is looked up by its path (#726).
 * @param {function(object, string): (object|null)} resolver - Takes an instance and an api path; returns its node's
 *   wrapper, or null.
 * @returns {void}
 * @internal
 */
declare function setModuleNodeResolver(resolver: (arg0: object, arg1: string) => (object | null)): void;
/**
 * What a file's top level runs as (#726): made when slothlet loads the file, and read whenever something the file
 * started while it loaded (a timer, a listener, a queue, an async resource) runs later. The identity is the file's
 * module, the node code outside every export of the file runs as, found when it is asked for: the node does not exist
 * yet while the file loads, and a reload or a removal changes it afterwards. While it cannot be found (the file is
 * still loading, its node is gone, its instance has shut down) there is no identity, and the code is refused as code
 * no one accounts for.
 * @param {object} slothlet - The instance loading the file.
 * @param {string} filePath - The file.
 * @param {string|null|undefined} moduleID - The mount the file is loaded for.
 * @returns {{slothlet: object, filePath: string, moduleID: string|null, instanceID: function(): (string|null), wrapper: function(): (object|null), record: function(): (object|null)}} The load.
 * @internal
 * @example
 * const loading = createModuleLoad(slothlet, "/app/api/sync.mjs", null);
 * loading.wrapper(); // null while the file loads, then the node at `sync`
 */
declare function createModuleLoad(slothlet: object, filePath: string, moduleID: string | null | undefined, reload?: null): {
    slothlet: object;
    filePath: string;
    moduleID: string | null;
    instanceID: () => (string | null);
    wrapper: () => (object | null);
    record: () => (object | null);
};
/**
 * The load a stack's innermost code belongs to, among files being loaded (#726): the code registering something
 * while its file loads, for a runtime with no async store to carry the load (the live runtime). The innermost frame
 * that is neither slothlet's nor Node's decides: a frame in a loading file is that load's; a frame of another file of
 * a loading instance (a helper the file imports, evaluated as part of the load) is pinned by a ladder (#1175) —
 * every pending candidate a load of the one file (the same module either way) is that file's load; else the load
 * whose file's import reached the helper first, the first importer the graph recorded, is the load that evaluated it;
 * else one pending load alone reaches it through other files, and is it. `false` when nothing could be told — the
 * registration is refused, never guessed (#1175); null when it is not a loading file's code.
 * @param {Iterable<{slothlet: object, filePath: string, moduleID: string|null}>} loads - The loads pending.
 * @returns {object|false|null} The load, false, or null.
 * @internal
 * @example
 * const loading = loadOnStack(pending); // the load whose file's top level is registering a timer
 */
declare function loadOnStack(loads: Iterable<{
    slothlet: object;
    filePath: string;
    moduleID: string | null;
}>): object | false | null;
/**
 * The ceiling code entered on its definer's behalf (a handed-out function, an instance method) runs under (#726): the
 * caller running it, read now — its executing module and that module's own ceiling — or none for the host. Entering
 * code as its definer never grants the definer's rights to whoever runs it: both have to allow every access.
 * @param {object} contextManager - The instance's context manager.
 * @param {string} instanceID - The instance.
 * @param {object|null} [slothlet=null] - The instance, to read the callers from the stack when no call names one.
 * @param {object|null} [origin=null] - For a stand-in, the call it was handed to alone, when slothlet has seen it handed
 *   nowhere else (see {@link ownReceiver}): run by that call's own code, it is code the call obtained itself, not code a
 *   call above handed in, so the calls that handed code down are not its ceiling.
 * @returns {object|ReadonlyArray<object>|null} The ceiling.
 * @throws {SlothletError} PERMISSION_DENIED when who is running the code cannot be told while the permission system is on.
 * @internal
 */
declare function outerCallerCeiling(contextManager: object, instanceID: string, slothlet?: object | null, origin?: object | null): object | ReadonlyArray<object> | null;
/**
 * The call whose own code receives what a call returns, when that call was handed code (see
 * {@link supplierChainCeiling}): the parent call, when the code that made the call is the parent leaf's own (its
 * identity, as resolved for the call, is the parent's wrapper under the parent's own ceiling). Null when the parent was
 * handed no code, when code the parent was handed made the call, when that cannot be told (`provenance` off, an
 * identity left unresolved), or when the parent is not known. A stand-in made for what such a call returns is recorded
 * as handed to that call alone, until slothlet sees it handed anywhere else (see `runtime_originOf`).
 * @param {{wrapper?: object, flagged?: boolean, ceiling?: object|null}|null|undefined} parent - The call that made the
 *   call.
 * @param {{currentWrapper?: object|null, ceiling?: object|ReadonlyArray<object>|null, unresolved?: boolean}|null|undefined} identity -
 *   The identity the call was made with.
 * @returns {object|null} The parent's record, or null.
 * @internal
 */
declare function ownReceiver(parent: {
    wrapper?: object;
    flagged?: boolean;
    ceiling?: object | null;
} | null | undefined, identity: {
    currentWrapper?: object | null;
    ceiling?: object | ReadonlyArray<object> | null;
    unresolved?: boolean;
} | null | undefined): object | null;
/**
 * The definer of the code doing an access while no call runs (the host running code a module handed out, #726): the
 * innermost frame below slothlet's own, placed on the leaf whose source range holds it, or on the file's module for
 * code outside every leaf's range. `null` when that frame is the host's (no running instance's file holds it);
 * `{ unplaced }` when it is code whose definer the frames cannot tell — evaluated or foreign-script code, or a file of
 * more than one instance — and `{ leaves }` when several leaves stand for it and none is the file's module (code
 * outside every export, in a tree where no node was built for the file itself).
 * With a definer come its `callers`: the leaves whose code is further out on the synchronous stack (see
 * runtime_outerCallers), which have to be allowed as well.
 * @param {string|null} [running=null] - The instance whose flow is running, when something names one (see the
 *   context managers' `runningInstanceID`): a file several running instances load untold apart is then that one's.
 * @param {Iterable<object>|null} [stack=null] - The stack, when already read (see {@link readNearStack}).
 * @returns {{wrapper: object, callers: Array<object>}|{leaves: Array<object>, callers: Array<object>}|{unplaced: true, shared?: true, foreign?: true}|null} The
 *   definer. `shared` marks code of a file more than one running instance holds, with nothing naming which; `foreign`
 *   code at an instance's file running in a script that is not the file's (see {@link isForeignScript}).
 * @internal
 */
declare function frameDefiner(running?: string | null, stack?: Iterable<object> | null): {
    wrapper: object;
    callers: Array<object>;
} | {
    leaves: Array<object>;
    callers: Array<object>;
} | {
    unplaced: true;
    shared?: true;
    foreign?: true;
} | null;
/**
 * The waiting call of a tie that the frames place (#1639): among the tie's waiting calls, the one whose leaf a frame
 * of the resumed code's own file narrows to — the resumed job's own leaf frame, the call that picked up again and
 * runs the code that opens the scope. Read only for a scope the runtime holds the opening code to a tie over (#756),
 * to seed the scope with that call's identity rather than with the tie's first candidate, or with the code's definer,
 * which the frames place on the innermost frame of the code's file — a plain same-file call the resumed job makes can
 * be another export's, and the run would answer as that export instead of as the call that resumed (#1639). The walk
 * reads the job's synchronous part, outward from the access: every frame of the code's file that narrows to one leaf
 * of the instance's places the waiting call that leaf belongs to, if it is one of them. A helper file of the instance
 * (a file no leaf is built from, one a leaf's file imports) is walked past outward, to the first frame of a leaf's
 * file: its code runs for the leaf whose code called it, as in the definer walk. When no such frame is found, the api
 * files importing the helper stand for the code. Frames past the job's synchronous part — the `at async` frames of
 * the flows awaiting it — place nothing: they are not the code that resumed.
 *
 * Several of the tie's waiting calls can answer as the placed leaf (a leaf's code handed to another call runs as the
 * leaf inside it, beside the leaf's own waiting call): the seed is then held to every one of them, their ceilings and
 * the calls that handed code down to them combined, under a plain record of the combined ceiling — no one call's own
 * record, so it names no supplier of its own, while the code running inside the scope is still told apart by its
 * definer (#1639). Where exactly one answers, the seed is that call's, its record included.
 *
 * @param {ReadonlyArray<{wrapper: object, ceiling?: object|null, record?: object}>|null} calls - The tie's waiting
 *   calls, each as the identity it answers as: the leaf the call answers as, the ceiling it is held to, and the call
 *   record it runs under when it has one.
 * @param {string|null} [running=null] - The instance whose flow is running, when something names one (see the context
 *   managers' `runningInstanceID`).
 * @returns {{wrapper: object, ceiling: object|null, record: object|null, callers: Array<object>}|null} The waiting
 *   call the frames place — the resumed job's own — with the callers the frames place further out, at the frame that
 *   placed it (see runtime_outerCallers), which have to be allowed as well. Null when zero or several of the waiting
 *   calls are placed, or the frames tell nothing of the running instance's: the tie answers as it did.
 * @internal
 */
declare function runtime_resumedCall(calls: ReadonlyArray<{
    wrapper: object;
    ceiling?: object | null;
    record?: object;
}> | null, running?: string | null): {
    wrapper: object;
    ceiling: object | null;
    record: object | null;
    callers: Array<object>;
} | null;
/**
 * Whether a function a leaf hands out is written in a leaf's own file and in no helper file of its instance (#726), as
 * far as the sources the loader recorded say. Such a function is told by its frames when it runs, so one stand-in of it
 * serves every leaf of its module; any other (a helper file's own function, a bound or native function, one whose
 * source cannot be found) is handed out per leaf, each stand-in recording the leaf that handed it out. A class is one
 * value whoever hands it out. Decided from the function's text and the recorded sources alone: nothing of the function
 * runs.
 * @param {Function} fn - The function.
 * @param {Array<object>} leaves - The wrappers of the leaves that handed it out.
 * @returns {boolean} True when one stand-in serves every leaf.
 * @internal
 * @example
 * isLeafFileFunction(fn, [first, owner]); // false for a function written in a helper file
 */
declare function isLeafFileFunction(fn: Function, leaves: Array<object>): boolean;
/**
 * Index a wrapper by the file it was built from (see {@link LEAF_FILES}).
 * @param {object} wrapper - A genuine wrapper.
 * @param {string} [at] - The file to index it at, when it is not the wrapper's own `filePath`: a lazy folder whose only
 *   file is its function is built with the folder as its path, while the function's code runs from the file.
 * @returns {void}
 * @internal
 */
declare function registerLeafFile(wrapper: object, at?: string): void;
/**
 * Take a wrapper's references out of the {@link LEAF_FILES} index, wherever they were indexed (see
 * {@link LEAF_FILE_REFERENCES}). The module buckets go with them (see {@link dropDeadLeafRef}, which a live
 * reference leaves the same way a dead one goes), and a file entry left holding nothing goes with its last one.
 * @param {object} wrapper - The wrapper released.
 * @returns {void}
 * @internal
 *
 * @example
 * dropLeafFileReferences(replacedWrapper);
 */
declare function dropLeafFileReferences(wrapper: object): void;
/**
 * Let go of a released wrapper's index references (see {@link dropLeafFileReferences}) while the permission system
 * is on. With it off, a removed node keeps answering as plain JavaScript does — `self` included — so its references
 * stay indexed by design (the keep-gone rule of {@link runtime_leavesAtFile}, #726); dropping them would take the
 * node's code out of where its frames are placed.
 * @param {object} wrapper - The wrapper released (a removed or replaced node).
 * @returns {void}
 * @internal
 *
 * @example
 * releaseLeafFileRefs(removedWrapper);
 */
declare function releaseLeafFileRefs(wrapper: object): void;
/**
 * The comparable path a registry's `file` names, when it is a file frames may be read as built-in frames from: this
 * copy's own registry file, or another copy's, inside a package whose `package.json` names `@cldmv/slothlet` (#981,
 * SF-7). A registry found on the global is trusted for its answers (R8), but never to make an arbitrary file's frames
 * invisible: any other `file` gives null, and that copy's wrapper frames then read as the file they are in.
 * @param {*} file - The registry's `file` (a URL or path).
 * @returns {string|null} Its comparable path, or null.
 * @private
 */
declare function runtime_acceptedRegistryPath(file: any): string | null;
/**
 * Whose code is running while no call of an instance's is (#597): the code nearest the stack's top that is not
 * slothlet's own or Node's decides. Code written in a file a module's leaves were built from is those leaves'; code of
 * the instance no leaf accounts for (a helper file of a module's, code compiled by someone) is no one's, and is refused
 * as such; anything else (the host's own code, a package's) is the host's. Read from the stack, so a function a module
 * left on an object of the host's, or on `globalThis`, is that module's whoever calls it later.
 * @param {object} slothlet - The instance.
 * @returns {Array<object>|null} The leaves whose code it is, empty for the host's, or null for code no one accounts for.
 * @internal
 */
declare function runtime_codeWritersOnStack(slothlet: object): Array<object> | null;
/**
 * The load of an instance's file whose own code is running now, before any node stands for it: the file of the nearest
 * frame that is not slothlet's own or Node's, or the file an import is being resolved for, among the files the
 * instance's loader is loading (see `Loader#loadingFile`). Its top-level code runs as its module path (S4).
 * @param {object} slothlet - The instance.
 * @param {string|null} [importer=null] - The importing file's URL, for an import being resolved as the file links.
 * @param {boolean} [evaluatingHelpers=false] - Count a helper file's frame only while the copy of the helper it runs in
 *   may still be evaluating: once an api file that imported that very copy has been built, the copy has evaluated, and
 *   its code runs for whoever called it, so the walk goes on to the code further out. A copy loaded for one api file
 *   (`helpers: "module"`) is that file's alone, and a full reload loads every helper again under the instance's new ID:
 *   a file built from another copy, or before the reload, says nothing of this one.
 * @param {object|null} [loader=null] - The loader to ask; null for the one the running code reads through the instance.
 * @returns {{path: string, moduleID: string|null, paths: ReadonlyArray<string>|null}|null} The load, or null.
 * @internal
 */
declare function runtime_loadingFileRunning(slothlet: object, importer?: string | null, evaluatingHelpers?: boolean, loader?: object | null): {
    path: string;
    moduleID: string | null;
    paths: ReadonlyArray<string> | null;
} | null;
/**
 * The load whose file's top level is running now (#1716): the innermost code that is not slothlet's or Node's is that
 * top level, or functions of the file it is in the middle of calling. Everything else has none: a call slothlet entered,
 * code of any other file between, and code resumed or started later, which the top level is not running. Neither has a
 * function that can be a leaf's own: any while leaves of the file stand (a reload), and any of a CommonJS file, whose
 * copies share one location.
 * @param {object} slothlet - The instance.
 * @param {boolean} [any=false] - Count such a function as the top level's too.
 * @returns {{path: string, moduleID: string|null, paths: ReadonlyArray<string>|null}|null} The load, or null.
 * @internal
 */
declare function runtime_loadingTopLevel(slothlet: object, any?: boolean): {
    path: string;
    moduleID: string | null;
    paths: ReadonlyArray<string> | null;
} | null;
export { guarded_runtime_importedLocations as runtime_importedLocations, guarded_runtime_realComparablePath as runtime_realComparablePath, guarded_runtime_entryNames as runtime_entryNames, guarded_runtime_captureFrames as runtime_captureFrames, guarded_runtime_captureBudget as runtime_captureBudget, guarded_runtime_windowHoldsOnlyOwn as runtime_windowHoldsOnlyOwn, guarded_forgetInstanceScripts as forgetInstanceScripts, guarded_enterCall as enterCall, guarded_describeCall as describeCall, guarded_createFramePlacer as createFramePlacer, guarded_stackHoldsInstanceCode as stackHoldsInstanceCode, guarded_setApiValueCheck as setApiValueCheck, guarded_setResultAttributor as setResultAttributor, guarded_attributeResult as attributeResult, guarded_setHostPrototypeCheck as setHostPrototypeCheck, guarded_setHandedOutCheck as setHandedOutCheck, guarded_setInboundOriginal as setInboundOriginal, guarded_handedLeafFunctions as handedLeafFunctions, guarded_supplierChainCeiling as supplierChainCeiling, guarded_resolveSupplier as resolveSupplier, guarded_recordInstanceOwner as recordInstanceOwner, guarded_isInstanceOwnerFile as isInstanceOwnerFile, guarded_installViteHostRegistry as installViteHostRegistry, guarded_installViteLoadedRegistry as installViteLoadedRegistry, guarded_setModuleNodeResolver as setModuleNodeResolver, guarded_createModuleLoad as createModuleLoad, guarded_loadOnStack as loadOnStack, guarded_outerCallerCeiling as outerCallerCeiling, guarded_ownReceiver as ownReceiver, guarded_frameDefiner as frameDefiner, guarded_runtime_resumedCall as runtime_resumedCall, guarded_isLeafFileFunction as isLeafFileFunction, guarded_registerLeafFile as registerLeafFile, guarded_dropLeafFileReferences as dropLeafFileReferences, guarded_releaseLeafFileRefs as releaseLeafFileRefs, guarded_runtime_acceptedRegistryPath as runtime_acceptedRegistryPath, guarded_runtime_codeWritersOnStack as runtime_codeWritersOnStack, guarded_runtime_loadingFileRunning as runtime_loadingFileRunning, guarded_runtime_loadingTopLevel as runtime_loadingTopLevel };
//# sourceMappingURL=frame-placement.d.mts.map