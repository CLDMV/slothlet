/**
 * A plain object export that holds a module's own Proxy over a target the module changes through a control member.
 * @module api_test_instance_member_nodes.api.pd.pd
 */
const target = { a: 1, o: { k: 1 } };

export default {
	deep: { l2: new Proxy(target, {}) },
	ctl: {
		/**
		 * Remove a member from the Proxy's target.
		 * @param {string} key - The member's name.
		 * @returns {void}
		 */
		drop(key) {
			delete target[key];
		}
	}
};
