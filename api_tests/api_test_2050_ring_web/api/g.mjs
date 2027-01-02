/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_ring_web/api/g.mjs
 *	@Date: 2026-12-27T20:54:10-08:00 (1798433650)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T22:22:24-08:00 (1798438944)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Objects that all refer to each other (#2050). `RING_CASE` says how many and how they are served: `ring<n>` as the export's own data, `tjring<n>` as what its own `toJSON` gives, `getnode<n>` as data whose getters answer an object holding a list, `getring<n>` from its own `toJSON` with getters that read a value the caller is denied. `loop<n>` and `gloop<n>` are one ring of `n` objects, without and with getters, and `twice<n>` one object at two keys.
 * @module api_test_2050_ring_web.api.g
 */
import { self } from "@cldmv/slothlet/runtime";

const [, kind, count] = /^([a-z]+)(\d+)$/.exec(process.env.RING_CASE);

const objects = Array.from({ length: Number(count) }, (_, id) => ({ id, hidden: "H" }));
for (const [i, object] of objects.entries()) for (const [j, other] of objects.entries()) if (i !== j) object[`p${j}`] = other;
const first = objects[0];

const reading = () => {
	try {
		return self.vault.key;
	} catch (error) {
		return error.code;
	}
};

if (kind === "getnode" || kind === "getring") {
	const get = kind === "getnode" ? () => ({ list: [reading()] }) : reading;
	for (const object of objects) Object.defineProperty(object, "via", { enumerable: true, configurable: true, get });
}

// `count` objects in one ring, each leading to the next: plain, or each with a getter that reads a denied value.
const circle = (getters) => {
	const nodes = Array.from({ length: Number(count) }, (_, id) => ({ id, hidden: "H" }));
	for (const [id, node] of nodes.entries()) node.next = nodes[(id + 1) % nodes.length];
	if (getters)
		for (const node of nodes)
			Object.defineProperty(node, "via", { enumerable: true, configurable: true, get: () => ({ list: [reading()] }) });
	return nodes[0];
};

const SHAPES = {
	loop: () => circle(false),
	gloop: () => circle(true),
	// The same object twice side by side, which is no ring.
	twice: () => {
		const shared = { n: { k: 1 } };
		Object.defineProperty(shared, "v", { enumerable: true, configurable: true, get: () => Number(count) });
		return { a: shared, b: shared };
	}
};

export const data = SHAPES[kind]?.() ?? (kind.startsWith("tj") || kind === "getring" ? { toJSON: () => first } : first);
