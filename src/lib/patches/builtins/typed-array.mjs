/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/typed-array.mjs
 *	@Date: 2026-11-30T21:11:59-08:00 (1796101919)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:49:47-08:00 (1796104187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Objects } from "#helpers/intrinsics";
export default Objects.freeze([
	/** %TypedArray%.prototype — every own method wrapped except toString (generic: it is Array.prototype.toString); getters read, [Symbol.toStringTag] classifier. */
	Objects.freeze({
		host: "%TypedArray%.prototype",
		wrap: Objects.freeze({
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
			"[Symbol.iterator]": "read"
		}),
		getters: Objects.freeze({
			buffer: "read",
			byteLength: "read",
			byteOffset: "read",
			length: "read",
			// answers-classified: returns without consulting the receiver, wrapped as a classifier
			"[Symbol.toStringTag]": "classifier"
		}),
		// generic-throws(get:join): it is Array.prototype.toString and reads the receiver's join through its traps
		generic: Objects.freeze(["toString"])
	}),
	/** Uint8Array.prototype — base64/hex codecs wrapped (set* mutate the receiver); BYTES_PER_ELEMENT is a data member. */
	Objects.freeze({
		host: "Uint8Array.prototype",
		wrap: Objects.freeze({
			toBase64: "read",
			setFromBase64: "write",
			toHex: "read",
			setFromHex: "write"
		}),
		getters: Objects.freeze({}),
		// data member, left unwrapped
		generic: Objects.freeze(["BYTES_PER_ELEMENT"])
	})
]);
