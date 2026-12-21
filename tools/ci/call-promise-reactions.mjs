/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/ci/call-promise-reactions.mjs
 *	@Date: 2026-11-30T23:06:36-08:00 (1796108796)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:58:25-08:00 (1797821905)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The files that hand a call's promise on, and the reviewed reactions in them that are not on a call's
 * promise (#745).
 *
 * @description
 * A reaction slothlet registers on a call's promise without saying it is its own reads, to the engine's promise hook
 * (and the browser's `then` patch), as a handler of the caller's, and would hide a rejection nobody handled. In these
 * files slothlet's reactions to a call's promise go through `ownDerive` / `ownReaction` / `handOn` / `handBack` /
 * `ownAwaitable` in `src/lib/helpers/promise-context.mjs`. Every other `then` / `catch` / `finally`
 * and every `await` there is on a promise that is not a call's, and is listed here, matched on its line, with why.
 *
 * The source of truth for the `slothlet/call-promise-reactions` lint rule (tools/ci/eslint-captured-intrinsics.mjs).
 * The test tests/vitests/suites/context/call-promise-own-reactions.test.vitest.mjs keeps the entries for the language's
 * own captured methods (`RAW`) as well.
 * @module tools/ci/call-promise-reactions
 */

/** The files that hand a call's promise on, relative to `src/lib/`. */
export const FILES = [
	"handlers/context-async.mjs",
	"handlers/context-live.mjs",
	"handlers/hook-manager.mjs",
	"handlers/unified-wrapper/traps.mjs",
	"handlers/unified-wrapper/waiting.mjs",
	"handlers/unified-wrapper/run.mjs",
	"handlers/unified-wrapper/membrane.mjs",
	"handlers/unified-wrapper/views.mjs",
	"handlers/unified-wrapper/rules.mjs",
	"helpers/run-snapshot.mjs"
];

/** A raw reaction of the language's own: through the captured prototype methods or a slot reader. */
export const RAW =
	/PromiseMethods\.(then|catch|finally)\(|Reflect\.apply\(SLOT_READERS\.then|FunctionMethods\.call\(\s*PrototypeFunctions\.Promise\.then/;

/** The helpers that react to a call's promise as slothlet's own: an `await` of what they return is reviewed. */
export const OWN_HELPERS = ["ownAwaitable", "handBack"];

const LOAD = "a lazy node's own load";
const RUN_BODY = "a run's body: awaited as a plain async wrapper awaits its callback (docs/CONTEXT-PROPAGATION.md, A Call's Promise)";
const HOOK_RESULT = "a before or after hook handler's own result, not the call's";
const SUBCLASS_RESULT =
	"a hook handler's own result of a module's Promise subclass: awaited through its own then, and its stage stands for nothing";
const HOOK_STAGE = "the before / after hooks of the call, not its result";
const GATE = "a permission gate, not the call's result";
const THENABLE = "a hand-written thenable, reacted to as await would";
const GETTER_ANSWER =
	"what an unread getter answered, not a call's promise: the run no reader asked for leaves its rejection handled (#1606)";

/**
 * Reactions on promises that are not a call's, by file, each matched on its trimmed line, with why it is not a call's.
 * @type {Record<string, Array<{line: RegExp, why: string}>>}
 */
export const ALLOWED = {
	"handlers/unified-wrapper/traps.mjs": [
		{ line: /PromiseMethods\.catch\((wrapper|cachedWrapper)\.___materialize\(\), \(\) => \{\}\)/, why: LOAD },
		{
			line: /if \(___waitingPromise !== null\) PromiseMethods\.catch\(___waitingPromise, \(\) => \{\}\);$/,
			why: "marking the wait an ended instance took as handled, the framework's own rejection (#1132, #1160)"
		},
		{
			line: /if \(___taken\) PromiseMethods\.catch\(___waiting, \(\) => \{\}\);$/,
			why: "marking the wait an ended instance took as handled, once the promise exists (#1132, #1160)"
		},
		{ line: /PromiseMethods\.catch\($/, why: "a lazy node's own load, chained below" },
		{ line: /PromiseMethods\.then\(wrapper\.___materialize\(\), \(\) => \{/, why: LOAD },
		{ line: /PromiseMethods\.then\(Promises\.resolve\(wrapper\.____slothletInternal\.materializationPromise\)/, why: LOAD },
		{ line: /^await wrapper\.___materialize\(\);$/, why: LOAD },
		{ line: /await hookManager\.execute(Before|After)HooksAsync\(/, why: HOOK_STAGE }
	],
	"handlers/unified-wrapper/waiting.mjs": [
		{ line: /PromiseMethods\.catch\((wrapper|nodeWrapper)\.___materialize\(\), /, why: LOAD },
		{ line: /return PromiseMethods\.then\($/, why: "awaiting a waiting proxy: the node's load, chained below" },
		{ line: /PromiseMethods\.then\(waitingProxy_thenResolve\(\), /, why: "awaiting a waiting proxy: the node's load" },
		{ line: /^await (wrapper|current)\.___materialize\(\);$/, why: LOAD },
		{ line: /^await wrapper\.____slothletInternal\.materializationPromise;$/, why: LOAD },
		{ line: /^await new Promise\(\(resolve\) => scheduleMacrotask\(/, why: "a timer" },
		{ line: /^if \(___(viewGate|principalGate)\) await ___(viewGate|principalGate);$/, why: GATE },
		{
			line: /^if \(___entry !== null && ___entry\.prev !== null\) await ___entry\.prev\.done;$/,
			why: "the FIFO settle promise of the stand-in calls made before this one (#1132), not the call's"
		},
		{
			line: /^PromiseMethods\.then\(promise, resolve, reject\);$/,
			why: "the node's load raced against the instance's shutdown signal, so a queued call settles instead of hanging (#1132)"
		},
		{
			line: /^PromiseMethods\.then\(___endedSignal, resolve, reject\);$/,
			why: "the instance's shutdown signal, not a call's (#1132)"
		},
		{
			line: /^await ___awaitLoad\(wrapper\.___materialize\(\)\);$/,
			why: LOAD
		},
		{
			line: /^await ___awaitLoad\(current\.___materialize\(\)\);$/,
			why: LOAD
		},
		{
			line: /^await ___awaitLoad\(wrapper\.____slothletInternal\.materializationPromise\);$/,
			why: LOAD
		},
		{
			line: /^await ___awaitLoad\(new Promise\(\(resolve\) => scheduleMacrotask\(/,
			why: "a timer"
		},
		{
			line: /^PromiseMethods\.then\(___queuedSignal, resolve, reject\);$/,
			why: "the instance's shutdown signal, not a call's (#1132)"
		},
		{
			line: /^await ___awaitEndedLoad\(slothlet, entry\.done\);$/,
			why: "the close's own wait on a walk-queued call's settle promise, registered with the instance's shutdown (#1132, #1724); entry.done is not a call's promise"
		},
		{
			line: /^await ___followed;$/,
			why: "the close's own follow wait, bridged from the promise the maker's reactions derived with the native `then` and registered with the instance's shutdown (#1724); ___followed is not a call's promise"
		}
	],
	"handlers/unified-wrapper/run.mjs": [
		{ line: /const read = PromiseMethods\.then\(loaded, /, why: "a run's view of a stand-in: the node's load" },
		{ line: /return PromiseMethods\.then\(read, onFulfilled, onRejected\)/, why: "a run's view of a stand-in: the node's load" },
		{ line: /await wrapper\.___materialize\(\);$/, why: LOAD },
		{
			line: /^return PromiseMethods\.then\($/,
			why: "an api.add / remove / reload of the instance's own, counted while a run is open: it hands the rejection on"
		}
	],
	"handlers/unified-wrapper/rules.mjs": [
		{ line: /PromiseMethods\.then\(gate, /, why: GATE },
		{ line: /return permissionManager\.resolvePrincipals\(stale\)\.then\(/, why: GATE },
		{ line: /PromiseMethods\.catch\(answer, \(\) => \{\}\)/, why: GETTER_ANSWER }
	],
	"handlers/hook-manager.mjs": [
		{ line: /PromiseMethods\.then\(adopted, undefined, \(\) => \{\}\)/, why: "a hand-written thenable's adoption" },
		{ line: /^observed = thenable\.then\($/, why: THENABLE },
		{ line: /^if \(inheritsFrom\(observed, Promise\)\) return observed\.then\(undefined, fail\);$/, why: THENABLE },
		{ line: /\? await raw : raw;$/, why: HOOK_RESULT },
		{ line: /Reflect\.getPrototypeOf\(raw\) !== Promise\.prototype\) return await raw;$/, why: SUBCLASS_RESULT }
	],
	"handlers/unified-wrapper/views.mjs": [
		{
			line: /^\(settled \?\?= FunctionMethods\.call\($/,
			why: "a data view's promise method, run only when the reader calls one: the reader's own reaction, seen as the reader's"
		}
	],
	"handlers/context-async.mjs": [{ line: /^return await this\.als\.run\(childStore, fn\);$/, why: RUN_BODY }],
	"handlers/context-live.mjs": [
		{ line: /^return await Reflect\.apply\(fn, undefined, args\);$/, why: RUN_BODY },
		{ line: /^return await slothlet_liveRunBody\(fn, args\);$/, why: RUN_BODY },
		{ line: /^return await (pending|fn\(\));$/, why: RUN_BODY }
	]
};
