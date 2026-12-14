/**
 * A module's own Proxy as the default export, with a named export beside it.
 * @module api_test_instance_member_nodes.api.px.px
 */
export default new Proxy({ a: 1, o: { b: 2 } }, {});

export const meta = { m: 1 };
