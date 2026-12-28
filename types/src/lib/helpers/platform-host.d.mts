/**
 * Whether the host is Node.js: set once, by whichever of `platform.mjs` / `platform.browser.mjs` loaded, before any
 * other file of slothlet's reads it. In a browser/worker `process` is absent and it is false; the vitest browser run
 * exercises that arm (the node run cannot — `process` is always present there).
 * @type {boolean}
 * @private
 */
export let isNode: boolean;
/**
 * Resolved Node.js builtins (Node host) or browser shims / `null` (browser host).
 *
 * Each is initialized to `null` and set to the real builtin by {@link useNodeBuiltins}; in a
 * browser the Node-only ones stay `null` (every call site is `isNode`-guarded) and `util`
 * becomes a minimal shim ({@link useBrowserStandIns}). Annotated `any` (not bare `null`,
 * which would make a TS consumer treat them as non-callable, nor the precise
 * `typeof import("node:*")` shape, which would force `@types/node` onto every consumer —
 * including browser ones — and break the no-extra-types export contract). `any` keeps them
 * usable from TS while the polymorphic real-module / shim / `null` behavior is documented here.
 * @private
 */
/** @type {any} */
export let fs: any;
/** @type {any} */
export let fsp: any;
/** @type {any} */
export let path: any;
/** @type {any} */
export let url: any;
/** @type {any} */
export let util: any;
/** @type {any} */
export let EventEmitter: any;
/** @type {any} */
export let AsyncLocalStorage: any;
/** @type {any} */
export let AsyncResource: any;
/** @type {any} */
export let executionAsyncResource: any;
/** @type {any} */
export let executionAsyncId: any;
/** @type {any} */
export let createHook: any;
/** @type {any} */
export let createRequire: any;
/** @type {any} */
export let registerHooks: any;
/** @type {any} */
export let vm: any;
/** @type {any} */
export let childProcess: any;
/**
 * Load and parse JSON, branching on host — this is the single place that knows how each
 * environment reads JSON.
 *
 * @description
 * - **Node**: synchronous `fs.readFileSync` + parse. Returns the parsed object directly (or
 *   `null` on a read/parse failure). `ref` is a filesystem path or `file:` URL.
 * - **Browser**: asynchronous dynamic `import(ref, { with: { type: "json" } })`. Returns a
 *   `Promise<object|null>` — a miss resolves to `null` (callers keep their bundled default;
 *   a failed import also surfaces a console error, which is harmless). `ref` is a module
 *   specifier resolvable via the page's importmap (e.g. `@cldmv/slothlet/i18n/language/es-mx.json`).
 *
 * The return type is therefore polymorphic by host: `object|null` in Node, `Promise<object|null>`
 * in a browser. Callers that already branch on `isNode` consume the matching form directly;
 * `await loadJson(...)` is safe in both (awaiting a non-promise is a no-op).
 *
 * @param {string} ref - Filesystem path / `file:` URL (Node) or importmap specifier (browser).
 * @returns {object|null|Promise<object|null>} Parsed JSON (Node, sync) or a promise of it (browser).
 * @internal
 *
 * @example
 * // Node (sync):
 * const pkg = loadJson(new URL("../../package.json", import.meta.url));
 * // Browser (async):
 * const es = await loadJson("@cldmv/slothlet/i18n/language/es-mx.json");
 */
export function loadJson(ref: string): object | null | Promise<object | null>;
/**
 * The folder, name and extension of a file's path, in any host.
 *
 * @description
 * Node answers with `node:path` (`dirname`, `basename`, `extname`), so a Windows path splits on either separator. A
 * browser has no `node:path`; there a file is named by a URL or a `/`-separated path, so the parts come from the
 * string: the folder is everything before the last `/` (`.` for a bare name and `/` for a name right after a leading
 * `/`, as `path.dirname` answers), the name everything after it, and the extension the name's last `.` onward. A
 * name whose only dot is its first character has no extension, as `path.extname(".mjs")` answers.
 *
 * @param {string} filePath - A filesystem path (Node), or a URL or `/`-separated path (browser).
 * @returns {{dir: string, name: string, ext: string}} The folder, the file's name with its extension, and the extension.
 * @internal
 *
 * @example
 * fileParts("https://example.com/api/calc.mjs"); // { dir: "https://example.com/api", name: "calc.mjs", ext: ".mjs" }
 */
export function fileParts(filePath: string): {
    dir: string;
    name: string;
    ext: string;
};
/**
 * Run `fn` on a later macrotask, in any host.
 *
 * @description
 * `setImmediate` is Node-only: a browser has none, and neither does an Electron context-isolated
 * renderer, so calling it directly from browser-reachable code throws (#578). This picks the best
 * macrotask primitive the host offers, in order:
 * - `setImmediate` (Node);
 * - a `MessageChannel` post (browsers, workers), which runs ahead of clamped timers;
 * - `setTimeout(fn, 0)` as the last resort.
 *
 * The schedulers are the host's as they were when slothlet loaded, and `fn` is pinned to its caller as the
 * context-carrying versions installed by `helpers/scheduler-context` pin a callback. All three run `fn` only after the
 * current call stack and every queued microtask have drained, which is the guarantee callers rely on.
 *
 * An instance whose host gave it a `setTimeout` in the `clock` option (see `helpers/clock`) runs its deferred work on
 * that timer instead, so a host faking timers drives it with its own clock.
 *
 * @param {Function} fn - Callback to run.
 * @param {{setImmediate: Function|undefined, MessageChannel: Function|undefined, setTimeout: Function}} [hosts] - The
 *   schedulers to pick from: the host's own unless a test hands in others.
 * @param {import("#helpers/clock").Clock} [clock] - The instance's clock.
 * @returns {void}
 * @internal
 *
 * @example
 * scheduleMacrotask(() => patchAfterAssignment(), undefined, this.clock);
 */
export function scheduleMacrotask(fn: Function, hosts?: {
    setImmediate: Function | undefined;
    MessageChannel: Function | undefined;
    setTimeout: Function;
}, clock?: import("#helpers/clock").Clock): void;
/**
 * `value instanceof ctor` as the language answers it, without any `Symbol.hasInstance` a module gave the class: a
 * module can give a global class (`Promise`, `Error`) one of its own, which an `instanceof` in slothlet's code would run
 * with the value slothlet is checking.
 * @param {*} value - The value.
 * @param {Function|null|undefined} ctor - The class; anything not a function answers false.
 * @returns {boolean} Whether `ctor.prototype` is on the value's prototype chain.
 * @public
 * @example
 * inheritsFrom(Promise.resolve(), Promise); // true
 */
export function inheritsFrom(value: any, ctor: Function | null | undefined): boolean;
/**
 * Whether the current host has Node's `process`: the same test as before the split, read once by each platform file.
 * @returns {boolean} True when it does.
 * @internal
 */
export function hostHasNodeProcess(): boolean;
/**
 * Fill in the platform values from Node's builtin modules, once, as the platform file loads (#1034): `platform.mjs`
 * hands over its static imports, so a host's loader hooks and a test's module mocks apply as they do to any import.
 * @param {{fs: object, fsp: object, path: object, url: object, util: object, events: object, asyncHooks: object,
 *   module: object, vm: object, childProcess: object}} modules - The modules.
 * @returns {void}
 * @internal
 */
export function useNodeBuiltins(modules: {
    fs: object;
    fsp: object;
    path: object;
    url: object;
    util: object;
    events: object;
    asyncHooks: object;
    module: object;
    vm: object;
    childProcess: object;
}): void;
/**
 * Fill in the platform values with the browser stand-ins, once, as the platform file loads: the Node-only values stay
 * `null` and `util` is the minimal shim. The browser host's arm, exercised by the vitest browser run.
 * @returns {void}
 * @internal
 */
export function useBrowserStandIns(): void;
/**
 * Whether a value is a generator object, judged by its prototypes alone (the browser has no brand check of one). The check
 * is prototype-based, so it cannot tell a real generator from an object that only inherits a generator prototype: an
 * `Object.create(generatorFunction.prototype)`, an `Object.create(asyncGeneratorFunction.prototype)` and a Proxy of a
 * generator all read as generators, and a real generator given its own `next`, `return` or `throw` reads as not one. Steps
 * of a generator are the engine's own, found on the intrinsic generator prototype: a value that inherits that prototype but
 * answers `next`, `return` or `throw` from anywhere else is not taken for a generator. Reading goes by descriptors, so no
 * getter of the value runs. A stand-in made for a value this takes wrongly steps as the raw value would (see the membrane's
 * generator stand-in).
 * @param {*} value - The value.
 * @param {object[]} prototypes - The intrinsic generator and async generator prototypes.
 * @returns {boolean} True for a value that inherits one of them and uses its steps.
 * @internal
 */
export function isGeneratorLike(value: any, prototypes: object[]): boolean;
//# sourceMappingURL=platform-host.d.mts.map