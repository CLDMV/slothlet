/**
 * A plain object export that holds a module's own Proxy over a function beside a plain member.
 * @module api_test_instance_member_nodes.api.parent.parent
 */
export default {
	callp: new Proxy(function callp() {}, {}),
	plain: 1
};
