/**
 * A plain object export that holds a module's own Proxy with a getter, whose keys list in the order the target holds them.
 * @module api_test_instance_member_nodes.api.data.data
 */
export default {
	inner: new Proxy(
		{
			str: "S",
			box: { s: "B" },
			get g() {
				return 1;
			}
		},
		{}
	)
};
