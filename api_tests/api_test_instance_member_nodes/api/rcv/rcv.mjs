/**
 * An object export with a getter that reads a field of its receiver.
 * @module api_test_instance_member_nodes.api.rcv.rcv
 */
export default {
	x: 1,
	get g() {
		return this.x;
	}
};
