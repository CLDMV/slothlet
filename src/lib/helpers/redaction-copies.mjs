/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/redaction-copies.mjs
 *	@Date: 2026-12-23T17:03:05-08:00 (1798074185)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:03:05-08:00 (1798074185)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a serialization redaction walk keeps of the copies it made: a copy stays only where a real change
 * lies beneath it.
 * @module @cldmv/slothlet/helpers/redaction-copies
 * @internal
 *
 * @description
 * The serialization redaction walks (a node snapshot in `handlers/unified-wrapper/traps`, a `toJSON` result in
 * `handlers/unified-wrapper/values`) copy an object the moment one of its members has to go, and answer a repeat on
 * the path with the copy being made, so a cycle closes on the copy. A copy made for one member must not keep objects
 * nothing was denied in: an untouched subtree is handed back as the original, so what holds it — its `#private`
 * getters, its writes — stays the module's own, and an object the result holds at two keys stays the same object at
 * every key nothing was denied beneath. Each copy records the members that hold another copy; after the walk every
 * record is settled (a copy stays when one of its own members went, or when a copy it holds stays) and a copy that
 * stays has its members pointing at copies that did not stay put back to the originals.
 */

import { Map, MapMethods, mapValues } from "#helpers/intrinsics";

/**
 * The copy book one redaction walk keeps, handed down as the walk's `state`.
 * @returns {{byCopy: Map<object, {copy: object, base: boolean, kids: Array<{key: string, original: object, record: object}>, stays: boolean|undefined}>}} The book.
 * @package
 */
export function redactionCopies() {
	return { byCopy: new Map() };
}

/**
 * Note the copy being made of an object, the first time one of its members has to go.
 * @param {{byCopy: Map<object, object>}} walk - The walk's copy book.
 * @param {object} copy - The copy.
 * @returns {{copy: object, base: boolean, kids: Array<{key: string, original: object, record: object}>, stays: boolean|undefined}} The copy's record.
 * @package
 */
export function redactionCopyRecord(walk, copy) {
	const record = { copy, base: false, kids: [], stays: undefined };
	MapMethods.set(walk.byCopy, copy, record);
	return record;
}

/**
 * Settle the walk's copies and answer what the walk hands back: `redacted` when the copy made of the top object
 * stays, `data` when it does not.
 *
 * A copy stays when one of its own members was left out or re-held, or when a copy it holds stays — a member holding
 * a copy that stays is a member the original does not have, so the holder has to be a copy too, which is what keeps a
 * back-reference to a copied ancestor pointing at the copy. Truth starts at the members that went and spreads over
 * the copies holding them, round a cycle as well, so the propagation runs until nothing new turns true. A copy that
 * does not stay is dropped, and a copy that stays points its members at the originals of the copies that did not.
 * @param {{byCopy: Map<object, {copy: object, base: boolean, kids: Array<{key: string, original: object, record: object}>, stays: boolean|undefined}>}} walk - The walk's copy book.
 * @param {object} redacted - What the walk's top call answered.
 * @param {object} data - What the walk was handed.
 * @returns {object} `redacted` or `data`.
 * @package
 */
export function settleRedactionCopies(walk, redacted, data) {
	let spreading = true;
	while (spreading) {
		spreading = false;
		for (const record of mapValues(walk.byCopy)) {
			if (record.stays === true) continue;
			if (record.base) {
				record.stays = true;
				spreading = true;
				continue;
			}
			for (let ofKid = 0; ofKid < record.kids.length; ofKid++) {
				if (record.kids[ofKid].record?.stays === true) {
					record.stays = true;
					spreading = true;
					break;
				}
			}
		}
	}
	for (const record of mapValues(walk.byCopy)) {
		if (record.stays !== true) continue;
		for (let ofKid = 0; ofKid < record.kids.length; ofKid++) {
			const kid = record.kids[ofKid];
			if (kid.record.stays !== true) record.copy[kid.key] = kid.original;
		}
	}
	const top = MapMethods.get(walk.byCopy, redacted);
	return top !== undefined && top.stays === true ? redacted : data;
}
