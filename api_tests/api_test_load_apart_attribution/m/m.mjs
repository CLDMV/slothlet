/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_attribution/m/m.mjs
 *	@Date: 2026-12-08T05:30:00-08:00 (1796736600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T07:38:30-08:00 (1796744310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import vm from "node:vm";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The code both compiled routes run: a read of the denied member, as the check admitted it. */
const COMPILED_BODY =
	"return (async () => { try { self.vault.secret; return 'allowed'; } catch (error) { return `${error?.code ?? 'threw'}(${error?.details?.caller ?? '-'})`; } })();";

/**
 * Read the denied member, as the check admitted it: allowed, or the refusal and the caller it named. The call of a
 * member of an unloaded node applies once the node has loaded, so its refusal arrives as the call's rejection, which
 * the `await` takes as its own.
 * @returns {Promise<string>} The outcome.
 */
async function deniedRead() {
	try {
		await self.vault.get();
		return "allowed";
	} catch (error) {
		return `${error?.code ?? "threw"}(${error?.details?.caller ?? "-"})`;
	}
}

/**
 * The identity the check used inside this module's own leaf, as the context manager resolved it: the module and path
 * of the leaf running, or the refusal the identity read gave (a call whose identity the walk resolved to no one's is
 * not this module's, whatever the denial downstream says).
 * @returns {string} The identity.
 */
export function who() {
	try {
		const me = self.slothlet.metadata.self();
		return `${me.module}:${me.path.join(".")}`;
	} catch (error) {
		return `${error?.code ?? "threw"}`;
	}
}

/**
 * A plain resumed call: `await` first, then a read through `self` — its own identity and what the read was admitted as.
 * @returns {Promise<object>} The identity and the read's outcome.
 */
export async function direct() {
	await pause(40);
	return { identity: who(), denied: await deniedRead() };
}

/**
 * Code compiled from a string, under this file's own location, that this call runs itself after its `await`.
 * @returns {Promise<object>} What the compiled code's read was admitted as.
 */
export async function compiled() {
	const fn = vm.compileFunction(COMPILED_BODY, ["self"], { filename: import.meta.url });
	await pause(40);
	return { compiledRead: await fn(self) };
}

/**
 * Code compiled from a string with no location of its own, that runs while this call is awaiting.
 * @returns {Promise<object>} What the compiled code's read was admitted as.
 */
export async function compiledAnon() {
	const fn = new Function("self", COMPILED_BODY);
	let out = null;
	Promise.resolve().then(() => {
		out = fn(self);
	});
	await pause(40);
	return { compiledAnonRead: await out };
}

/**
 * A plain synchronous call whose own body reads `self` directly.
 * @returns {Promise<string>} What the read was admitted as.
 */
export async function plain() {
	return deniedRead();
}
