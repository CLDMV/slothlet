/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/scenario.mjs
 *	@Date: 2026-10-17T21:35:24-07:00 (1792298124)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:51-07:00 (1792304211)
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
		{ caller: "legacy.esmreader.**", target: "callee.store.readKey", effect: "deny" },
		{ caller: "plugins.a.**", target: "plugins.b.secret", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.client.**", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.steps.**", effect: "deny" },
		{ caller: "caller.**", target: "callee.ops.handler", effect: "deny" },
		{ caller: "cycle.first.**", target: "cycle.second.guarded", effect: "deny" }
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
				r.cycle = [await outcome(() => api.cycle.first.denied()), await outcome(() => api.cycle.first.allowed())];
				r.selfLeaf = await outcome(() => api.callee.ops.hasSelf());
				r.siblingDirect = await outcome(() => api.callee.peek.direct());
				r.siblingAllowed = await outcome(() => api.callee.peek.allowed());
				r.cjsSiblingDirect = await outcome(() => api.legacy.reader.direct());
				r.cjsSiblingAllowed = await outcome(() => api.legacy.reader.allowed());
				r.cjsRequiresEsm = await outcome(() => api.legacy.esmreader.direct());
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
				await api.slothlet.reload();
				r.afterReload = [await outcome(() => api.caller.probe.direct()), await outcome(() => api.caller.probe.allowed())];
				await api.shutdown();
				out[`${mode}/${runtime}/hook:${hook}`] = r;
			}
		}
	}
	return out;
}
