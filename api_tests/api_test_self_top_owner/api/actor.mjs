/**
 * A module that creates members at the top of `self` and on one of its own nodes, then uses them.
 * @module api_test_self_top_owner.api.actor
 */
import { self } from "@cldmv/slothlet/runtime";

const where = (place) => (place === "top" ? self : self.m.box);

/**
 * What a step answers, or the code of the error it threw.
 * @param {function(): *} step - The step.
 * @returns {*} The answer, or the error's code.
 */
const attempt = (step) => {
	try {
		return step();
	} catch (error) {
		return error?.code ?? error.constructor.name;
	}
};

/**
 * Create an accessor and an object on the top of `self` or on one of the module's own nodes.
 * @param {string} place - `top` or `node`.
 * @returns {object} What each creation answered.
 */
export function create(place) {
	const target = where(place);
	return {
		accessor: attempt(() => {
			Object.defineProperty(target, "acc", {
				get: () => 1,
				set() {
					globalThis.__selfTopSetterRuns = (globalThis.__selfTopSetterRuns ?? 0) + 1;
				},
				enumerable: true,
				configurable: true
			});
			return "ok";
		}),
		object: attempt(() => {
			target.made = { v: 1 };
			return "ok";
		})
	};
}

/**
 * Use what {@link create} made: read and write the accessor, read the object, delete the accessor.
 * @param {string} place - `top` or `node`.
 * @returns {object} What each step answered.
 */
export function use(place) {
	const target = where(place);
	globalThis.__selfTopSetterRuns = 0;
	return {
		read: attempt(() => target.acc),
		write: attempt(() => {
			target.acc = 2;
			return globalThis.__selfTopSetterRuns;
		}),
		object: attempt(() => target.made.v),
		remove: attempt(() => delete target.acc)
	};
}
