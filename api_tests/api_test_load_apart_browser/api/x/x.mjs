/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_browser/api/x/x.mjs
 *	@Date: 2026-12-08T10:28:03-08:00 (1796754483)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T10:35:52-08:00 (1796754952)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Tell the test this call has run to its own `await`, from where it is suspended until its timer settles.
 * @returns {void}
 */
const suspended = () => globalThis[Symbol.for("slothlet.test.apart.suspended")]?.();

/**
 * The identity the check used inside this module's own leaf, as the context manager resolved it: the module and path
 * of the leaf running, or the refusal the identity read gave.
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
 * Read the vault's member, as the check admitted it: allowed, or the refusal and the caller it named.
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
 * A plain resumed call: `await` first, then a read of the vault through `self` — its own identity and what the read
 * was admitted as.
 * @returns {Promise<object>} The identity and the read's outcome.
 */
export async function direct() {
	suspended();
	await pause(60);
	return { identity: who(), denied: await deniedRead() };
}

/**
 * A read the leaf schedules on a promise job while its call is suspended on its own `await`: the job's frames carry no
 * async mark, so the stack reads them as the job's synchronous part. Its own identity and what the read was admitted as.
 * @returns {Promise<object>} The identity and the read's outcome inside the promise job.
 */
export async function micro() {
	let out = null;
	setTimeout(() => {
		// The timer only delays the job: the read itself runs in a promise job, which no scheduler patch carries.
		Promise.resolve().then(async () => {
			out = { identity: who(), denied: await deniedRead() };
		});
	}, 60);
	suspended();
	await pause(120);
	return out;
}
