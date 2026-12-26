/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/typed-array.mjs
 *	@Date: 2026-11-30T21:11:59-08:00 (1796101919)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:53-08:00 (1797751433)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	/** %TypedArray%.prototype — every own method wrapped except toString (generic: it is Array.prototype.toString); getters read, [Symbol.toStringTag] classifier. */
	{
		host: "%TypedArray%.prototype",
		wrap: {
			entries: "read",
			keys: "read",
			values: "read",
			at: "read",
			copyWithin: "write",
			every: "read",
			fill: "write",
			filter: "read",
			find: "read",
			findIndex: "read",
			findLast: "read",
			findLastIndex: "read",
			forEach: "read",
			includes: "read",
			indexOf: "read",
			join: "read",
			lastIndexOf: "read",
			map: "read",
			reverse: "write",
			reduce: "read",
			reduceRight: "read",
			set: "write",
			slice: "read",
			some: "read",
			sort: "write",
			subarray: "read",
			toReversed: "read",
			toSorted: "read",
			with: "read",
			toLocaleString: "read",
			"Symbol.iterator": "read"
		},
		getters: {
			buffer: "read",
			byteLength: "read",
			byteOffset: "read",
			length: "read",
			// answers-classified: returns without consulting the receiver, wrapped as a classifier
			"Symbol.toStringTag": "classifier"
		},
		// The argument a member calls back (a predicate, a mapper, a reducer, a comparator).
		callbacks: {
			every: 0,
			filter: 0,
			find: 0,
			findIndex: 0,
			findLast: 0,
			findLastIndex: 0,
			forEach: 0,
			map: 0,
			reduce: 0,
			reduceRight: 0,
			some: 0,
			sort: 0,
			toSorted: 0
		},
		// generic-throws(get:join): it is Array.prototype.toString and reads the receiver's join through its traps
		generic: ["toString"]
	},
	/** Uint8Array.prototype — base64/hex codecs wrapped (set* mutate the receiver); BYTES_PER_ELEMENT is a data member. */
	{
		host: "Uint8Array.prototype",
		wrap: {
			toBase64: "read",
			setFromBase64: "write",
			toHex: "read",
			setFromHex: "write"
		},
		getters: {},
		// data member, left unwrapped
		generic: ["BYTES_PER_ELEMENT"]
	}
];
