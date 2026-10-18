/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/scenario.mjs
 *	@Date: 2026-10-17T21:35:24-07:00 (1792298124)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:00:24-07:00 (1792339224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The raw-leaf-import scenario (#626), run both by the native-Node probe and in-process under
 * vite, so the two loader paths are held to the same outcomes.
 * @module api_test_raw_leaf_import.scenario
 * @internal
 */

import { createRequire } from "node:module";
import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import path from "node:path";

const base = new URL("./api/", import.meta.url).pathname;
const mount = new URL("./mount/", import.meta.url).pathname;
const toplevel = new URL("./toplevel/", import.meta.url).pathname;
const permissions = {
	defaultPolicy: "allow",
	rules: [
		{ caller: "caller.**", target: "callee.ops.useSecret", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.Vault", effect: "deny" },
		{ caller: "caller.**", target: "callee.store.readKey", effect: "deny" },
		{ caller: "caller.**", target: "legacy.vault.secret", effect: "deny" },
		{ caller: "agent.**", target: "callee.ops.useSecret", effect: "deny" },
		{ caller: "callee.peek.**", target: "callee.ops.useSecret", effect: "deny" },
		{ caller: "legacy.reader.**", target: "legacy.vault.secret", effect: "deny" },
		{ caller: "legacy.lazyreader.**", target: "legacy.vault.secret", effect: "deny" },
		{ caller: "legacy.esmreader.**", target: "callee.store.readKey", effect: "deny" },
		{ caller: "plugins.a.**", target: "plugins.b.secret", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.client.**", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.steps.**", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.handler", effect: "deny" },
		{ caller: "cycle.first.**", target: "cycle.second.guarded", effect: "deny" },
		{ caller: "caller.**", target: "alias.**", effect: "deny" },
		{ caller: "caller.**", target: "shapes.**", effect: "deny" },
		{ caller: "caller.**", target: "late.binding.secretLate", effect: "deny" },
		{ caller: "agent.**", target: "zzz.**", effect: "deny" },
		{ caller: "caller.**", target: "classes.base.box.secretFn", effect: "deny" },
		{ caller: "caller.**", target: "classes.base.guardedCls", effect: "deny" },
		{ caller: "caller.**", target: "classes.base.inst.**", effect: "deny" }
	]
};

/**
 * Settle a call to its value, or to the code it was refused with.
 * @param {Function} call - The call.
 * @returns {Promise<*>} The value, or the error code.
 */
const outcome = async (call) => {
	try {
		return await call();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Whether a call reached the guarded function raw: its own return value rather than a refusal.
 * @param {*} value - The call's outcome.
 * @param {string} raw - What the guarded function returns.
 * @returns {string} "raw" or "not raw".
 */
const rawness = (value, raw) => (value === raw ? "raw" : "not raw");

/**
 * A path to the api folder through a symbolic link, created once under the repository's tmp/.
 * @returns {string} The linked base.
 */
const linkedBase = () => {
	const dir = path.resolve(new URL(".", import.meta.url).pathname, "../../tmp/raw-leaf-import-link");
	const link = path.join(dir, "api");
	mkdirSync(dir, { recursive: true });
	if (!existsSync(link)) symlinkSync(base, link, "dir");
	return link;
};

/**
 * Run every case in every mode × runtime × hooks combination.
 * @param {Function} slothlet - The slothlet factory.
 * @param {(tag: string) => Promise<object>} importHostCopy - Imports `api/callee/ops.mjs` as the host, a fresh
 *   copy per tag.
 * @returns {Promise<Record<string, object>>} Outcomes by configuration.
 */
export async function runScenario(slothlet, importHostCopy) {
	const out = {};
	for (const mode of ["eager", "lazy"]) {
		for (const runtime of ["async", "live"]) {
			for (const hook of [true, false]) {
				const api = await slothlet({ mode, runtime, hook: { enabled: hook }, base, silent: true, permissions });
				const p = api.caller.probe;
				const r = {};
				for (const name of [
					"viaSelf",
					"direct",
					"handoff",
					"boundDirect",
					"bound",
					"getter",
					"proxied",
					"defaultObject",
					"construct",
					"allowed",
					"commonJS",
					"commonJSAllowed",
					"classMethod",
					"arrayFunction",
					"letFunction"
				]) {
					r[name] = await outcome(() => p[name]());
				}
				r.early = await outcome(() => api.agent.early.direct());
				r.tricky = (await api.agent.early.trickyCalls()).map((value, i) => rawness(value, `tricky${i + 1}`));
				r.aliases = await p.aliases();
				r.shapes = await p.shapeCalls();
				r.lateLet = (await p.lateLet()).map((value) => rawness(value, "late"));
				r.queryForms = await p.queryForms(api.slothlet.instanceID);
				r.cycle = [await outcome(() => api.cycle.first.denied()), await outcome(() => api.cycle.first.allowed())];
				r.selfLeaf = await outcome(() => api.callee.ops.hasSelf());
				r.siblingDirect = await outcome(() => api.callee.peek.direct());
				r.siblingAllowed = await outcome(() => api.callee.peek.allowed());
				r.cjsSiblingDirect = await outcome(() => api.legacy.reader.direct());
				r.cjsSiblingAllowed = await outcome(() => api.legacy.reader.allowed());
				r.cjsRequiresEsm = await outcome(() => api.legacy.esmreader.direct());
				r.lateRequires = [await outcome(() => api.legacy.lazyreader.direct()), await p.createRequired()];
				// …and the host's own require() of that leaf afterwards is the plain module, never a shim a leaf was served.
				r.hostRequireAfter = await outcome(() => createRequire(import.meta.url)("./api/legacy/vault.cjs").secret());
				r.setOnView = await p.setOnView();
				r.processState = await p.processState(api.slothlet.instanceID);
				r.replacedBuiltins = await p.replacedBuiltins();
				r.subclasses = await outcome(() => p.subclasses());
				// The host sets up a binding through the api; an importer reads it.
				await api.late.binding.init();
				r.letAfterHostCall = await p.clientName();
				const other = await slothlet({ mode, runtime, hook: { enabled: hook }, base, silent: true, permissions });
				// Vite refuses a computed relative import() outright; Node serves it and the gate refuses the call.
				const crossed = await p.crossInstance(other.slothlet.instanceID);
				r.crossInstance = typeof crossed === "string" && crossed.startsWith("secret:") ? "raw" : "not raw";
				await other.shutdown();
				r.engineThis = await p.engineThis();
				r.patchedNative = await p.patchedNative();
				r.untaggedImports = await p.untaggedImports();
				for (const [route, value] of Object.entries(r.untaggedImports)) {
					r.untaggedImports[route] = typeof value === "string" && value.startsWith("secret:") ? "raw" : "not raw";
				}
				r.customInstanceof = await outcome(() => p.customInstanceof());
				r.foreignRoutes = await p.foreignRoutes();
				r.toStringAtLoad = await api.agent.strtop.loaded();
				r.toStringNow = await outcome(() => api.agent.strtop.now());
				// The host constructs through the api; an importer reads the binding the constructor set.
				new api.late.binding.Maker();
				r.letAfterHostConstruct = await p.builtValue();
				r.cjsEvaluations = await api.legacy.vault.evaluations();
				// The host's own require() of a leaf a CommonJS leaf required is the plain module, never that leaf's shim.
				r.hostRequire = await outcome(() => createRequire(import.meta.url)("./api/callee/store.mjs").default.readKey());
				r.hostLeak = await outcome(async () => (await p.leak()).fn());
				await api.callee.ops.useSecret();
				await api.callee.ops.useSecret();
				r.state = await p.readState();
				r.shared = [await p.bumpShared(), await api.callee.ops.sharedValue()];
				r.viaRelay = await outcome(() => p.viaRelay());
				r.trustedRelay = await outcome(() => api.trusted.user.viaRelay());
				r.relayHandoff = await outcome(() => p.relayHandoff());
				// A host import of a leaf file is the host's own plain copy: callable, and not the instance's.
				const hostCopy = await importHostCopy(`${mode}-${runtime}-${hook}`);
				r.hostImport = [hostCopy.useSecret(), (await p.readState()).count];
				await api.slothlet.api.add("plugins", mount);
				r.mount = [await outcome(() => api.plugins.a.direct()), await api.plugins.b.secret(), await api.plugins.a.readHits()];
				// Without permissions every raw route still runs, through the api.
				const open = await slothlet({ mode, runtime, hook: { enabled: hook }, base, silent: true });
				r.unrestricted = [
					await outcome(() => open.caller.probe.direct()),
					await outcome(() => open.caller.probe.handoff()),
					await outcome(() => open.caller.probe.commonJS()),
					await outcome(() => open.legacy.reader.direct()),
					await outcome(() => open.legacy.esmreader.direct()),
					await outcome(() => open.caller.probe.classMethod()),
					await outcome(() => open.caller.probe.arrayFunction()),
					await outcome(() => open.caller.probe.letFunction())
				];
				await open.shutdown();
				// A leaf calling another leaf while it loads: refused by an eager build; a lazy api materializes the
				// target and answers once it has.
				r.topLevel = await (async () => {
					try {
						const early = await slothlet({ mode, runtime, hook: { enabled: hook }, base: toplevel, silent: true });
						const value = await outcome(() => early.early.caller.read());
						await early.shutdown();
						return value;
					} catch (error) {
						return `${error.code}:${error.originalError?.code}`;
					}
				})();
				const linked = await slothlet({ mode, runtime, hook: { enabled: hook }, base: linkedBase(), silent: true, permissions });
				r.symlinkedBase = await outcome(() => linked.caller.probe.direct());
				await linked.shutdown();
				const subpath = await slothlet({
					mode,
					runtime,
					hook: { enabled: hook },
					base: new URL("./subpath/api/", import.meta.url).pathname,
					silent: true,
					permissions: { defaultPolicy: "allow", rules: [{ caller: "user.**", target: "target.**", effect: "deny" }] }
				});
				r.subpathImport = await outcome(() => subpath.user.u.direct());
				await subpath.shutdown();
				await api.slothlet.reload();
				r.afterReload = [await outcome(() => api.caller.probe.direct()), await outcome(() => api.caller.probe.allowed())];
				await api.shutdown();
				out[`${mode}/${runtime}/hook:${hook}`] = r;
			}
		}
	}
	return out;
}
