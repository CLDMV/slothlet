/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_twin/base/store.mjs
 *	@Date: 2026-12-12T14:19:11-08:00 (1797113951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:19:11-08:00 (1797113951)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Getters and their data twins: each getter answers an object whose shape equals the object a plain
 * member holds, so every rule below the getter can be compared with the same rule below the member.
 */

/**
 * The shape both sides hold.
 * @returns {object} A fresh object.
 */
const make = () => ({
	s: "s",
	n: 1,
	fn() {
		return "fn";
	},
	sub: {
		x: "x",
		deep: { y: "y" },
		fn2() {
			return "fn2";
		}
	}
});

/**
 * The shape, frozen at every level.
 * @returns {object} A fresh frozen object.
 */
const makeFrozen = () => {
	const value = make();
	Object.freeze(value.sub.deep);
	Object.freeze(value.sub);
	return Object.freeze(value);
};

/**
 * A list of objects.
 * @returns {Array<object>} A fresh list.
 */
const makeList = () => [
	{
		name: "a",
		fn() {
			return "a!";
		}
	},
	{
		name: "b",
		fn() {
			return "b!";
		}
	},
	{
		name: "c",
		fn() {
			return "c!";
		}
	}
];

/**
 * An object holding a getter of its own.
 * @returns {object} A fresh object.
 */
const makeNested = () => ({
	s: "s",
	get inner() {
		return {
			k: "k",
			fn() {
				return "fn";
			},
			sub: { z: "z" }
		};
	}
});

/**
 * A list with a getter for its first element.
 * @param {string} [key] - The counter the getter bumps; none for the plain twin.
 * @returns {Array<object>} A fresh list.
 */
const makeAccessorList = (key) => {
	const list = [{ name: "zero" }, { name: "one" }, { name: "two" }];
	if (key !== undefined) {
		Object.defineProperty(list, 0, {
			enumerable: true,
			configurable: true,
			get() {
				runs[key] += 1;
				return { name: "zero" };
			}
		});
	}
	return list;
};

const runs = { g: 0, gf: 0, gl: 0, gn: 0, gd: 0, arrg: 0 };
const answer = make();
const answerFrozen = makeFrozen();
const answerList = makeList();
const answerNested = makeNested();

export default {
	runs,
	get g() {
		runs.g += 1;
		return answer;
	},
	t: make(),
	get gf() {
		runs.gf += 1;
		return answerFrozen;
	},
	tf: makeFrozen(),
	get gl() {
		runs.gl += 1;
		return answerList;
	},
	tl: makeList(),
	get gn() {
		runs.gn += 1;
		return answerNested;
	},
	tn: makeNested(),
	get gd() {
		runs.gd += 1;
		return 7;
	},
	td: 7,
	arrg: makeAccessorList("arrg"),
	arrt: makeAccessorList()
};
