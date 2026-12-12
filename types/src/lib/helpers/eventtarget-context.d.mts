/**
 * Make an `on<event>` property assignment through the platform's own setter. A platform that implements the property
 * with a listener of its own (Node registers one through `addEventListener`) registers it as it is: the handler the
 * property holds is carried and counted by the property's patch (see `helpers/eventtarget-property-context`), and the
 * platform's listener, which serves whichever handler the property holds at the time, is no one's work.
 * @param {Function} set - The platform's setter.
 * @param {object} target - The target.
 * @param {*} value - The value assigned.
 * @returns {*} What the setter returns.
 * @internal
 */
export function asPlatformRegistration(set: Function, target: object, value: any): any;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/** @type {typeof enableEventTargetPatching} */
declare const guarded_enableEventTargetPatching: typeof enableEventTargetPatching;
/** @type {typeof disableEventTargetPatching} */
declare const guarded_disableEventTargetPatching: typeof disableEventTargetPatching;
/**
 * Enable context propagation through `EventTarget` listeners.
 *
 * Called once globally when the first instance is created; later calls are ignored, matching how
 * EventEmitter patching behaves.
 *
 * @returns {void}
 * @public
 */
declare function enableEventTargetPatching(): void;
/**
 * Restore the original `EventTarget` methods.
 *
 * What is in flight is let finish: while listeners added under the patch are still attached (a `fetch` in flight puts
 * one on its signal, and takes it off when it finishes), the `removeEventListener` patch stays, so they are still
 * removed by the listener code passed. It puts back what it wrapped once the last of them is gone (#1076).
 *
 * Restores a method only when the patch installed here is still in place, so anything that replaced
 * it afterwards keeps ownership of its own restore. A patch left in place passes through from then
 * on, and a restore puts back what is under every such patch (see boundary-patch-layers).
 *
 * @param {{settled?: function(): void}} [context] - From the patch manager: `settled` is called once a
 *   `removeEventListener` patch left in place has put back what it wrapped.
 * @returns {void}
 * @public
 */
declare function disableEventTargetPatching(context?: {
    settled?: () => void;
}): void;
export { guarded_enableEventTargetPatching as enableEventTargetPatching, guarded_disableEventTargetPatching as disableEventTargetPatching };
//# sourceMappingURL=eventtarget-context.d.mts.map