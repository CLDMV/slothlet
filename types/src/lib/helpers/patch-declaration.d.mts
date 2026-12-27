/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`). The patch manager
 * takes {@link rawOf}; each declaration file takes {@link definePatch} itself rather than the exported stand-in, whose
 * use is placed by the code further out on the stack: a declaration file runs as its copy of slothlet loads, and when
 * that load is awaited through promises another copy's instance has patched, nothing further out is on the stack.
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
export { guarded_definePatch as definePatch };
/** @type {typeof definePatch} */
declare const guarded_definePatch: typeof definePatch;
/**
 * Declare a patch. Every field is read once, here; the object given is not kept.
 * @param {object} fields - The declaration.
 * @param {string} fields.name - Its name, kebab-case, the same as its file's name.
 * @param {number} fields.order - Install order, low first; uninstall runs in reverse.
 * @param {"every"|"live"|"async"} fields.runtimes - Which instances hold it, by context runtime.
 * @param {"every"|"node"|"browser"} fields.hosts - Where it is held at all.
 * @param {ReadonlyArray<[string, string]>} fields.keys - Every built-in member it replaces, as `[host, key]`.
 * @param {function(object): void} fields.install - Puts it on; handed a frozen `{ settled }`.
 * @param {function(object): void} fields.uninstall - Takes it off; handed the same.
 * @param {function(): number} [fields.pending] - How many things handed out under it only it can still undo.
 * @param {function(): void} [fields.release] - Final cleanup once it is fully off.
 * @param {function(string, ?object): void} [fields.hold] - Registers one holder (the instance, or null for a token).
 * @param {function(string): void} [fields.drop] - Undoes {@link hold} for one holder.
 * @returns {Readonly<object>} The declaration.
 * @throws {TypeError} When a field is missing, unknown or of the wrong kind.
 * @internal
 * @example
 * export default definePatch({ name: "event-target", order: 120, runtimes: "every", hosts: "every", keys: [], install, uninstall });
 */
declare function definePatch(fields: {
    name: string;
    order: number;
    runtimes: "every" | "live" | "async";
    hosts: "every" | "node" | "browser";
    keys: ReadonlyArray<[string, string]>;
    install: (arg0: object) => void;
    uninstall: (arg0: object) => void;
    pending?: (() => number) | undefined;
    release?: (() => void) | undefined;
    hold?: ((arg0: string, arg1: object | null) => void) | undefined;
    drop?: ((arg0: string) => void) | undefined;
}): Readonly<object>;
//# sourceMappingURL=patch-declaration.d.mts.map