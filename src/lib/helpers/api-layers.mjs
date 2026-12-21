/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/api-layers.mjs
 *	@Date: 2026-12-20T11:06:07-08:00 (1797793567)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:06:15-08:00 (1797818775)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a key of the api holds, worked out from the ordered layers recorded at it.
 * @module @cldmv/slothlet/helpers/api-layers
 * @internal
 *
 * @description
 * Each key keeps one ordered list: the add layers each module brought (the ownership stack) and the write layers code
 * made on it. {@link foldLayers} goes through them in order and answers what the key holds; {@link decide} is the one
 * rule for a single step. Both are pure: they read the layers they are given and nothing else.
 */
import { ArrayMethods, copyList, listPush, setFrom, SetMethods } from "#helpers/intrinsics";

/**
 * The kinds of value a key can hold, or an add can bring.
 * @typedef {"nothing"|"primitive"|"null"|"namespace"|"function"} LayerKind
 */

/**
 * The kind a layer's value falls in.
 * @param {*} value - The value an add brought, or a written data value.
 * @returns {LayerKind} `"function"`, `"namespace"` (an object), `"null"`, `"primitive"`, or `"nothing"` for `undefined`.
 * @example
 * kindOfValue(() => 1); // "function"
 */
export function kindOfValue(value) {
	if (value === undefined) return "nothing";
	if (value === null) return "null";
	if (typeof value === "function") return "function";
	if (typeof value === "object") return "namespace";
	return "primitive";
}

/**
 * The kind a write's descriptor falls in: an accessor is a leaf, as a primitive is.
 * @param {PropertyDescriptor|null} descriptor - The descriptor as defined; `null` for a delete.
 * @returns {LayerKind} The kind, `"nothing"` for a delete.
 * @example
 * kindOfDescriptor({ value: 5 }); // "primitive"
 */
export function kindOfDescriptor(descriptor) {
	if (descriptor === null || descriptor === undefined) return "nothing";
	if (!("value" in descriptor)) return "primitive";
	return kindOfValue(descriptor.value);
}

/**
 * The outcome of one layer meeting what the key holds.
 * @typedef {object} Decision
 * @property {boolean} takes - The layer's value is the key's now (it becomes the holder).
 * @property {boolean} joins - The layer's members join the held node, which stays the node.
 * @property {boolean} replaces - Everything held before is hidden: members from earlier layers go (the floor moves).
 * @property {"held"|"incoming"|"none"} call - Whose function answers the call after this step.
 */

/**
 * Whether a held kind is a leaf: a function or a primitive member.
 * @param {LayerKind} kind - The kind.
 * @returns {boolean} True for a function, a primitive or `null`.
 * @private
 */
function isLeaf(kind) {
	return kind === "function" || kind === "primitive" || kind === "null";
}

/**
 * The one rule for a single step: what happens when `incoming` meets what the key holds.
 * @param {LayerKind} held - What the key holds (`"nothing"` when empty).
 * @param {{ kind: LayerKind, mode: string, members?: boolean }} incoming - The layer. `mode` is `"merge"`,
 *   `"merge-replace"`, `"replace"`, `"write"` or `"delete"`; `members` says whether a function brings members of its own.
 * @param {boolean} [atMount=false] - Whether the key is the add's own mount point.
 * @returns {Decision} What the step does.
 * @example
 * decide("namespace", { kind: "function", mode: "merge" }); // { takes: false, joins: true, replaces: false, call: "incoming" }
 */
export function decide(held, incoming, atMount = false) {
	const { kind, mode } = incoming;
	const heldCall = held === "function" ? "held" : "none";
	const take = (replaces, call) => ({ takes: true, joins: false, replaces, call });
	const lose = () => ({ takes: false, joins: false, replaces: false, call: heldCall });
	const join = (call) => ({ takes: false, joins: true, replaces: false, call });
	if (mode === "delete") return { takes: false, joins: false, replaces: true, call: "none" };
	if (mode === "write") return take(true, kind === "function" ? "incoming" : "none");
	if (mode === "replace") return take(true, kind === "function" ? "incoming" : "none");
	// Only a key holding nothing is empty: `null` held keeps its place against a merge, as an add leaves it.
	const empty = held === "nothing";
	if (empty) return take(false, kind === "function" ? "incoming" : "none");
	if (mode === "merge") {
		// A function holds its place: it keeps the call and the incoming node's members merge onto it.
		if (held === "function") return kind === "function" || kind === "namespace" ? join("held") : lose();
		// A primitive holds its place against a namespace; a function merged onto it takes the place, as an add does.
		if (isLeaf(held)) return held === "primitive" && kind === "function" ? take(false, "incoming") : lose();
		// A namespace held.
		if (kind === "namespace") return join("none");
		if (kind === "function") return join("incoming");
		return lose();
	}
	// merge-replace
	if (isLeaf(held) && held !== "function") {
		// A primitive is replaced; at the mount point itself it stays, as on `next`, until a primitive is replaced there too.
		return atMount ? lose() : take(true, kind === "function" ? "incoming" : "none");
	}
	if (held === "function") {
		if (kind === "namespace") return join("held");
		if (kind === "function") {
			// With members the new function takes the call and the members merge. Without, it replaces the node, except at
			// the mount point itself, where the members stay.
			if (incoming.members === true || atMount) return { takes: true, joins: true, replaces: false, call: "incoming" };
			return take(true, "incoming");
		}
		return take(true, "none");
	}
	// A namespace held.
	if (kind === "namespace") return join("none");
	if (kind === "function") return join("incoming");
	return take(true, "none");
}

/**
 * @typedef {object} FoldResult
 * @property {LayerKind} kind - What the key holds.
 * @property {object|null} holder - The layer whose value this is now; a write made now is made `on` its `seq`.
 * @property {object|null} call - The layer whose function answers the call.
 * @property {number} floor - The `seq` of the last layer that replaced everything; members from before it are hidden.
 * @property {number[]} standing - The `seq` of every add layer whose value is part of the key now.
 * @property {object|null} owner - The holder for a function or data; the last layer that took part for a namespace.
 * @property {object|null} value - The write layer whose data stands, or `null`.
 * @property {number} placed - The `seq` of the layer that last placed the key; the key order follows it.
 * @property {object|null} placedBy - The layer that last placed the key; of two keys placed by one add, its `n` orders them.
 * @property {object[]} layers - The layers that took part, in order.
 */

/**
 * Work out what a key holds from the layers recorded at it.
 * @param {object[]} layers - Add layers (`{ seq, mode, kind, members? }`) and write layers (`{ seq, write: true, on,
 *   descriptor }`) of one key.
 * @param {number} [since=0] - The floor handed down by the parent: layers placed before it are hidden.
 * @param {object} [options] - Options.
 * @param {boolean} [options.atMount=false] - Whether the key is an add's own mount point, for a layer that does not say (a layer
 *   from the ownership stack carries its own `atMount`).
 * @param {Set<number>|null} [options.standing=null] - The `seq` of the container's layers whose value stands; a write made
 *   `on` any other layer is hidden. `null` hides nothing.
 * @returns {FoldResult} What the key holds.
 * @example
 * foldLayers([{ seq: 0, mode: "base", kind: "function" }, { seq: 1, mode: "replace", kind: "namespace" }]).kind; // "namespace"
 */
export function foldLayers(layers, since = 0, { atMount = false, standing = null } = {}) {
	const ordered = ArrayMethods.sort(copyList(layers), (a, b) => a.seq - b.seq);
	const state = {
		kind: "nothing",
		holder: null,
		call: null,
		floor: since,
		standing: [],
		owner: null,
		value: null,
		placed: -1,
		placedBy: null,
		layers: []
	};
	for (let ofIndex = 0, ofList = ordered; ofIndex < ofList.length; ofIndex++) {
		const layer = ofList[ofIndex];
		if (layer.seq < since) continue;
		const isWrite = layer.write === true;
		if (isWrite && standing !== null && layer.on !== undefined && layer.on !== null && !SetMethods.has(standing, layer.on)) continue;
		const incomingKind = isWrite ? kindOfDescriptor(layer.descriptor) : layer.kind;
		const mode = isWrite ? (layer.descriptor === null ? "delete" : "write") : layer.mode === "base" ? "replace" : layer.mode;
		// A merging add leaves a member code wrote alone: the write holds its place against a function merged onto it.
		if (mode === "merge" && !isWrite && state.holder?.write === true && state.kind === "primitive") continue;
		const decision = decide(state.kind, { kind: incomingKind, mode, members: layer.members }, layer.atMount ?? atMount);
		if (mode === "delete") {
			state.kind = "nothing";
			state.holder = null;
			state.call = null;
			state.floor = layer.seq;
			state.standing = [];
			state.owner = null;
			state.value = null;
			state.placed = layer.seq;
			state.placedBy = layer;
			state.layers = [];
			continue;
		}
		// A layer that lost stays on record and takes no part.
		if (!decision.takes && !decision.joins) continue;
		if (decision.replaces) {
			state.floor = layer.seq;
			state.standing = [];
			state.layers = [];
			state.value = null;
		}
		if (decision.takes) {
			// A value put over another keeps the key's place; a key that was empty, or one a merge-replace leaf took without
			// joining, takes the place of the layer that put it there.
			const moves = state.kind === "nothing" || (mode === "merge-replace" && !decision.joins);
			state.kind = incomingKind;
			state.holder = layer;
			if (moves) {
				state.placed = layer.seq;
				state.placedBy = layer;
			}
		} else if (decision.call === "incoming") {
			// A function arriving at a namespace makes it callable.
			state.kind = "function";
		}
		if (decision.call === "incoming") state.call = layer;
		else if (decision.call === "none") state.call = null;
		state.value = isWrite && decision.takes ? layer : state.value;
		listPush(state.standing, layer.seq);
		listPush(state.layers, layer);
		// A function merged onto a namespace answers the call: it is the owner, as the tree's own owner is.
		state.owner = state.kind === "namespace" || (decision.joins && decision.call === "incoming") ? layer : (state.holder ?? layer);
	}
	return state;
}

/**
 * The set of the `seq` a fold says stand, for the layers one level below to hide writes made on what does not.
 * @param {FoldResult} fold - A fold.
 * @returns {Set<number>} The `seq` of the layers whose value is part of the key.
 * @example
 * standingOf(foldLayers([{ seq: 1, mode: "merge", kind: "namespace" }])); // Set { 1 }
 */
export function standingOf(fold) {
	return setFrom(fold.standing);
}
