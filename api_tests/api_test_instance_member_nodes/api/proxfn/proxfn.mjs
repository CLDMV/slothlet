/**
 * The module's own Proxy over a function that holds members of its own.
 * @module api_test_instance_member_nodes.api.proxfn.proxfn
 */

const target = function () {
	return "called";
};
target.str = "S";
target.box = { s: "SECRET" };

export default new Proxy(target, {});
