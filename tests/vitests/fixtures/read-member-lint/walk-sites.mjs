/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/read-member-lint/walk-sites.mjs
 *	@Date: 2026-12-09T07:39:49-08:00 (1796830789)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:58-08:00 (1796831338)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Frozen copy of the four places where the lazy waiting layer walks a chain of members with plain member
 * reads, as they stood when the walk was written with `readOnBehalf` and a helper around it. The file is only parsed
 * (never run) by the lint rule's test, which expects every tagged line to be reported. Each site keeps the binding
 * context the rule follows: the layer's `wrapper` alias and the walk variable, the helper's first parameter, and the
 * result of `readOnBehalf`. The tags give each site's line in the file it was taken from.
 *
 * @module tests/vitests/fixtures/read-member-lint/walk-sites
 */

export class Layer {
	/**
	 * The walk.
	 * @param {string[]} propChain - The chain of members.
	 * @param {function(*, function(): *): *} readOnBehalf - Run a read for a reader.
	 * @param {*} readGateCaller - The reader.
	 * @param {function(object, string): boolean} hasOwn - An own-member check.
	 * @returns {*} What the walk found.
	 */
	walk(propChain, readOnBehalf, readGateCaller, hasOwn) {
		const wrapper = this;
		let current = wrapper; // binding context for the walk: waiting.mjs:1016
		const __descendRest = (startValue, nextIndex) => {
			let descended = startValue;
			for (let __di = nextIndex; __di < propChain.length; __di++) {
				if (descended === null || descended === undefined) return undefined;
				descended = descended[propChain[__di]]; // waiting.mjs:1031
			}
			return descended;
		};
		for (let __chainIndex = 0; __chainIndex < propChain.length; __chainIndex++) {
			const chainProp = propChain[__chainIndex];
			if (current.____slothletInternal.impl) {
				let result = readOnBehalf(readGateCaller ?? null, () => {
					const read = current.___readImplMember(chainProp);
					return read;
				});
				for (let i = __chainIndex + 1; i < propChain.length; i++) {
					if (result === null || result === undefined) return undefined;
					result = result[propChain[i]]; // waiting.mjs:1056
				}
				return result;
			}
			if (hasOwn(current, chainProp)) {
				const child = readOnBehalf(readGateCaller ?? null, () => current[chainProp]); // waiting.mjs:1065
				if (__chainIndex < propChain.length - 1) return __descendRest(child, __chainIndex + 1);
				return child;
			}
			const implValue = current.____slothletInternal.impl
				? readOnBehalf(readGateCaller ?? null, () => current.____slothletInternal.impl[chainProp]) // waiting.mjs:1095
				: undefined;
			if (implValue === undefined) return undefined;
			current = implValue;
		}
		return current;
	}
}
