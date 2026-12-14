/**
 * The module's own Proxy over an object whose conversion and iteration are its own symbol methods.
 * @module api_test_instance_member_nodes.api.proxprim.proxprim
 */

const target = {
	[Symbol.toPrimitive](hint) {
		return hint === "number" ? 42 : "prim";
	},
	*[Symbol.iterator]() {
		yield 1;
		yield 2;
	}
};

export default new Proxy(target, {});
