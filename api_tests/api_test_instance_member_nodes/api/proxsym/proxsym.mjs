/**
 * The module's own Proxy over an object that holds a symbol-keyed member beside a string-keyed one.
 * @module api_test_instance_member_nodes.api.proxsym.proxsym
 */

const target = { str: "S" };
target[Symbol.for("slothlet.test.instance-member-nodes.key")] = { s: "SECRET" };

export default new Proxy(target, {});
