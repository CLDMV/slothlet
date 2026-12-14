import { self } from "@cldmv/slothlet/runtime";

/**
 * Hand out an object whose members call another module's leaf before and after awaiting.
 * @returns {object} The object.
 */
export function make() {
	return {
		before: () => self.hop.target(),
		timer: async () => {
			await new Promise((resolve) => setTimeout(resolve, 5));
			return self.hop.target();
		},
		nul: async () => {
			await null;
			return await self.hop.target();
		}
	};
}

/**
 * Hand out a function that calls another module's leaf after awaiting.
 * @returns {Function} The function.
 */
export function makeFn() {
	return async () => {
		await null;
		return await self.hop.target();
	};
}

/**
 * Hand out a class instance whose methods call another module's leaf.
 * @returns {object} The instance.
 */
export function makeInstance() {
	class H {
		before() {
			return self.hop.target();
		}
		async nul() {
			await null;
			return await self.hop.target();
		}
		get viaGetter() {
			return self.hop.target();
		}
	}
	return new H();
}
