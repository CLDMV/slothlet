/**
 * A plain object export that holds a module's own Proxy as a member, whose traps count their runs.
 * @module api_test_instance_member_nodes.api.outer.outer
 */

globalThis.__outerProxyRuns = 0;

const count = () => {
	globalThis.__outerProxyRuns += 1;
};

const inner = new Proxy(
	{ str: "S", box: { s: "B" } },
	{
		get(target, prop, receiver) {
			count();
			return Reflect.get(target, prop, receiver);
		},
		has(target, prop) {
			count();
			return Reflect.has(target, prop);
		},
		ownKeys(target) {
			count();
			return Reflect.ownKeys(target);
		},
		getOwnPropertyDescriptor(target, prop) {
			count();
			return Reflect.getOwnPropertyDescriptor(target, prop);
		}
	}
);

export default { inner, plain: 1 };
