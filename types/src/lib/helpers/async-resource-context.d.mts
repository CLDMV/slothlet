/**
 * Whether a function is the async runtime's wrapper over Node's own `runInAsyncScope()` while it is in place (see
 * {@link scopeEntryRunner}): told by identity. It runs none of a module's code, and the handlers treat it as the method
 * it stands in for, so `AsyncResource.prototype` still holds only Node's code and a resource is handed out as it is. A
 * wrapper over any other method is not one: it is judged as code.
 * @param {*} fn - A function.
 * @returns {boolean} True for the wrapper over Node's own method.
 * @internal
 */
export function isScopeEntryRunner(fn: any): boolean;
/**
 * Whether a value is one the live runtime's patches put in place of Node's (see {@link PATCH_FUNCTIONS}): told by
 * identity. The handlers treat it as the built-in it stands in for, so a resource of the patched class reaches its
 * holders as the resource itself, as a resource of Node's class does.
 * @param {*} value - A function, or the patched class's prototype.
 * @returns {boolean} True for one of the patches.
 * @internal
 */
export function isResourcePatch(value: any): boolean;
/**
 * Note the overrides of `runInAsyncScope()` and `bind()` an `AsyncResource` resolves those names to, as it is made:
 * the functions found for them on its prototype chain below Node's own `AsyncResource.prototype` (the live runtime's
 * class and its methods are slothlet's, not a subclass's). Only the prototype chain is read: a function the resource
 * holds as its own property is no override. A chain that never reaches Node's prototype, or holds a Proxy, notes
 * nothing.
 * @param {*} resource - The resource.
 * @returns {void}
 * @internal
 */
export function noteScopeOverrides(resource: any): void;
/**
 * The source texts of the overrides {@link noteScopeOverrides} has noted under a name.
 * @param {string} name - `runInAsyncScope` or `bind`.
 * @returns {Set<string>|null} The texts; null for any other name.
 * @internal
 */
export function scopeOverrideTexts(name: string): Set<string> | null;
/**
 * Whether any override of `runInAsyncScope()` or `bind()` has been noted (see {@link noteScopeOverrides}).
 * @returns {boolean} True once one has.
 * @internal
 */
export function overridesNoted(): boolean;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/** @type {typeof enableAsyncResourcePatching} */
declare const guarded_enableAsyncResourcePatching: typeof enableAsyncResourcePatching;
/** @type {typeof disableAsyncResourcePatching} */
declare const guarded_disableAsyncResourcePatching: typeof disableAsyncResourcePatching;
/**
 * Carry the creating module's identity into what async snapshots, bindings and resources run later.
 *
 * Called when an instance on the live runtime is created; later calls are ignored. Does nothing where
 * `node:async_hooks` is absent (a browser).
 *
 * @returns {void}
 * @public
 * @example
 * enableAsyncResourcePatching();
 */
declare function enableAsyncResourcePatching(): void;
/**
 * Put back what {@link enableAsyncResourcePatching} replaced, where its wrapper is still the one in place. A wrapper
 * something else has since covered passes through from then on.
 * @returns {void}
 * @public
 * @example
 * disableAsyncResourcePatching();
 */
declare function disableAsyncResourcePatching(): void;
export { guarded_enableAsyncResourcePatching as enableAsyncResourcePatching, guarded_disableAsyncResourcePatching as disableAsyncResourcePatching };
//# sourceMappingURL=async-resource-context.d.mts.map