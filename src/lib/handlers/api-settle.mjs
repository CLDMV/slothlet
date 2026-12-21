/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/api-settle.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:06:08-08:00 (1797818768)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Removal worked out from the ownership stack: what each key of the api holds once a module's layers are gone.
 * @module @cldmv/slothlet/handlers/api-settle
 * @internal
 *
 * @description
 * A module's removal takes its add layers and its write layers out of the {@link OwnershipManager} and then makes the live
 * tree match what the layers left give. Nothing is read from the tree to decide that and nothing is recorded beside the
 * stack: the answer for a key is {@link foldLayers} over the layers recorded at it, handed the floor and the standing
 * layers of the container above.
 */
import { foldLayers } from "#helpers/api-layers";
import {
	ArrayMethods,
	copyList,
	filterList,
	listPush,
	mapEntriesToArray,
	mapKeysToArray,
	MapMethods,
	Objects,
	Reflect,
	Set,
	String,
	setFrom,
	SetMethods,
	setToArray,
	splitText,
	StringMethods
} from "#helpers/intrinsics";

/**
 * Whether `path` is `top` or below it.
 * @param {string} path - An api path.
 * @param {string} top - The path it may be under.
 * @returns {boolean} True when `path` is `top` or under it.
 * @private
 */
function under(path, top) {
	return path === top || StringMethods.startsWith(path, `${top}.`);
}

/**
 * The api path of a key of a container.
 * @param {string} container - The container's path; `""` for the root.
 * @param {string|symbol} key - The key.
 * @returns {string} The path.
 * @private
 */
function pathOf(container, key) {
	return container === "" ? String(key) : `${container}.${String(key)}`;
}

/**
 * Settles the api after a module's layers are taken out of the record.
 *
 * @example
 * const settle = new ApiSettle(apiManager, { resolveWrapper, frameworkWrite, isCallable, reserved });
 * await settle.remove("plugin", null);
 */
export class ApiSettle {
	/**
	 * @type {object}
	 * @private
	 */
	#manager;

	/**
	 * @type {{resolveWrapper: Function, frameworkWrite: Function, isCallable: Function, reserved: Function}}
	 * @private
	 */
	#deps;

	/**
	 * Paths a settle in progress took out of the record: nothing lives there any more.
	 * @type {Set<string>}
	 * @private
	 */
	#gone = new Set();

	/**
	 * Nodes a settle in progress put in place of what held a path: members nothing records on them go.
	 * @type {Set<object>}
	 * @private
	 */
	#fresh = new Set();

	/**
	 * @param {object} manager - The api manager that owns this settle.
	 * @param {object} deps - What the wrapper layer hands out.
	 * @param {Function} deps.resolveWrapper - Maps a value to the raw wrapper behind it, or `null`.
	 * @param {Function} deps.frameworkWrite - Runs a write as the framework's own on a node.
	 * @param {Function} deps.isCallable - Whether an impl makes its node callable.
	 * @param {Function} deps.reserved - Whether a key is one the framework keeps on its nodes.
	 */
	constructor(manager, deps) {
		this.#manager = manager;
		this.#deps = deps;
	}

	/**
	 * The ownership stack.
	 * @returns {object} The ownership manager.
	 * @private
	 */
	get #own() {
		return this.#manager.slothlet.handlers.ownership;
	}

	/**
	 * Take a module's layers out of the record and make the api match what the layers left give.
	 * @param {string} moduleID - The module.
	 * @param {string|null} scope - Limit to this path and below; `null` for the whole module.
	 * @param {object} [options] - Options.
	 * @param {boolean} [options.close] - Close the module to registration; defaults to `scope === null`.
	 * @returns {Promise<number>} How many paths the module held in the scope.
	 * @example
	 * await settle.remove("plugin", null);
	 */
	async remove(moduleID, scope, { close = scope === null } = {}) {
		const own = this.#own;
		const paths = filterList(setToArray(MapMethods.get(own.moduleToPath, moduleID)), (path) => scope === null || under(path, scope));
		const touched = setFrom(paths);
		const seqs = this.#seqsOf(moduleID, scope);
		for (let ofIndex = 0, ofList = mapEntriesToArray(own.writes); ofIndex < ofList.length; ofIndex++) {
			const container = ofList[ofIndex][0];
			for (let ofKey = 0, keyList = mapEntriesToArray(ofList[ofIndex][1]); ofKey < keyList.length; ofKey++) {
				const key = keyList[ofKey][0];
				if (typeof key !== "string") continue;
				if (ArrayMethods.some(keyList[ofKey][1], (layer) => layer.writer === moduleID || SetMethods.has(seqs, layer.on)))
					SetMethods.add(touched, pathOf(container, key));
			}
		}
		const all = setToArray(touched);
		const tops = filterList(all, (path) => !ArrayMethods.some(all, (other) => other !== path && under(path, other)));
		const seen = new Set();
		const unloaded = this.#unloaded(tops, seen);
		this.#gone = new Set();
		this.#fresh = new Set();
		const note = this.#own.noteModule(moduleID);
		this.#rehome(moduleID, scope);
		// The module is gone from the record before anything is awaited, as a removal always was. A whole module is also closed
		// to registration, so the loads below, which can reach its own lazy nodes, record nothing more for it.
		this.#take(moduleID, scope);
		if (close) this.#own.markUnregistered(moduleID);
		try {
			await this.#load(tops, seen, unloaded);
		} catch (thrown) {
			// A load that throws leaves the api as it was: nothing was changed, and what the removal took out of the record goes
			// back where it was.
			this.#own.restoreModule(note);
			throw thrown;
		}
		for (let ofIndex = 0; ofIndex < tops.length; ofIndex++) this.#top(tops[ofIndex]);
		return paths.length;
	}

	/**
	 * Take the module's layers out of the record, and note the paths that held them.
	 * @param {string} moduleID - The module.
	 * @param {string|null} scope - The scope, or `null`.
	 * @returns {void}
	 * @private
	 */
	#take(moduleID, scope) {
		const dropped = this.#own.dropModule(moduleID, scope);
		for (let ofIndex = 0, ofList = dropped.adds; ofIndex < ofList.length; ofIndex++) SetMethods.add(this.#gone, ofList[ofIndex].path);
		for (let ofIndex = 0, ofList = dropped.writes; ofIndex < ofList.length; ofIndex++)
			SetMethods.add(this.#gone, pathOf(ofList[ofIndex].container, ofList[ofIndex].key));
	}

	/**
	 * The places the module's adds took in the order, within the scope.
	 * @param {string} moduleID - The module.
	 * @param {string|null} scope - The scope, or `null`.
	 * @returns {Set<number>} The `seq` of each of its add layers in the scope.
	 * @private
	 */
	#seqsOf(moduleID, scope) {
		const own = this.#own;
		const seqs = new Set();
		const owned = MapMethods.get(own.moduleToPath, moduleID);
		const list = owned === undefined ? [] : setToArray(owned);
		for (let ofIndex = 0; ofIndex < list.length; ofIndex++) {
			if (scope !== null && !under(list[ofIndex], scope)) continue;
			const stack = MapMethods.get(own.pathToModule, list[ofIndex]) ?? [];
			for (let at = 0; at < stack.length; at++) if (stack[at].moduleID === moduleID) SetMethods.add(seqs, stack[at].seq);
		}
		return seqs;
	}

	/**
	 * Hand the writes made on the values the module brought to the layer after it, or take them off with it (C2).
	 * @param {string} moduleID - The module.
	 * @param {string|null} scope - The scope, or `null`.
	 * @returns {void}
	 * @private
	 */
	#rehome(moduleID, scope) {
		const dropped = this.#own.rehome(moduleID, scope);
		for (let ofIndex = 0; ofIndex < dropped.length; ofIndex++)
			SetMethods.add(this.#gone, pathOf(dropped[ofIndex].container, dropped[ofIndex].key));
	}

	/**
	 * The lazy nodes recorded at or under the paths that have not loaded and are not in `seen` yet.
	 * @param {string[]} tops - The topmost paths.
	 * @param {Set<object>} seen - The nodes already looked at; the ones returned are added.
	 * @returns {object[]} The nodes to load.
	 * @private
	 */
	#unloaded(tops, seen) {
		const out = [];
		const stacks = mapEntriesToArray(this.#own.pathToModule);
		for (let ofIndex = 0; ofIndex < stacks.length; ofIndex++) {
			const path = stacks[ofIndex][0];
			if (!ArrayMethods.some(tops, (top) => under(path, top))) continue;
			const stack = copyList(stacks[ofIndex][1]);
			for (let at = 0; at < stack.length; at++) {
				const wrapper = this.#deps.resolveWrapper(stack[at].value) ?? stack[at].node;
				if (!wrapper || SetMethods.has(seen, wrapper)) continue;
				SetMethods.add(seen, wrapper);
				const internal = wrapper.____slothletInternal;
				if (internal.invalid || internal.mode !== "lazy" || internal.state.materialized) continue;
				listPush(out, wrapper);
			}
		}
		return out;
	}

	/**
	 * Load the lazy nodes at or under the paths, and the ones their loads bring, until nothing new turns up: a node that has
	 * not loaded has not registered its members, and they are part of what the removal changes.
	 * @param {string[]} tops - The topmost paths.
	 * @param {Set<object>} seen - The nodes already looked at.
	 * @param {object[]} first - The nodes to load first.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #load(tops, seen, first) {
		for (let todo = first; todo.length > 0; todo = this.#unloaded(tops, seen))
			for (let ofIndex = 0; ofIndex < todo.length; ofIndex++) await todo[ofIndex].___materialize();
	}

	/**
	 * Settle one topmost path: fold each level above it for the floor and the standing layers, then its own key.
	 * @param {string} top - The path.
	 * @returns {void}
	 * @private
	 */
	#top(top) {
		let since = 0;
		let standing = null;
		let at = "";
		const keys = splitText(top, ".");
		for (let index = 0; index < keys.length - 1; index++) {
			at = at === "" ? keys[index] : `${at}.${keys[index]}`;
			const { layers, fold } = this.#fold(at, since, standing);
			if (layers.length > 0) {
				since = fold.floor;
				standing = setFrom(fold.standing);
			}
		}
		const holder = this.#nodeAt(at);
		if (!holder) return;
		this.#member(holder, at, since, standing, [keys[keys.length - 1]]);
	}

	/**
	 * The raw node the api holds at a path.
	 * @param {string} path - The path; `""` for the root.
	 * @returns {object|null} The raw node (the root itself for `""`), or `null`.
	 * @private
	 */
	#nodeAt(path) {
		const api = this.#manager.slothlet.api;
		if (path === "") return api;
		const keys = splitText(path, ".");
		let node = api;
		for (let index = 0; index < keys.length; index++) {
			if (node === null || node === undefined) return null;
			const member = Objects.getOwnPropertyDescriptor(this.#deps.resolveWrapper(node) ?? node, keys[index]);
			node = member === undefined || !("value" in member) ? null : member.value;
		}
		return this.#deps.resolveWrapper(node);
	}

	/**
	 * The module's own node at a path, when it is still a node of the api.
	 * @param {object} entry - An add layer's entry.
	 * @returns {object|null} The raw node, or `null`.
	 * @private
	 */
	#nodeOf(entry) {
		const node = entry.node ?? this.#deps.resolveWrapper(entry.value);
		return node && node.____slothletInternal.invalid !== true ? node : null;
	}

	/**
	 * What an add layer brought: the node's impl, or the plain value the entry recorded.
	 * @param {object} entry - An add layer's entry.
	 * @returns {*} The content.
	 * @private
	 */
	#contentOf(entry) {
		const wrapper = this.#deps.resolveWrapper(entry.value);
		return wrapper ? wrapper.____slothletInternal.impl : entry.value;
	}

	/**
	 * The kind of what an add layer brought.
	 * @param {object} entry - An add layer's entry.
	 * @returns {string} `"function"`, `"namespace"`, `"primitive"`, `"null"` or `"nothing"`.
	 * @private
	 */
	#kindOf(entry) {
		const content = this.#contentOf(entry);
		if (this.#deps.resolveWrapper(entry.value) || (typeof content === "object" && content !== null))
			return this.#deps.isCallable(content) ? "function" : "namespace";
		if (content === null) return "null";
		if (typeof content === "function") return "function";
		return content === undefined ? "nothing" : "primitive";
	}

	/**
	 * The layers recorded at a key, add layers with the kind read from their nodes.
	 * @param {string} container - The container's path.
	 * @param {string|symbol} key - The key.
	 * @returns {object[]} The layers, oldest first.
	 * @private
	 */
	#layers(container, key) {
		const out = [];
		const layers = this.#own.layersAt(container, key);
		for (let ofIndex = 0; ofIndex < layers.length; ofIndex++) {
			const layer = layers[ofIndex];
			if (layer.write) listPush(out, layer);
			else if (layer.entry.source !== "created") listPush(out, { ...layer, kind: this.#kindOf(layer.entry) });
		}
		return out;
	}

	/**
	 * Fold the layers at a path.
	 * @param {string} path - The path.
	 * @param {number} since - The floor handed down.
	 * @param {Set<number>|null} standing - The standing layers handed down.
	 * @returns {{layers: object[], fold: object}} The layers and the fold.
	 * @private
	 */
	#fold(path, since, standing) {
		const at = StringMethods.lastIndexOf(path, ".");
		const container = at === -1 ? "" : StringMethods.slice(path, 0, at);
		const layers = this.#layers(container, StringMethods.slice(path, at + 1));
		const atMount = ArrayMethods.some(layers, (layer) => layer.entry?.mount === path);
		return { layers, fold: foldLayers(layers, since, { standing, atMount }) };
	}

	/**
	 * Make the members of one container match the record.
	 * @param {object} raw - The container's raw node.
	 * @param {string} container - Its path.
	 * @param {number} since - The floor handed down.
	 * @param {Set<number>|null} standing - The standing layers handed down.
	 * @param {Array<string|symbol>|null} only - Limit it to these keys, leaving the others where they are.
	 * @returns {void}
	 * @private
	 */
	#member(raw, container, since, standing, only) {
		const own = this.#own;
		const keys = setFrom(only ?? []);
		if (only === null) {
			const children = own.childPaths(container);
			for (let ofIndex = 0; ofIndex < children.length; ofIndex++)
				SetMethods.add(keys, StringMethods.slice(children[ofIndex], container === "" ? 0 : container.length + 1));
			const written = MapMethods.get(own.writes, container);
			if (written !== undefined) {
				const names = mapKeysToArray(written);
				for (let ofIndex = 0; ofIndex < names.length; ofIndex++) SetMethods.add(keys, names[ofIndex]);
			}
		}
		const placed = [];
		const unrecorded = [];
		const present = Reflect.ownKeys(raw);
		for (let ofIndex = 0; ofIndex < present.length; ofIndex++) {
			const key = present[ofIndex];
			if (typeof key === "string" && (StringMethods.startsWith(key, "____") || this.#deps.reserved(key))) continue;
			if (SetMethods.has(keys, key)) continue;
			if (SetMethods.has(this.#gone, pathOf(container, key))) {
				listPush(placed, { key, d: null });
				continue;
			}
			// A member nothing records on a node a settle just placed goes; on a node that stays it is kept.
			if (SetMethods.has(this.#fresh, raw)) {
				listPush(placed, { key, d: null });
				continue;
			}
			listPush(unrecorded, key);
		}
		const wanted = setToArray(keys);
		for (let ofIndex = 0; ofIndex < wanted.length; ofIndex++)
			listPush(placed, { key: wanted[ofIndex], ...this.#place(raw, container, wanted[ofIndex], since, standing) });
		const all = copyList(placed);
		for (let ofIndex = 0; ofIndex < unrecorded.length; ofIndex++)
			listPush(all, { key: unrecorded[ofIndex], d: Objects.getOwnPropertyDescriptor(raw, unrecorded[ofIndex]), seq: -1, n: 0 });
		this.#deps.frameworkWrite(raw, () => {
			if (only !== null) {
				// The container's other members keep their places; only the named key changes.
				for (let ofIndex = 0; ofIndex < placed.length; ofIndex++) {
					const item = placed[ofIndex];
					if (item.d === null) Reflect.deleteProperty(raw, item.key);
					else if (item.member !== Objects.getOwnPropertyDescriptor(raw, item.key)?.value || !Objects.hasOwn(raw, item.key))
						Objects.defineProperty(raw, item.key, item.d);
				}
				return;
			}
			for (let ofIndex = 0; ofIndex < all.length; ofIndex++)
				if (Objects.hasOwn(raw, all[ofIndex].key)) Reflect.deleteProperty(raw, all[ofIndex].key);
			ArrayMethods.sort(all, (a, b) => (a.seq ?? 0) - (b.seq ?? 0) || (a.n ?? 0) - (b.n ?? 0));
			for (let ofIndex = 0; ofIndex < all.length; ofIndex++)
				if (all[ofIndex].d) Objects.defineProperty(raw, all[ofIndex].key, all[ofIndex].d);
		});
		const internal = raw.____slothletInternal;
		if (!internal) return;
		const note = (name, key, on) => {
			if (on) SetMethods.add((internal[name] ??= new Set()), key);
			else if (internal[name]) SetMethods.delete(internal[name], key);
		};
		for (let ofIndex = 0; ofIndex < placed.length; ofIndex++) {
			const item = placed[ofIndex];
			note("userAssignedKeys", item.key, item.write === true && item.d !== null);
			note("runtimeKeys", item.key, item.write === true);
			note("readOnlyKeys", item.key, item.write === true && item.d?.writable === false);
			if (internal.writtenOn) MapMethods.delete(internal.writtenOn, item.key);
		}
	}

	/**
	 * What one key of a container holds, from its layers, and what that means for the live member.
	 * @param {object} raw - The container's raw node.
	 * @param {string} container - Its path.
	 * @param {string|symbol} key - The key.
	 * @param {number} since - The floor handed down.
	 * @param {Set<number>|null} standing - The standing layers handed down.
	 * @returns {{d: PropertyDescriptor|null, member?: *, seq?: number, n?: number, write?: boolean}} The descriptor the member
	 *   gets (`null` for no member), and the place it takes among the container's members.
	 * @private
	 */
	#place(raw, container, key, since, standing) {
		const path = pathOf(container, key);
		const layers = typeof key === "symbol" ? this.#own.layersAt(container, key) : this.#layers(container, key);
		const fold = typeof key === "symbol" ? foldLayers(layers, since, { standing }) : this.#fold(path, since, standing).fold;
		const now = Objects.getOwnPropertyDescriptor(raw, key);
		const live = now && "value" in now ? this.#deps.resolveWrapper(now.value) : null;
		this.#standing(layers, fold);
		if (fold.kind === "nothing") {
			let deleted = false;
			for (let ofIndex = 0; ofIndex < layers.length; ofIndex++)
				if (layers[ofIndex].write && layers[ofIndex].descriptor === null && layers[ofIndex].seq === fold.floor) deleted = true;
			// Nothing of its own, but another module's mount is below: a bare namespace stays.
			const children = this.#own.childPaths(path);
			let below = false;
			for (let ofIndex = 0; !deleted && !below && ofIndex < children.length; ofIndex++)
				below = this.#fold(children[ofIndex], fold.floor, null).fold.kind !== "nothing";
			if (!below || !live) return { d: null, write: deleted };
			this.#member(live, path, fold.floor, null, null);
			return { d: now, member: now.value, seq: 0, n: 0 };
		}
		if (fold.holder?.write)
			return {
				d: fold.holder.descriptor,
				member: fold.holder.descriptor.value,
				seq: fold.placed,
				n: fold.placedBy?.entry?.n ?? 0,
				write: true
			};
		const holder = (fold.holder ?? fold.owner).entry;
		const order = { seq: fold.placed, n: fold.placedBy?.entry?.n ?? holder.n ?? 0 };
		if (fold.kind === "primitive" || fold.kind === "null") {
			const value = this.#contentOf(holder);
			return { d: { __proto__: null, value, writable: false, enumerable: true, configurable: true }, member: value, ...order };
		}
		const keep = live && live.____slothletInternal.userAssigned !== true && live.____slothletInternal.invalid !== true;
		const node = keep ? live : this.#nodeOf(holder);
		// The module's own node is gone (collected, or invalidated) and no wrapper stands for it: the key keeps what it holds.
		if (!node) return { d: now ?? null, member: now?.value, seq: -1, n: 0 };
		if (!keep) SetMethods.add(this.#fresh, node);
		this.#content(node, path, fold, holder);
		this.#member(node, path, fold.floor, setFrom(fold.standing), null);
		const value = node.____slothletInternal.proxy ?? (keep ? now.value : node.___createProxy());
		return { d: { __proto__: null, value, writable: false, enumerable: true, configurable: true }, member: value, ...order };
	}

	/**
	 * Record which layers hold the key and which are hidden or lost, on their entries: permission code reads them.
	 * @param {object[]} layers - The layers at the key.
	 * @param {object} fold - Their fold.
	 * @returns {void}
	 * @private
	 */
	#standing(layers, fold) {
		for (let ofIndex = 0; ofIndex < layers.length; ofIndex++) {
			const layer = layers[ofIndex];
			if (layer.entry === undefined) continue;
			if (layer.seq < fold.floor) {
				const hider = ArrayMethods.find(layers, (other) => other.seq === fold.floor);
				layer.entry.shadowedBy = hider?.moduleID ?? "above";
				continue;
			}
			delete layer.entry.shadowedBy;
			if (fold.holder === layer || fold.call === layer) layer.entry.isMergeLoss = false;
			else if (!ArrayMethods.includes(fold.standing, layer.seq)) layer.entry.isMergeLoss = true;
		}
	}

	/**
	 * Give a node the content the fold says it holds: the function that answers the call, or the holder's own object.
	 * @param {object} node - The raw node.
	 * @param {string} path - Its path.
	 * @param {object} fold - The fold at its key.
	 * @param {object} holder - The entry of the layer that holds it.
	 * @returns {void}
	 * @private
	 */
	#content(node, path, fold, holder) {
		const internal = node.____slothletInternal;
		const own = this.#contentOf(holder);
		const call = fold.call;
		const impl = call ? (call.write ? call.descriptor.value : this.#contentOf(call.entry)) : this.#deps.isCallable(own) ? {} : own;
		if (internal.impl !== impl) {
			// What the entries of the old content recorded is kept as the content they stood for, not as the node.
			this.#own.pinLiveEntries(path, node, internal.impl, this.#deps.resolveWrapper);
			internal.impl = impl;
			internal.adoptedCallableFrom = null;
			internal.nullish = null;
			internal.state.materialized = true;
			internal.state.inFlight = false;
			if (this.#deps.isCallable(impl)) {
				internal.isCallable = internal.isCallableLocked = true;
				if (internal.proxyTraps !== null) node.___upgradeToCallableProxy();
			} else if (internal.isCallable) {
				// A node that held a function and holds none now: a proxy's callability cannot change, so it takes a shell of its kind.
				node.___downgradeToObjectProxy();
			}
		}
		const from = (call?.entry ?? holder).node?.____slothletInternal;
		if (from && from !== internal) {
			internal.moduleID = from.moduleID;
			internal.filePath = from.filePath;
			internal.sourceFolder = from.sourceFolder;
			internal.exportPath = from.exportPath;
		}
	}
}
