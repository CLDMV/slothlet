/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_attribution_browser/api/x/x.mjs
 *	@Date: 2026-12-12T06:51:24-08:00 (1797087084)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T06:51:24-08:00 (1797087084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The module and path the runtime says this leaf is, or the code it refused with.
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
 * Read the vault's member: allowed, or the refusal and the caller it named.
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
 * Wait, then read the vault: its own identity and what the read was admitted as.
 * @returns {Promise<{identity: string, denied: string}>} The identity and the outcome.
 */
export async function late() {
	await pause(30);
	return { identity: who(), denied: await deniedRead() };
}

/**
 * Wait, start the load of `y` by a read, then read the vault.
 * @returns {Promise<{identity: string, denied: string}>} The identity and the outcome.
 */
export async function ownLoad() {
	await pause(5);
	try {
		String(self.y.value);
	} catch {
		// a refused read starts nothing
	}
	return { identity: who(), denied: await deniedRead() };
}
