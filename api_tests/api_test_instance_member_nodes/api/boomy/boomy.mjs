/**
 * A plain object export whose getter throws an error that carries the code a refusal carries, which is not one.
 * @module api_test_instance_member_nodes.api.boomy.boomy
 */
export default {
	x: 1,
	get boom() {
		throw Object.assign(new Error("the module's own error"), { code: "PERMISSION_DENIED" });
	}
};
