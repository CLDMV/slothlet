/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RuntimeBridgeLayer(Base: Function): Function;
/**
 * How a runtime finds the store its `self` and `context` read, and who reads through them.
 */
export type RuntimeAccess = {
    /**
     * - The store of the call `self` reads for, holding a `self`, or
     * null. Given an object, the runtime may leave on it what it resolved (`store`, `identity`) for {@link access} and
     * {@link hostFlow}.
     */
    current: (arg0: object | undefined) => (object | null);
    /**
     * - The store `context` reads, or null.
     */
    store: () => (object | null);
    /**
     * - The instance whose file is loading in a store of its own
     * with no call running, whose code then reads `self` as its definer; null when the runtime has none.
     */
    loadingInstance: () => (string | null);
    /**
     * - Refuse a read of `self` no call accounts for, before the
     * read is refused for having no context (the live runtime's permission check); a no-op where there is none.
     */
    refuseUnknown: (arg0: PropertyKey) => void;
    /**
     * - Whether the store is one the host opened (`run()` /
     * `scope()`) with no module call running.
     */
    hostFlow: (arg0: object, arg1: object) => boolean;
    /**
     * - The access a read of a member hands the view it builds, from
     * what {@link current} resolved, or null.
     */
    access: (arg0: object) => (object | null);
    /**
     * - The key the binder of an instance's own `self` is read under (#803).
     */
    bindKey: symbol;
    /**
     * - That binder.
     */
    bind: Function;
};
//# sourceMappingURL=runtime-bridge.d.mts.map