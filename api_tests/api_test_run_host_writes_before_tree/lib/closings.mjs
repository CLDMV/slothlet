/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_writes_before_tree/lib/closings.mjs
 *	@Date: 2026-12-01T10:52:53-08:00 (1796151173)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:07:34-08:00 (1796152054)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The closings of `data.cfg.nested` module code makes, and what is read of them, through a root it is
 * handed (`self`, or the host's `api`). This file is strict, so a write a closed object refuses throws as in strict code.
 */

/**
 * Whether a change throws the TypeError a change to a closed object throws in strict code.
 * @param {function(): *} make - The change.
 * @returns {boolean} True when it threw that.
 */
function refused(make) {
	try {
		make();
		return false;
	} catch (error) {
		if (error instanceof TypeError) return true;
		throw error;
	}
}

/**
 * The node closed.
 * @param {object} root - The root read through.
 * @returns {object} The node.
 */
const nested = (root) => root.data.cfg.nested;

/** Each closing, by name. */
export const CLOSE = {
	preventExtensions: (root) => Object.preventExtensions(nested(root)),
	seal: (root) => Object.seal(nested(root)),
	freeze: (root) => Object.freeze(nested(root)),
	preventExtensionsWrite: (root) => Object.preventExtensions(nested(root)),
	sealWrite: (root) => Object.seal(nested(root)),
	freezeWrite: (root) => Object.freeze(nested(root))
};

/** What is read of each closing, by name: a `…Write` read tries a write the closing refuses, and reads the node after it. */
export const READ = {
	preventExtensions: (root) => Object.isExtensible(nested(root)),
	seal: (root) => Object.isSealed(nested(root)),
	freeze: (root) => Object.isFrozen(nested(root)),
	preventExtensionsWrite: (root) => [refused(() => (nested(root).added = 1)), "added" in nested(root)],
	sealWrite: (root) => [refused(() => delete nested(root).a), "a" in nested(root)],
	freezeWrite: (root) => [refused(() => (nested(root).a = 9)), nested(root).a]
};
