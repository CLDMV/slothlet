/**
 * @fileoverview One shape three ways: `p` holds a Proxy of the module's own, `g` is a getter answering one, and `o` is
 * the plain object. `f` is a Proxy over a function.
 * @module api_tests/api_test_proxy_holder_walk/own/own
 */

/**
 * The shape.
 * @returns {object} A string, a function and an object holding a string.
 */
const shape = () => ({
	s: "value",
	fn() {
		return 1;
	},
	inner: { t: "deep" }
});

const answered = new Proxy(shape(), {});

export default {
	p: new Proxy(shape(), {}),
	get g() {
		return answered;
	},
	o: shape(),
	f: new Proxy(function named(a, b) {
		return [a, b];
	}, {})
};
