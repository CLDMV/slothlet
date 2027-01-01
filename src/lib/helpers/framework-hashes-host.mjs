/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/framework-hashes-host.mjs
 *	@Date: 2026-12-21T12:04:13-08:00 (1797883453)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:28-08:00 (1798825348)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The one export point of `#helpers/framework-hashes` (#2020): the list of hashes of the files of
 * slothlet's own, by path, that frame placement compares a frame's script with (#1756), and the load-time check every
 * file of slothlet's own runs when it loads, which stands the comparison down when a loader transformed the source of
 * slothlet's own (#1756). The file the condition resolves supplies the list and holds nothing else: the `node` file
 * reads it from `src/` in development, the build writes it into the built copy's as data from the bytes Node loads,
 * and the `browser` file supplies an empty list, as a page has no script hashes to compare with. The language's
 * functions and members here are copies this file takes at its own load (see {@link frameworkHashCopies}): the file
 * loads ahead of every other file of slothlet's, ahead of the builtins registry's wrappers and of any module's code,
 * so they are what the process started with. It imports nothing of slothlet's — `helpers/intrinsics` runs this file's
 * check at its own load, so an import of it here would be a cycle — and exports the copies the `node` arm reads `src/`
 * with, so no file of the split imports the intrinsics either. The hardened reader of stack frames
 * (`lib/helpers/stack-read`) registers itself here as it loads, and the check reads the frame it judges through it
 * from then on; the registration runs no import of slothlet's from this file.
 * @module @cldmv/slothlet/helpers/framework-hashes-host
 * @internal
 */

/**
 * The language's functions and members the check and the `src/` reading use, as they were when this file loaded. A
 * module can replace any of them once slothlet has loaded, and the check judges exactly that, so it reads nothing of
 * the process's current state: these are the copies, taken where this file's own code runs, ahead of everything.
 * @returns {object} The copies.
 * @private
 */
function takeCopies() {
	const globals = globalThis;
	const call = globals.Function.prototype.call;
	// `Function.prototype.call` bound to the member: called with the receiver first, then the arguments, it runs the
	// member as the language's own `call` would, with no member read when it is called (the intrinsics' uncurryThis).
	const receiverFirst = (member) => call.bind(member);
	return {
		__proto__: null,
		Map: globals.Map,
		String: globals.String,
		Error: globals.Error,
		URL: globals.URL,
		TextDecoder: globals.TextDecoder,
		decodeURIComponent: globals.decodeURIComponent,
		processes: globals.process,
		// A static of the Error constructor: the object it captures on is its first argument, not a receiver, so it is
		// taken as it is and called with the object, the way the intrinsics' `Errors.captureStackTrace` is called.
		captureStackTrace: globals.Error.captureStackTrace,
		stringReplace: receiverFirst(globals.String.prototype.replace),
		stringSlice: receiverFirst(globals.String.prototype.slice),
		stringStartsWith: receiverFirst(globals.String.prototype.startsWith),
		stringEndsWith: receiverFirst(globals.String.prototype.endsWith),
		regExpExec: receiverFirst(globals.RegExp.prototype.exec),
		mapGet: receiverFirst(globals.Map.prototype.get),
		mapSet: receiverFirst(globals.Map.prototype.set),
		arrayIncludes: receiverFirst(globals.Array.prototype.includes),
		// A member called with a receiver of the caller's choosing: `functionCall(member, receiver, ...arguments)`.
		functionCall: receiverFirst(call),
		stringSplit: receiverFirst(globals.String.prototype.split),
		textDecoderDecode: receiverFirst(globals.TextDecoder.prototype.decode),
		// The worker object vitest's runner puts on the global before it imports the files it runs, as it was when
		// the copies were taken: the check reads it to stand down for the runner's own compiles (#714).
		vitestWorker: globals.__vitest_worker__
	};
}

// The state is hoisted (`var`), and the copies are taken on first use: the intrinsics runs this file's check at its
// own load, and the intrinsics imports this file — so the check can run while this file's body has not run yet, and
// reads nothing unset. At that point the list is not supplied and nothing is decided; the copies it would take are
// the process's own all the same, no module's code having run.
var copies = null;
var list = null;
var sourceTransformed = false;
var sourceDecided = false;

/** Whether a file of the split has supplied the list: the first supply stands (see {@link useFrameworkHashes}). */
let suppliedSoFar = false;

/** The reader of the list on disk the `node` arm of the split registered (see {@link useFrameworkHashDiskReader}). */
let diskReader = null;

/** The maker of the framework's own errors `lib/errors` registered (see {@link useFrameworkHashErrorMaker}). */
let errorMaker = null;

/**
 * The hardened reader of stack frames `lib/helpers/stack-read` registered (see {@link useFrameworkStackReader}):
 * the check reads the frame it judges through it from then on.
 * @type {Function|null}
 */
let stackReader = null;

/** The copies (see {@link takeCopies}), taken on first use. */
const copiesOf = () => (copies ??= takeCopies());

/**
 * The copies the `node` arm reads `src/` with (see `frameworkHashesFromSrc` there) and the `browser` arm makes its
 * empty list with: one read, of what this file took at its load.
 * @returns {object} The copies.
 * @internal
 *
 * @example
 * const { map } = frameworkHashCopies();
 */
export function frameworkHashCopies() {
	return copiesOf();
}

/**
 * The file the condition resolves supplies the list it holds (#2020). The first supply stands: the instance build's
 * component walk imports every file under `lib/helpers/` directly by its path — the `browser` file of this split among
 * them, under Node too — and the empty list its top level would supply must not stand the one the condition's file
 * supplied down (#1756). Once one file of the split has supplied, a later one supplies nothing.
 * @param {Map<string, Array<string>>} suppliedList - The list, by path from the folder holding `lib/`, with `/`.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkHashes(new Map());
 */
export function useFrameworkHashes(suppliedList) {
	if (suppliedSoFar) return;
	suppliedSoFar = true;
	list = suppliedList;
}

/**
 * Register the read of the list on disk, which the `node` arm of the split makes: the check of a file of slothlet's
 * own that first loads after the decision was sealed and misses the list the process loaded reads the list on disk
 * once, on that mismatching late load and never on a call path, and a build swapped in under the running process
 * holds the file's hash — the feature the file carries refuses with `SLOTHLET_UPGRADED_ON_DISK` until the process
 * restarts (#1756, #2111). In development the list is the tree itself, so the read is the walk again; in the built
 * copy it is this split's list file, read as it is on the disk now.
 * @param {function(string): Array<string>|null} reader - The read, from a path relative to the folder holding `lib/`
 *   to the hashes the list on disk holds for it, or null when it holds nothing for the path or cannot be read.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkHashDiskReader((path) => diskList.get(path));
 */
export function useFrameworkHashDiskReader(reader) {
	diskReader = reader;
}

/**
 * Register the maker of the framework's own errors, which `lib/errors` makes as it loads: the check throws the
 * upgrade refusal through it, so the error carries the code's translated message like every error of the
 * framework's own. This file imports nothing of slothlet's (see {@link frameworkHashCopies}), so the maker comes
 * here instead of the error class.
 * @param {function(string): Error} maker - The maker, from the feature the refusal names to the error to throw.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkHashErrorMaker((feature) => new SlothletError("SLOTHLET_UPGRADED_ON_DISK", { feature }));
 */
export function useFrameworkHashErrorMaker(maker) {
	errorMaker = maker;
}

/**
 * Register the hardened reader of stack frames, which `lib/helpers/stack-read` is as it loads: the check reads the
 * frame it judges through it from then on, so code that replaced `Error.prepareStackTrace` or
 * `Error.captureStackTrace` after that file loaded changes nothing the check reads — the reader holds the frame
 * budget and the formatter on a `vm` realm of slothlet's own, which no module's code is handed. Until it registered
 * — the earliest files of the split, which load before any module's code can run — the check reads the frame
 * directly, through the copies this file took at its load.
 * @param {function(function(Error, Array<object>): unknown, object): {value: unknown}|null} reader - The reader:
 *   what `stack-read.mjs` exports as `readStack`.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkStackReader(readStack); // stack-read registers itself as it loads
 */
export function useFrameworkStackReader(reader) {
	stackReader = reader;
}

/**
 * Run the load-time check with this file as the frame it judges: the direct caller of the check is this wrapper,
 * so the frame the read takes is this file's own. The files of the split that supply the list call it after they
 * supplied, since while this file's body ran the list was not supplied yet and the check would have said nothing
 * (#1756).
 * @returns {void}
 * @internal
 *
 * @example
 * checkHostFrameworkScript(); // this file's own script, compared with the list
 */
export function checkHostFrameworkScript() {
	checkFrameworkScript();
}

/**
 * The list the condition's file supplied: a path (relative to the folder holding `lib/`, with `/`) to the hashes a
 * script compiled from that file hashes to — the raw bytes, the text decoded as UTF-8, and the text without a
 * byte-order mark.
 * @returns {Map<string, Array<string>>} The list.
 * @internal
 *
 * @example
 * frameworkHashList(); // the list the condition's file supplied
 */
export function frameworkHashList() {
	return list ?? new (copiesOf().Map)();
}

/**
 * Whether the source of slothlet's own was transformed on its way in (#1756): any file of slothlet's own whose
 * running script is none the list holds for it set this at its load, so a loader — or a hook registered before it
 * loaded — compiles the framework's files from another source, and the pinned comparison would read every frame of
 * slothlet's own as evaluated code. The frames of slothlet's own are taken by their path then, as under vitest's
 * runner. The decision is made once, from the files that load before the first instance starts loading modules (see
 * {@link sealFrameworkSource}): a file loading after it that runs in a script the list does not hold for it is
 * foreign for its own frames alone, which the pinned comparison reads from the hashes the build wrote — and when the
 * list on disk holds its hash, the feature the file carries refuses with `SLOTHLET_UPGRADED_ON_DISK` until the
 * process restarts (#1756, #2111). Nothing it reads stands this down.
 * @returns {boolean} True when the source was transformed.
 * @internal
 *
 * @example
 * frameworkSourceTransformed(); // whether the comparison is stood down
 */
export function frameworkSourceTransformed() {
	return sourceTransformed;
}

/**
 * Seal the source decision (see {@link frameworkSourceTransformed}): from here on, nothing a file of slothlet's own
 * loading later reads into it — its frames answer from the hashes the build wrote for its path, as every frame does.
 * The first instance seals it when it starts loading modules, before any module file is imported.
 * @returns {void}
 * @internal
 *
 * @example
 * sealFrameworkSource(); // the decision stands as the loads up to now made it
 */
export function sealFrameworkSource() {
	sourceDecided = true;
}

/**
 * Reduce a source location — a filesystem path or a URL — to the form two spellings of the same file compare equal
 * in, as frame placement's `toComparablePath` does: the scheme, query, hash and percent-encoding of a URL dropped,
 * separators made forward slashes, a trailing slash removed, and the `file://` scheme and the `/C:/` spelling of a
 * Windows path taken off. The language's own functions only: this file imports nothing of slothlet's, so every file
 * of slothlet's can import it without a cycle (#1756).
 * @param {string} value - A path or URL.
 * @returns {string} The comparable form.
 * @private
 *
 * @example
 * comparablePath("file:///srv/app/x.mjs"); // "/srv/app/x.mjs"
 */
function comparablePath(value) {
	const language = copiesOf();
	// Some loaders report a module by bare path with a cache-busting query still attached, so a query is dropped
	// from a plain path as well. Frame placement's `toComparablePath` does the same reduction.
	let text = language.stringReplace(language.String(value), /\\/g, "/");
	if (language.regExpExec(/^[a-z][a-z0-9+.-]*:\/\//i, text) !== null) {
		text = language.stringReplace(text, /[?#].*$/, "");
		try {
			text = language.decodeURIComponent(text);
		} catch {
			// A malformed escape cannot name a real file differently than it is spelled; compare it raw.
		}
		text = language.stringReplace(text, /^file:\/\//i, "");
		// `file:///C:/x` → `C:/x`, the spelling a Windows path takes once its separators are normalised.
		if (language.regExpExec(/^\/[a-z]:\//i, text) !== null) text = language.stringSlice(text, 1);
	} else {
		text = language.stringReplace(text, /\?.*$/, "");
	}
	return language.stringReplace(text, /\/+$/, "");
}

/** The folder holding `lib/` — `src/` in development, `dist/` in the built copy — in comparable form. */
const TREE = comparablePath(new (copiesOf().URL)("../../", import.meta.url).href);

/**
 * The call site the check judges: the frame of the file whose top level ran the check — the direct caller of
 * {@link checkFrameworkScript}. The hardened reader of stack frames is used where it is registered (see
 * {@link useFrameworkStackReader}): it captures below the check's own frame in a realm of slothlet's own, whose
 * formatter is fixed in place, so code that replaced `Error.prepareStackTrace` or `Error.captureStackTrace` after it
 * loaded changes nothing the read makes. Until it registered — the earliest files of the split, which load before any
 * module's code can run — the read is the direct one: the capture is taken on a probe of this reading's own — no error
 * is made, and none is thrown — and its stack is read through the engine's formatter hook, which this reading holds
 * for the read alone.
 * @returns {object|null} The caller's call site, or null when the read cannot be trusted.
 * @private
 */
function readCallerSite() {
	const reader = stackReader;
	if (typeof reader === "function") {
		const read = reader(readCallerFormat, { skip: checkFrameworkScript });
		return read !== null && read.value !== null && read.value !== undefined ? read.value : null;
	}
	const captureStackTrace = copiesOf().captureStackTrace;
	if (typeof captureStackTrace !== "function") return null;
	const probe = {};
	// The capture starts below this reading, so the first site is the check and the second the file that called it.
	captureStackTrace(probe, readCallerSite);
	const restore = copiesOf().Error.prepareStackTrace;
	let sites = null;
	copiesOf().Error.prepareStackTrace = (error, trace) => {
		sites = trace;
		return "";
	};
	try {
		void probe.stack;
	} finally {
		copiesOf().Error.prepareStackTrace = restore;
	}
	return sites !== null && sites.length > 1 ? sites[1] : null;
}

/**
 * The format the hardened read holds: the caller's own call site, the first below the check's own frames, which the
 * read's `skip` leaves out.
 * @param {Error} _error - The error the read made.
 * @param {Array<object>} sites - The call sites, innermost first.
 * @returns {object|null} The caller's call site, or null when there is none.
 * @private
 */
function readCallerFormat(_error, sites) {
	return sites.length > 0 ? sites[0] : null;
}

/**
 * The feature a refused file carries, as the refusal names it: the file's own name without the folder it sits in or
 * its extension — `vite.mjs` names `vite` and `lib/typegen/typegen.mjs` names `typegen` — never a path.
 * @param {string} relative - The file's path from the folder holding `lib/`, with `/`.
 * @returns {string} The feature's name.
 * @private
 */
function featureOf(relative) {
	const language = copiesOf();
	const name = language.stringReplace(relative, /.*\//, "");
	return language.stringReplace(name, /\.mjs$/, "");
}

/**
 * Whether the runner's own compiles run the code (#714): vitest's worker is on the global and holds the modules it
 * evaluated, so the files of slothlet's own run in the runner's compiles and no script hash answers for them. The
 * load-time check stands down for this (see {@link checkFrameworkScript}), and so does every caller-script
 * comparison (see `ownCallerScript` in `#helpers/instance-imports`): under the runner the frames of slothlet's own
 * answer by their path, as they did before the pinned comparison.
 * @returns {boolean} True when the runner's own compiles run the code.
 * @internal
 *
 * @example
 * frameworkRunnerCompiles(); // true under vitest's runner
 */
export function frameworkRunnerCompiles() {
	const runner = copiesOf().vitestWorker;
	return runner !== null && runner !== undefined && runner.evaluatedModules !== null && runner.evaluatedModules !== undefined;
}

/**
 * The load-time check every file of slothlet's own runs when it loads (#1756): the script the file's own code runs in
 * is compared with the hashes the list holds for the file. While the decision is open — the files loading before the
 * first instance starts loading modules — one the list does not hold stands the comparison down for the whole run: a
 * loader compiled the file's code from another source, and the pinned comparison would read every frame of slothlet's
 * own as evaluated code. Once the decision is sealed (see {@link sealFrameworkSource}) nothing stands it down: the
 * file loading then answers for its own frames alone, and one whose hash the list on disk holds — a build swapped in
 * under the running process — refuses the feature the file carries with `SLOTHLET_UPGRADED_ON_DISK` until the process
 * restarts (#1756, #2111). A file in neither list is foreign for its own frames with no error.
 *
 * The frame is read through {@link readCallerSite}, and the caller's own frame is the one compared: the file that
 * called this at its top level. The read runs through the hardened reader of stack frames where that registered (see
 * {@link useFrameworkStackReader}), so nothing a module's code did to the engine's stack settings reaches it.
 *
 * The check says nothing — and the pinned comparison stays — for a file that reports no script hash, a stack that
 * cannot be read, and wherever the runner's own compiles run the code (#714): the walk decides those by their path as
 * it did before the pinned comparison.
 * @returns {void}
 * @internal
 *
 * @example
 * checkFrameworkScript(); // this file's own script, compared with the list at its load
 */
export function checkFrameworkScript() {
	if (list === null || list === undefined || list.size === 0) return;
	if (frameworkRunnerCompiles()) return;
	// The feature a sealed mismatch refuses, thrown once the guarded read is done: the read's own failures say
	// nothing and stay swallowed here, the refusal never does.
	let upgraded = null;
	try {
		const site = readCallerSite();
		if (site === null) return;
		const fileName = typeof site.getFileName === "function" ? site.getFileName() : null;
		if (typeof fileName !== "string" || fileName === "") return;
		const path = comparablePath(fileName);
		const language = copiesOf();
		if (!language.stringStartsWith(language.String(path), `${TREE}/`)) return;
		const relative = language.stringSlice(path, TREE.length + 1);
		const hashes = language.mapGet(list, relative);
		const hash = typeof site.getScriptHash === "function" ? site.getScriptHash() : null;
		if (typeof hash !== "string") return;
		if (hashes !== undefined && language.arrayIncludes(hashes, hash)) return;
		if (!sourceDecided) {
			// The decision is still open — the files loading before the first instance starts loading modules: a
			// file whose script is none the list holds for it stands the comparison down for the whole run, so a
			// loader that transformed the source of slothlet's own takes the frames by their path.
			if (hashes !== undefined) sourceTransformed = true;
			return;
		}
		// The decision is sealed: the file loading now answers for its own frames alone. When the comparison is
		// already stood down — the startup decision, a loader that transformed the source of slothlet's own, or
		// files replaced after the import and before the first instance loaded any module — the file's frames are
		// taken by their path like every other frame of slothlet's own, and nothing is refused: the process answers
		// as the package it loaded. Otherwise one read of the list on disk, on this mismatching late load and never
		// on a call path (see {@link useFrameworkHashDiskReader}): a build swapped in under the running process
		// holds the file's hash, and the feature the file carries refuses until the process restarts (#1756,
		// #2111). A file in neither list is foreign for its own frames with no error, and a list on disk that is not
		// the build's can only cause the refusal, never trust.
		if (sourceTransformed) return;
		const read = diskReader;
		if (typeof read !== "function") return;
		const diskHashes = read(relative);
		if (diskHashes !== null && diskHashes !== undefined && language.arrayIncludes(diskHashes, hash)) upgraded = relative;
	} catch {
		// The stack could not be read here: nothing is known, and the pinned comparison stays.
	}
	if (upgraded !== null) {
		// `lib/errors` makes the maker as it loads, with the entry, ahead of any file that loads after the decision
		// was sealed; the plain error is the shape the refusal takes without it. The refusal names the feature the
		// file carries, never the file's path.
		const feature = featureOf(upgraded);
		const make = errorMaker;
		if (typeof make === "function") throw make(feature);
		const plain = new (copiesOf().Error)(
			`SLOTHLET_UPGRADED_ON_DISK: slothlet was upgraded on disk since this process started; restart the process to use ${feature}.`
		);
		plain.code = "SLOTHLET_UPGRADED_ON_DISK";
		throw plain;
	}
}
