/**
 * @fileoverview A class instance whose method changes it through `this`, with a named export beside it.
 * @module api_tests/api_test_proxy_holder_walk/st/st
 */

/** Counts, in a field of its own and one level below. */
class Counter {
	constructor() {
		this.count = 1;
		this.inner = { k: 1 };
		this.bump = () => {
			this.count++;
			this.inner.k++;
			return this.count;
		};
	}
}

export default new Counter();

/** A member beside the instance. */
export const label = "counter";
