/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_js_parity/api/reader.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T02:04:55-08:00 (1796551495)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that reads the class on the class's prototype, constructs it, reads the closed prototype's
 * extensibility, and defines on the framework's namespace, through `self` (#974).
 * @module api_tests/api_test_run_view_js_parity/api/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * A read that answers the error's constructor name and message instead of throwing, so a `TypeError` a Proxy
 * invariant throws is seen rather than swallowed.
 * @param {function(): *} read - The read.
 * @returns {*} What it read, or the error's constructor name and message.
 */
function attempt(read) {
	try {
		return read();
	} catch (error) {
		return "THREW " + error.constructor.name + ": " + error.message;
	}
}

/**
 * A read that answers what it read, or `{ threw: <the error's code> }` when it throws, so the refusal the read
 * meets is seen by its code.
 * @param {function(): *} read - The read.
 * @returns {*} What it read, or `{ threw }` with the error's code.
 */
function attemptCode(read) {
	try {
		return read();
	} catch (error) {
		return { threw: error.code };
	}
}

/**
 * Construct the class the `k` file's class holds on its prototype, through the run's view of it, and read the answers
 * plain JS gives: whether the instance is `instanceof` the view it was made through, what its own members and the
 * prototype's method answer, and whether a member it takes stays.
 * @param {string} name - The name the instance is made with.
 * @returns {object} The answers.
 */
export function constructInner(name) {
	const inner = self.k.K.prototype.Inner;
	return {
		instanceof: attempt(() => new inner(name) instanceof inner),
		greet: attempt(() => new inner(name).greet()),
		name: attempt(() => new inner(name).name),
		ownMember: attempt(() => {
			const made = new inner(name);
			made.extra = 1;
			return made.extra;
		})
	};
}

/**
 * What the run's view of the `k` file's class's prototype answers about its extensibility, with the class on it
 * still read.
 * @returns {object} The answers.
 */
export function prototypeReads() {
	const prototype = self.k.K.prototype;
	return {
		isExtensible: attempt(() => Object.isExtensible(prototype)),
		inner: attempt(() => typeof prototype.Inner)
	};
}

/**
 * What the run's views of the built-ins the `k` file's class's prototype holds answer, read after a closings read: the
 * array's brand calls (`join`, `toString`) through its view, and the `Map`'s and `Date`'s members through theirs. The
 * closings read (`Object.isFrozen`) is made first, as any read of the closings does, and wakes the array's view to the
 * closings the value stands closed by; what that read itself answers is the view's own, and is not read here. A brand
 * call that throws answers the error's constructor name and message, so a refused one is seen.
 * @returns {object} The answers.
 */
export function brandReads() {
	const list = self.k.K.prototype.list;
	const map = self.k.K.prototype.map;
	const date = self.k.K.prototype.date;
	Object.isFrozen(list);
	return {
		join: attempt(() => Array.prototype.join.call(list, "-")),
		toString: attempt(() => Object.prototype.toString.call(list)),
		get: attempt(() => Map.prototype.get.call(map, "a")),
		time: attempt(() => date.getTime())
	};
}

/**
 * Define a non-configurable member on the run's view of the framework's namespace, the way `Object.defineProperty`
 * and `Reflect.defineProperty` make one, and read what each answered and what the members hold.
 * @param {string} tag - The members' name suffix, so each call defines its own.
 * @returns {object} The answers.
 */
export function defineNamespace(tag) {
	const objectDefine = attemptCode(() => {
		const returned = Object.defineProperty(self.slothlet, "x" + tag, { value: 1, configurable: false });
		return { returnedSelf: returned === self.slothlet, read: self.slothlet["x" + tag] };
	});
	return {
		objectDefine,
		reflectDefine: attemptCode(() => Reflect.defineProperty(self.slothlet, "y" + tag, { value: 2, configurable: false }))
	};
}

/**
 * Keep the run's view of the framework's namespace, for {@link defineOnKept}: a definition made on it once the run has
 * a tree of its own, on the view it was handed before.
 * @returns {object} The view.
 */
export function keepNamespace() {
	return self.slothlet;
}

/**
 * Read a member of the framework's namespace, through the run's view of it.
 * @param {string} name - The member's name.
 * @returns {*} What it holds, or the error's constructor name and message.
 */
export function readNamespace(name) {
	return attempt(() => self.slothlet[name]);
}

/**
 * Define a non-configurable member on a view of the framework's namespace a run kept, through it as it is now.
 * @param {object} namespace - The kept view.
 * @param {string} tag - The members' name suffix.
 * @returns {object} The answers.
 */
export function defineOnKept(namespace, tag) {
	const objectDefine = attemptCode(() => {
		const returned = Object.defineProperty(namespace, "z" + tag, { value: 1, configurable: false });
		return { returnedSelf: returned === namespace, read: namespace["z" + tag] };
	});
	return {
		objectDefine,
		reflectDefine: attemptCode(() => Reflect.defineProperty(namespace, "w" + tag, { value: 2, configurable: false }))
	};
}

/**
 * Delete the non-configurable member {@link defineOnKept} made, through the kept view, and read what the member holds
 * after: a member the run holds non-configurably is not deleted, and keeps what it held.
 * @param {object} namespace - The kept view.
 * @param {string} tag - The members' name suffix.
 * @returns {object} The answers.
 */
export function deleteOnKept(namespace, tag) {
	return {
		deleted: attemptCode(() => Reflect.deleteProperty(namespace, "z" + tag)),
		read: attemptCode(() => namespace["z" + tag])
	};
}
