/**
 * Record that an instance may close api structure. Called once, when the instance is created with the option on.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @package
 */
export function allowStructureClose(slothlet: object): void;
/**
 * Whether an instance refuses closing its structure.
 * @param {object} slothlet - The instance.
 * @returns {boolean} False only for an instance created with the option on.
 * @package
 */
export function refusesStructureClose(slothlet: object): boolean;
/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for the instance's structure, unless the instance may close it (the creation option):
 * then it returns, and the caller goes on with the code the closing met before the refusal existed.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`).
 * @param {string|string[]} path - Its api path.
 * @returns {void}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseStructureClose(slothlet: object, where: string, path: string | string[]): void;
/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for a closing of api structure, naming the path the closing was at: the thrower behind
 * {@link refuseStructureClose}, and the one every refusal of this kind goes through.
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`); the key is
 *   translated for the message, so every language names the kind in its own words.
 * @param {string|string[]} path - Its api path.
 * @returns {never}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseNamespaceClose(where: string, path: string | string[]): never;
/**
 * Whether a definition fixes a member of an open holder: `configurable: false`, or a new member whose descriptor leaves
 * `configurable` out (the language then makes it non-configurable). A member a holder that is not extensible already has is
 * not one: that closing was judged when the holder was closed, so the redefinitions that follow it (the rest of a freeze)
 * do not judge the node again, once a member.
 * @param {object} holder - What holds the member now (to tell a new member from an existing one).
 * @param {string|symbol} prop - The member.
 * @param {object} descriptor - The descriptor as the trap receives it.
 * @returns {boolean}
 */
export function isFixedDefinition(holder: object, prop: string | symbol, descriptor: object): boolean;
/**
 * The kind of the value a writer places at a path, worked out once, when the writer's entry is pushed on the path's
 * ownership stack (see `OwnershipManager#register`). Nothing else works a kind out: the entry holds it, and every closing
 * is judged by the entries' kinds (see {@link closeKindIsStructure}).
 *
 * "Structure" is what slothlet must keep open to build the api: a folder, every function or class a module exports as
 * its own leaf, and a node members were composed onto from more than one file, unless what was composed over is an
 * array. "Data" is what the api merely holds: an object a module exports as its own value, an array, a `Map`, a class
 * instance, and any member below an export's own path. A value the api was handed (assigned to it, or held inside
 * another value) is data of that value. A node that has not loaded yet has no kind: `null`, until its own load sets it.
 * @param {object} internal - The node's `____slothletInternal`.
 * @param {object} [wrapper] - The node's wrapper, to read the members composed onto it.
 * @returns {"structure"|"data"|null} The value's kind; `null` for a lazy node that has not loaded.
 * @package
 *
 * @example
 * closeKindOfInternal(unloadedWrapper.____slothletInternal); // null: it has not loaded
 * closeKindOfInternal(loadedObjectNode.____slothletInternal); // "data": an object default closes as data does
 */
export function closeKindOfInternal(internal: object, wrapper?: object): "structure" | "data" | null;
/**
 * Whether what is made below a node is a member of data: the node is data, or it holds an export of an inline add,
 * which has no file of its own to read an export path from.
 * @param {object} internal - The holding node's `____slothletInternal`.
 * @param {object} wrapper - The holding node's wrapper.
 * @returns {boolean} Whether it is.
 * @package
 *
 * @example
 * holdsData(arrayNode.____slothletInternal, arrayNode); // true: its elements are data
 */
export function holdsData(internal: object, wrapper: object): boolean;
/**
 * The kind a value registered at a path has, for a registration that carries the value itself rather than a node:
 * a node is judged by its own record, and a raw value by what it is — a function or class a module exported as its
 * own leaf is structure, everything else the api was handed is data.
 * @param {*} value - The registered value: a node's proxy when one stands for it, otherwise the raw value.
 * @param {string[]|null} exportPath - Where the value sits in its file's module namespace, when the registration
 *   knows it; null when the value was not read off a file's exports.
 * @returns {"structure"|"data"} The value's kind.
 * @package
 */
export function closeKindOfValue(value: any, exportPath: string[] | null): "structure" | "data";
/**
 * Whether a node still holds a value the api was handed: it was stored on it (assigned, defined, or put back by a reload)
 * and nothing has put another value on the node since. Putting module content back goes through the node's own
 * `___setImpl`, which changes its impl, so the node holds the handed value no more and answers by its entries again. A
 * node that was deleted and is still referenced keeps what it held.
 * @param {object} internal - The node's `____slothletInternal`.
 * @returns {boolean} Whether it does.
 * @package
 */
export function holdsHanded(internal: object): boolean;
/**
 * Hand this module the way a value's node is found (see {@link frontedNodeOf}). The first call is the one that counts.
 * @param {function(*): (object|null)} resolve - The node's wrapper for a node or a view of one, otherwise null.
 * @returns {void}
 * @package
 */
export function bindNodeResolver(resolve: (arg0: any) => (object | null)): void;
/**
 * The node an impl stands for, when what a node holds is itself a node (an alias): the node, a view of it, or a layer
 * over either that holds no members of its own, as a lazy node's copy of a stored node is.
 * @param {*} impl - The impl a node holds.
 * @returns {object|null} The other node's wrapper, or null when the impl is a value of its own.
 * @package
 *
 * @example
 * frontedNodeOf(aliasInternal.impl) === mathWrapper; // api.ns = api.math
 */
export function frontedNodeOf(impl: any): object | null;
/**
 * The nodes a node stands for: itself, then for an alias the node it was stored from, and so on to the node that holds a
 * value of its own.
 * @param {object} wrapper - The node's wrapper.
 * @returns {object[]} The wrappers, the node given first.
 * @package
 *
 * @example
 * aliasChain(a2Wrapper); // [a2, al, math]: api.al = api.math; api.a2 = api.al
 */
export function aliasChain(wrapper: object): object[];
/**
 * The node a node stands for: itself unless it is an alias (see {@link aliasChain}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {object} The last wrapper of its chain.
 * @package
 *
 * @example
 * nodeStoodFor(a2Wrapper) === mathWrapper; // api.al = api.math; api.a2 = api.al
 */
export function nodeStoodFor(wrapper: object): object;
/**
 * Put an impl on a node together with what says whether the api was handed it: the record and the impl it is held as are
 * written as a pair, never one alone (#1464). A value put with no record (module content) ends the node's hold of a
 * handed value. A node stored on another is no value of its own: it gets no record, and is judged as the node it is
 * (see {@link frontedNodeOf}), with what is below it.
 * @param {object} internal - The node's internal state.
 * @param {*} impl - The impl the node now holds.
 * @param {{after: number}|null} [handed=null] - The record of a value the api is handed, or null.
 * @returns {void}
 * @package
 *
 * @example
 * holdImpl(internal, clone, handedNow(slothlet)); // the node holds a value the api was handed
 * holdImpl(internal, moduleContent); // the node holds what a module exports
 */
export function holdImpl(internal: object, impl: any, handed?: {
    after: number;
} | null): void;
/**
 * The record of a value the api is handed now: `after` is the last placement number given, so an entry with a higher one
 * was mounted after the value was written (#1464).
 * @param {object} slothlet - The instance.
 * @returns {{after: number}} The record, shared by the node that holds the value and every node made below it.
 * @package
 */
export function handedNow(slothlet: object): {
    after: number;
};
/**
 * Whether an inline add's mount holds its exports as a folder holds its files (#1464): every inline add but one of a lone
 * default, which is judged as a file's lone default is.
 * @param {object} exports - The add's export map.
 * @returns {boolean} Whether it does.
 * @package
 *
 * @example
 * inlineAddHoldsExports({ f() {}, b: {} }); // true
 * inlineAddHoldsExports({ default: {} }); // false
 */
export function inlineAddHoldsExports(exports: object): boolean;
/**
 * Whether closing the node is closing api structure (#1464): the node a closing is made on is judged, or for an alias the
 * node it stands for, never the path it was reached on (see `OwnershipManager#nodeIsStructure`). An instance that may
 * close its structure is never asked.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {object} wrapper - The node's wrapper.
 * @param {((function(object): (object|null))|null)} [readAs=null] - For a reader that holds nodes as they were (a run): the
 *   saved content of a node, or null to read the node as it is.
 * @returns {boolean} Whether the node is api structure.
 * @package
 */
export function closeKindIsStructure(slothlet: object, wrapper: object, readAs?: (((arg0: object) => (object | null)) | null)): boolean;
//# sourceMappingURL=structure-close.d.mts.map