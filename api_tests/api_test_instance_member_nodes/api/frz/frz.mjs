/**
 * A frozen object export that holds a field and a module's own Proxy.
 * @module api_test_instance_member_nodes.api.frz.frz
 */
export default Object.freeze({ s: 1, o: new Proxy({ t: 2 }, {}) });
