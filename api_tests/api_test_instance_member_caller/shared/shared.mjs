/**
 * @fileoverview A class instance exported beside a function default, whose members are written alike.
 * @module api_tests/api_test_instance_member_caller/shared/shared
 */
import { self } from "@cldmv/slothlet/runtime";

/** An instance holding two objects of the same functions, so the source holds each function's text twice. */
class Asker {
	/** Makes the objects. */
	constructor() {
		this.box = {
			ask: () => self.target(),
			within: () => [1].map(() => self.target())[0],
			later: async () => {
				await null;
				return self.target();
			}
		};
		this.twin = {
			ask: () => self.target(),
			within: () => [1].map(() => self.target())[0],
			later: async () => {
				await null;
				return self.target();
			}
		};
	}
	/** @returns {string} The caller the target names. */
	ask() {
		return self.target();
	}
}

export default function shared() {
	return self.target();
}

export const one = new Asker();
