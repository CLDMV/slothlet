/**
 * A plain object export that holds a module's own Proxy whose ownKeys trap throws, once armed, an error that carries the
 * code a refusal carries, which is not one.
 * @module api_test_instance_member_nodes.api.thparent.thparent
 */
export default {
	x: 1,
	inner: new Proxy(
		{ a: 1 },
		{
			ownKeys(target) {
				if (globalThis.__throwyArmed) throw Object.assign(new Error("the module's own error"), { code: "PERMISSION_DENIED" });
				return Reflect.ownKeys(target);
			}
		}
	)
};
