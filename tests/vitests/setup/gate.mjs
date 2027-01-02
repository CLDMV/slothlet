/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/gate.mjs
 *	@Date: 2026-12-29T13:30:06-08:00 (1798579806)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:06-08:00 (1798825386)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One-shot gates for suites that hold a step open until another has observed it.
 * @module tests/vitests/setup/gate
 */

/**
 * A gate a test opens once: the promise waits until the release is called.
 * @returns {{promise: Promise<void>, release: () => void}} The waiting promise and its release.
 */
export function gate() {
	let release;
	const promise = new Promise((resolve) => {
		release = resolve;
	});
	return { promise, release };
}

/**
 * A gate a test opens once, as a pair: the promise first, its release second.
 * @returns {[Promise<void>, () => void]} The waiting promise and its release.
 */
export function gatePair() {
	let release;
	const promise = new Promise((resolve) => (release = resolve));
	return [promise, release];
}
