/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/ops.mjs
 *	@Date: 2026-12-22T14:59:59-08:00 (1797980399)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:24:32-08:00 (1798032272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The operations the rows run on a module's own Proxy and on the plain twin: a member read, a read two
 * members deep, a symbol read, the tag read, `in`, and a descriptor ask (#2093).
 * @module api_test_2093_proxy_member_reads/ops
 */

/** The operations, each taking the node or the twin it runs on. */
export const OPS = {
	get_a: (n) => n.a,
	get_box_s: (n) => n.box.s,
	get_sym: (n) => typeof n[Symbol.iterator],
	get_tag: (n) => typeof n[Symbol.toStringTag],
	has: (n) => "a" in n,
	gopd: (n) => {
		const d = Object.getOwnPropertyDescriptor(n, "a");
		return d === undefined
			? "none"
			: JSON.stringify({ value: d.value, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable });
	},
	keys: (n) => Object.keys(n).join(","),
	get_reenter: (n) => n.reenter,
	gopd_box: (n) => {
		const d = Object.getOwnPropertyDescriptor(n, "box");
		return d === undefined
			? "none"
			: JSON.stringify({ value: typeof d.value, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable });
	}
};
