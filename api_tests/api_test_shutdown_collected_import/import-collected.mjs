/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_import/import-collected.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T07:14:46-08:00 (1796915686)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance whose code starts a dynamic `import()` — in a run's callback, in a leaf called inside
 * a run, or in a leaf called outside any run — shut it down and drop it, then collect garbage: prints whether the
 * instance was collected (#1139). Node keeps the promise a module was loaded with — in its module-load cache — for the
 * life of the process, and a load started in one of the instance's flows carries the flow's store, which keeps the
 * instance, so the answer is "kept" where the store was not released. Run with `--expose-gc`; the arguments are the
 * runtime, the mode, the isolation and the scenario (`runImport`, `leafRun`, `leafNoRun`, `mount` — a run that only
 * mounts a module, the control `api.add()` alone covers — plus the no-answer-change checks `late`, `lateReload` (a
 * reload after the shutdown takes the released flows back), `openRun` (a run open at the shutdown returns after it),
 * `again`, `restart` and `two`; the leaf ones `lateLeafSelf` (a leaf import whose late continuation reads `self`
 * after a reload — the control without the import beside it), `lateLeafSelfRestart`, `lateLeafSelfInRun`,
 * `openRunLeafImport` and `openRunLeafInflight` (a leaf import inside a run that is open at the shutdown) and `deny`
 * (an import followed by a permission-denied call). The fifth argument is `perm=on` for the scenarios that need the
 * deny rule. Prints one JSON line: the collection verdicts and what the checks read.
 * @module api_test_shutdown_collected_import.import-collected
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager", isolation = "full", scenario = "runImport", permArg = "perm=off"] = process.argv.slice(2);
const perm = permArg.endsWith("=on") ? "on" : "off";
const here = path.dirname(fileURLToPath(import.meta.url));
const EXTRA = path.resolve(here, "../api_test_run_write_copies_extra/api");
const target = pathToFileURL(path.join(here, "imported.mjs")).href;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Runs `fn` and answers what it returned, or what it threw as. */
const T = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
};

if (typeof globalThis.gc !== "function") {
	console.log(JSON.stringify({ skipped: true }));
	process.exit(0);
}

const out = {};
const refs = {};
const make = () =>
	slothlet({
		base: path.join(here, "api"),
		runtime,
		mode,
		silent: true,
		scope: { isolation },
		// The rule that makes a leaf's `self.secret.peek()` permission-denied, for the `deny` scenario and the
		// `perm=on` checks.
		...(perm === "on" ? { permissions: { rules: [{ caller: "slow.**", target: "secret.**", effect: "deny" }] } } : {})
	});
/** Polls the garbage collector until every registered instance is gone, or the rounds run out. */
async function collect() {
	for (let round = 0; round < 40; round++) {
		await sleep(20);
		globalThis.gc();
		if (Object.values(refs).every((ref) => !ref.deref())) break;
	}
}

await (async () => {
	if (scenario === "runImport" || scenario === "leafRun" || scenario === "mount") {
		const api = await make();
		await api.calls.ping();
		await api.slothlet.context.run({ k: 1 }, async () => {
			if (scenario === "runImport") await import(target);
			else if (scenario === "leafRun") out.v = await api.probe.imp(target);
			else await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
		});
		refs.a = new WeakRef(api);
		await api.shutdown();
	} else if (scenario === "leafNoRun") {
		const api = await make();
		await api.calls.ping();
		out.v = await api.probe.imp(target);
		refs.a = new WeakRef(api);
		await api.shutdown();
	} else if (scenario === "late") {
		const api = await make();
		await api.calls.ping();
		let reads;
		await api.slothlet.context.run({ k: 1 }, async () => {
			await import(target);
			const probe = api.probe;
			reads = (async () => {
				await sleep(100);
				return {
					get: await T(() => api.slothlet.context.get()),
					leaf: await T(() => probe.ctx()),
					self: await T(() => probe.hasSelf())
				};
			})();
			reads.then(() => {});
		});
		await api.slothlet.shutdown();
		out.late = await reads;
		refs.a = new WeakRef(api);
	} else if (scenario === "lateReload") {
		const api = await make();
		await api.calls.ping();
		let reads;
		// The reads wait for the reload to finish, not for a delay a loaded machine can overrun.
		let reloaded;
		const afterReload = new Promise((resolve) => (reloaded = resolve));
		await api.slothlet.context.run({ k: 1 }, async () => {
			await import(target);
			const probe = api.probe;
			reads = (async () => {
				await afterReload;
				return {
					get: await T(() => api.slothlet.context.get()),
					leaf: await T(() => probe.ctx()),
					viaApi: await T(() => api.probe.ctx())
				};
			})();
			reads.then(() => {});
		});
		await api.slothlet.shutdown();
		// The reload brings the instance back: the flow that imported is its again, and reads what it read while the
		// instance was up.
		await api.slothlet.reload();
		reloaded();
		out.late = await reads;
		refs.a = new WeakRef(api);
		// The reloaded instance shuts down again: the store the load's promise kept is released once more (#1139).
		await api.slothlet.shutdown();
	} else if (scenario === "openRun") {
		const api = await make();
		await api.calls.ping();
		// A run that is open when the shutdown comes, and returns after it: its store is held for its own end.
		const runP = api.slothlet.context.run({ k: 1 }, async () => {
			await import(target);
			await sleep(150);
			return 1;
		});
		await sleep(30);
		await api.slothlet.shutdown();
		out.run = await T(() => runP);
		refs.a = new WeakRef(api);
	} else if (scenario === "lateLeafSelf" || scenario === "lateLeafSelfNoImport") {
		const api = await make();
		await api.calls.ping();
		let done;
		const after = new Promise((resolve) => (done = resolve));
		await api.slow.importThenLate(scenario === "lateLeafSelf" ? target : null, after);
		await api.slothlet.shutdown();
		// The reload brings the instance back: the late work of the flow that imported reads what a flow that did not
		// import reads.
		await api.slothlet.reload();
		done();
		out.late = await T(() => globalThis.__late);
		globalThis.__late = null;
		refs.a = new WeakRef(api);
		await api.slothlet.shutdown();
	} else if (scenario === "lateLeafSelfRestart" || scenario === "lateLeafSelfRestartNoImport") {
		const api = await make();
		await api.calls.ping();
		let done;
		const after = new Promise((resolve) => (done = resolve));
		await api.slow.importThenLate(scenario === "lateLeafSelfRestart" ? target : null, after);
		await api.slothlet.shutdown();
		await api.slothlet.restart();
		done();
		out.late = await T(() => globalThis.__late);
		globalThis.__late = null;
		refs.a = new WeakRef(api);
		await api.shutdown();
	} else if (scenario === "lateLeafSelfInRun" || scenario === "lateLeafSelfInRunNoImport") {
		const api = await make();
		await api.calls.ping();
		let done;
		const after = new Promise((resolve) => (done = resolve));
		await api.slothlet.context.run({ k: 1 }, () => api.slow.importThenLate(scenario === "lateLeafSelfInRun" ? target : null, after));
		await api.slothlet.shutdown();
		await api.slothlet.reload();
		done();
		out.late = await T(() => globalThis.__late);
		globalThis.__late = null;
		refs.a = new WeakRef(api);
		await api.slothlet.shutdown();
	} else if (scenario === "openRunLeafImport" || scenario === "openRunLeafInflight") {
		const api = await make();
		await api.calls.ping();
		// A leaf's import inside a run that is open when the shutdown comes: the run ends after it, and the call
		// stores the leaf's import was made in go with it.
		const runP = api.slothlet.context.run({ k: 1 }, async () => {
			if (scenario === "openRunLeafImport") {
				await api.slow.importThenSleep(target, 150);
				return 1;
			}
			const pending = api.slow.importThenSleep(target, 150);
			pending.catch(() => {});
			await sleep(10);
			return pending.then(
				() => 1,
				() => 1
			);
		});
		await sleep(30);
		await api.slothlet.shutdown();
		out.run = await T(() => runP);
		refs.a = new WeakRef(api);
	} else if (scenario === "deny") {
		const api = await make();
		await api.calls.ping();
		// The leaf imports, then makes the call the rule denies: the denial must not keep the instance either.
		out.r = await api.slow.importThenWait(target, 0);
		refs.a = new WeakRef(api);
		await api.shutdown();
	} else if (scenario === "again") {
		const a = await make();
		await a.calls.ping();
		await a.slothlet.context.run({ k: 1 }, async () => {
			await import(target);
		});
		refs.a = new WeakRef(a);
		await a.slothlet.shutdown();
		// The file the run loaded, imported again later: Node answers it from its module-load cache.
		const loaded = await import(target);
		out.hostAfter = loaded.v;
		const b = await make();
		await b.calls.ping();
		out.inB = await b.slothlet.context.run({ k: 2 }, async () => {
			const loaded = await import(target);
			return { v: loaded.v, get: await T(() => b.slothlet.context.get()), leaf: await b.probe.ctx() };
		});
		refs.b = new WeakRef(b);
		await b.slothlet.shutdown();
	} else if (scenario === "restart") {
		const api = await make();
		await api.calls.ping();
		await api.slothlet.context.run({ k: 1 }, async () => {
			await import(target);
		});
		await api.slothlet.restart();
		out.afterRestart = { get: await T(() => api.slothlet.context.get()), leaf: await api.probe.ctx() };
		out.runAfter = await api.slothlet.context.run({ k: 3 }, async () => {
			await import(target);
			return { get: await T(() => api.slothlet.context.get()), leaf: await api.probe.ctx() };
		});
		refs.a = new WeakRef(api);
		await api.shutdown();
	} else if (scenario === "two") {
		const a = await make();
		const b = await make();
		await a.calls.ping();
		await b.calls.ping();
		await a.slothlet.context.run({ who: "a" }, async () => {
			await import(target);
		});
		refs.a = new WeakRef(a);
		await a.slothlet.shutdown();
		out.bAfter = { get: await T(() => b.slothlet.context.get()), leaf: await T(() => b.probe.ctx()) };
		refs.b = new WeakRef(b);
		await b.slothlet.shutdown();
	}
})();
await collect();
for (const [name, ref] of Object.entries(refs)) out[name] = ref.deref() ? "kept" : "collected";
console.log(JSON.stringify(out));
process.exit(0);
