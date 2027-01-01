/**
 * The registry kind of a value the language made, decided from its internal slots (never its tag or prototype, which
 * a module can set): `"Map"`, `"Set"`, `"WeakMap"`, `"WeakSet"`, `"WeakRef"`, `"Date"`, `"RegExp"`, `"Error"`,
 * `"ArrayBuffer"`, `"SharedArrayBuffer"`, `"DataView"`, a typed array's constructor name, or a boxed primitive's
 * (`"Boolean"`, `"Number"`, `"String"`, `"Symbol"`, `"BigInt"`); undefined for anything else, a Proxy included.
 * @param {*} value - The value.
 * @returns {string|undefined} Its kind.
 * @internal
 *
 * @example
 * registryKind(new Map()); // "Map"
 * registryKind(new Uint8Array(1)); // "Uint8Array"
 * registryKind(new Proxy(new Map(), {})); // undefined
 */
export function registryKind(value: any): string | undefined;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`). A module that could
 * call {@link enrollFront} could add fronts of its own to this copy's front → record map, which slothlet's delegates
 * accept as forward targets.
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
import { UNHANDLED } from "#helpers/builtins-join";
/** @type {typeof recordKit} */
declare const guarded_recordKit: typeof recordKit;
/** @type {typeof enrollFront} */
declare const guarded_enrollFront: typeof enrollFront;
/** @type {typeof delegateFront} */
declare const guarded_delegateFront: typeof delegateFront;
/** @type {typeof recordOf} */
declare const guarded_recordOf: typeof recordOf;
/** @type {typeof forwardCall} */
declare const guarded_forwardCall: typeof forwardCall;
/** @type {typeof forwardConstruct} */
declare const guarded_forwardConstruct: typeof forwardConstruct;
/** @type {typeof objectRoute} */
declare const guarded_objectRoute: typeof objectRoute;
/** @type {typeof heldResult} */
declare const guarded_heldResult: typeof heldResult;
/** @type {typeof heldArguments} */
declare const guarded_heldArguments: typeof heldArguments;
/**
 * Make the record kit over a registry and an access table: this copy's is made over the registry it joined and its
 * own family files ({@link enrollFront} and the rest of this file's exports); a test makes one over a registry of its
 * own (`createBuiltinsRegistry`).
 * @param {object|null} registry - The registry, or null for none (fronts are plain Proxies).
 * @param {Readonly<Record<string, string>>} access - Canonical key → access class.
 * @returns {{enrollFront: Function, delegateFront: Function, recordOf: Function, memberFor: Function}} The kit.
 * @internal
 */
declare function recordKit(registry: object | null, access: Readonly<Record<string, string>>): {
    enrollFront: Function;
    delegateFront: Function;
    recordOf: Function;
    memberFor: Function;
};
/**
 * Make `new Proxy(target, handler)` as a front, enrolled with a record over `route` (an object, or a function making
 * it at the first brand call) when this copy has a registry; a plain Proxy otherwise.
 * @type {function(object, object, (object|function(): object)): object}
 * @internal
 *
 * @example
 * const proxy = enrollFront(shadow, handler, () => wrapper.___brandRoute());
 */
declare const enrollFront: (arg0: object, arg1: object, arg2: (object | (() => object))) => object;
/**
 * Make a front that stands for another front: each brand call (kind, construct) goes to the record of the front
 * `resolve()` answers at call time (a receiver passed as argument 0 is replaced by it), and is declined when that front
 * has none.
 * @type {function(object, object, function(): *): object}
 * @internal
 *
 * @example
 * const view = delegateFront(target, handler, () => rootProxy);
 */
declare const delegateFront: (arg0: object, arg1: object, arg2: () => any) => object;
/**
 * The record this copy enrolled a front with, or undefined.
 * @type {function(*): (object|undefined)}
 * @internal
 */
declare const recordOf: (arg0: any) => (object | undefined);
/**
 * Hand a brand call to the record of `front` (this copy's front), with `front` in place of `self` when `self` is the
 * receiver passed as argument 0 of a static that takes its receiver there (an `arg0-*` key): what a view that stands
 * for another front does. Declined when `front` has no record.
 * @param {*} front - The front whose record answers.
 * @param {object} self - The view the call was made on.
 * @param {string} key - The canonical key.
 * @param {ArrayLike<*>} args - The arguments.
 * @returns {*} The answer, or {@link UNHANDLED}.
 * @internal
 */
declare function forwardCall(front: any, self: object, key: string, args: ArrayLike<any>): any;
/**
 * Hand a constructor's brand call to the record of `front` (see {@link forwardCall}). Argument 0 of a construct is the
 * buffer the constructor is built over, so `self` there is always replaced.
 * @param {*} front - The front whose record answers.
 * @param {object} self - The view the call was made on.
 * @param {string} name - The constructor's binding name.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {Function} newTarget - The new target.
 * @returns {*} The answer, or {@link UNHANDLED}.
 * @internal
 */
declare function forwardConstruct(front: any, self: object, name: string, args: ArrayLike<any>, newTarget: Function): any;
/**
 * A route over one object the front stands for, called as the language calls it, with nothing between: the host's
 * route over a node (`frontedDataMember`), the run of a class instance's own object, a namespace member slothlet holds.
 *
 * @param {object} parts - The route's parts.
 * @param {function(boolean): *} parts.raw - The object now (`load` true may load a lazy node, D8); undefined when
 *   there is none yet.
 * @param {function(string|symbol, string): void} [parts.gate] - The front's own gate for a read of the member (throws
 *   its own error).
 * @param {function(string|symbol, string): void} [parts.barrier] - Run before every method (a run's barrier: a method
 *   can change the object), never before a getter.
 * @param {function(*): *} [parts.hold] - What the caller gets for a result (as it is when absent).
 * @param {function(*): *} [parts.held] - What a value the object holds is handed out as: when given, results the object
 *   holds, iterator steps and the values a callback is handed go through it (see {@link heldResult},
 *   {@link heldArguments}), and `hold` is not used.
 * @param {function(Array<*>): Array<*>} [parts.crossIn] - The arguments as the object gets them (as passed when absent).
 * @param {function(function(): *): *} [parts.around] - Runs the member (or the inner front's record) and returns what
 *   it answered: the identity the front's own uses run under (as it is when absent).
 * @returns {object} The route.
 * @internal
 */
declare function objectRoute({ raw, gate, barrier, hold, held, crossIn, around }: {
    raw: (arg0: boolean) => any;
    gate?: ((arg0: string | symbol, arg1: string) => void) | undefined;
    barrier?: ((arg0: string | symbol, arg1: string) => void) | undefined;
    hold?: ((arg0: any) => any) | undefined;
    held?: ((arg0: any) => any) | undefined;
    crossIn?: ((arg0: Array<any>) => Array<any>) | undefined;
    around?: ((arg0: () => any) => any) | undefined;
}): object;
/**
 * What a brand call on a front hands back, held as the front hands out what its object holds (#981, S5): the object
 * itself as the front, one of the language's own iterators as an iterator that yields each value held, anything else
 * the object holds as `held` makes it; a primitive as it is. A copy the call made is the caller's own, as in plain
 * JavaScript: a typed array, buffer or array that shares no memory with the object (`slice`, `map`, `exec`'s match) is
 * handed back as it is, and the `Set` a set comparison makes (`union`) is the caller's, holding what came from the
 * object held. What shares the object's memory (`subarray`, `buffer`) is held.
 * @param {*} result - What the language's member returned.
 * @param {object} raw - The object the front stands for.
 * @param {object|undefined} front - The front the call was made on.
 * @param {function(*): *} held - What a value the object holds is handed out as.
 * @returns {*} The result as the caller gets it.
 * @internal
 */
declare function heldResult(result: any, raw: object, front: object | undefined, held: (arg0: any) => any): any;
/**
 * The arguments of a brand call on a front, as the object gets them: the argument the member calls back (`callback`,
 * from the family files: `forEach`'s callback, a typed array's mapper or comparator) is run with what the object hands
 * it held (the object itself as the front). Every other argument is passed as given: a function passed to `set`,
 * `has`, `get`, `delete` or `add` is a key, a member or a value, stored and looked up as the caller passed it.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {object} raw - The object the front stands for.
 * @param {object|undefined} front - The front the call was made on.
 * @param {function(*): *} held - What a value the object holds is handed out as.
 * @param {number} callback - The index of the argument the member calls back, -1 for none.
 * @returns {ArrayLike<*>} The arguments to pass.
 * @internal
 */
declare function heldArguments(args: ArrayLike<any>, raw: object, front: object | undefined, held: (arg0: any) => any, callback: number): ArrayLike<any>;
export { UNHANDLED, guarded_recordKit as recordKit, guarded_enrollFront as enrollFront, guarded_delegateFront as delegateFront, guarded_recordOf as recordOf, guarded_forwardCall as forwardCall, guarded_forwardConstruct as forwardConstruct, guarded_objectRoute as objectRoute, guarded_heldResult as heldResult, guarded_heldArguments as heldArguments };
//# sourceMappingURL=brand-record.d.mts.map