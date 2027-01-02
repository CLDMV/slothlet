/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/**
 * The URL of the registry's file (the creator's), whose frames are framework frames; null with no registry.
 * @type {string|null}
 * @internal
 */
export const registryFile: string | null;
/**
 * What a record answers for a key it doesn't serve; a fresh sentinel nothing else returns when there is no registry.
 * @type {object}
 * @internal
 */
export const UNHANDLED: object;
/** @type {object|null} */
declare const guarded_BUILTINS: object | null;
/** @type {Readonly<Record<string, string>>} */
declare const guarded_ACCESS: Readonly<Record<string, string>>;
/** @type {typeof engineOf} */
declare const guarded_engineOf: typeof engineOf;
/** @type {typeof front} */
declare const guarded_front: typeof front;
/** @type {typeof enableOffByDefaultHostsForTests} */
declare const guarded_enableOffByDefaultHostsForTests: typeof enableOffByDefaultHostsForTests;
/**
 * The language's function behind a registry wrapper (a method, getter or constructor); anything else as it is.
 * @type {function(*): *}
 * @internal
 *
 * @example
 * WeakSetMethods.has(INTRINSICS, engineOf(fn));
 */
declare const engineOf: (arg0: any) => any;
/**
 * Make `new Proxy(target, handler)`, enrolled with `record` when this copy has a registry.
 * @type {function(object, object, object): object}
 * @internal
 */
declare const front: (arg0: object, arg1: object, arg2: object) => object;
declare const enableOffByDefaultHostsForTests: any;
export { guarded_BUILTINS as BUILTINS, guarded_ACCESS as ACCESS, guarded_engineOf as engineOf, guarded_front as front, guarded_enableOffByDefaultHostsForTests as enableOffByDefaultHostsForTests };
//# sourceMappingURL=builtins-join.d.mts.map