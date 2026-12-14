/**
 * A plain object export that holds, two levels down, a module's own Proxy that a mount is added under.
 * @module api_test_instance_member_nodes.api.data2.data2
 */
export default { deep: { l2: new Proxy({ a: 1 }, {}) } };
