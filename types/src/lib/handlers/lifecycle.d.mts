export class Lifecycle extends ComponentBase {
    [x: number]: () => Lifecycle;
    /**
     * Where this component should be mounted on the Slothlet instance
     * @type {string}
     */
    static slothletProperty: string;
    /**
     * @param {object} slothlet - Slothlet instance
     */
    constructor(slothlet: object);
    /** @type {Map<string, Set<Function>>} */
    subscribers: Map<string, Set<Function>>;
    /** @type {Map<string, Set<Function>>} */
    internalSubscribers: Map<string, Set<Function>>;
    /** @type {Map<string, Map<Function, unknown>>} */
    subscriberReaders: Map<string, Map<Function, unknown>>;
    eventLog: any[];
    maxLogSize: any;
    /**
     * Subscribe to lifecycle event
     * @param {string} event - Event name (impl:created, impl:changed, impl:collision, impl:removed, materialized:complete)
     * @param {Function} handler - Event handler function(eventData)
     * @returns {Function} Unsubscribe function
     * @public
     *
     * @description
     * Subscribe to lifecycle events to react to impl changes.
     *
     * @example
     * const unsubscribe = lifecycle.subscribe("impl:changed", (data) => {
     *   console.log("Impl changed:", data.apiPath, data.source);
     * });
     */
    public subscribe(event: string, handler: Function): Function;
    /**
     * Alias for subscribe() - standard EventEmitter pattern
     * @param {string} event - Event name
     * @param {Function} handler - Event handler function
     * @returns {Function} Unsubscribe function
     * @public
     *
     * @example
     * lifecycle.on('materialized:complete', (data) => {
     *   console.log(`${data.total} modules materialized`);
     * });
     */
    public on(event: string, handler: Function): Function;
    /**
     * Subscribe to the INTERNAL lifecycle tier (#398) — the framework's own systems (metadata,
     * routine manager, ownership) use this for the construction/contribution stream, which fires
     * per contribution BEFORE collision resolution decides placement and carries the raw callable.
     * Public consumers never reach this tier; they use {@link Lifecycle#subscribe} / `on`, which
     * receives the sanitized post-placement PUBLIC events emitted via {@link Lifecycle#emit}.
     * @param {string} event - Event name (e.g. `"impl:created"`, `"impl:changed"`).
     * @param {Function} handler - Event handler function(eventData, token).
     * @returns {Function} Unsubscribe function.
     * @internal
     */
    subscribeInternal(event: string, handler: Function): Function;
    /**
     * Unsubscribe from lifecycle event - standard EventEmitter pattern
     * @param {string} event - Event name
     * @param {Function} handler - Event handler function to remove
     * @public
     *
     * @example
     * const handler = (data) => console.log(data);
     * lifecycle.on('impl:changed', handler);
     * lifecycle.off('impl:changed', handler);
     */
    public off(event: string, handler: Function): any;
    /**
     * Alias for off() - standard EventEmitter pattern
     * @param {string} event - Event name
     * @param {Function} handler - Event handler function to remove
     * @public
     */
    public unsubscribe(event: string, handler: Function): void;
    /**
     * Emit lifecycle event
     * @param {string} event - Event name
     * @param {object} data - Event data
     * @param {{impl?: object|null}} [nodes] - The api node the event's `impl` is about, when `data.impl` is
     *   its implementation rather than the node: a subscriber a module subscribed is handed its module's
     *   view of that node (#625), or null when there is none.
     * @private
     *
     * @description
     * Emit event to all subscribers. Event data should include:
     * - apiPath: API path where impl exists
     * - impl: The implementation object
     * - source: Source of event (initial, hot-reload, materialization, etc)
     * - moduleID: Module identifier (if applicable)
     * - filePath: File path (if applicable)
     * - metadata: Additional metadata
     *
     * @example
     * lifecycle.emit("impl:created", {
     *   apiPath: "math.add",
     *   impl: addFunction,
     *   source: "initial",
     *   moduleID: "base_abc123",
     *   filePath: "/path/to/math.mjs"
     * });
     */
    private emit;
    /**
     * Whether an event emitted now through {@link Lifecycle#emit} reaches anyone: a public subscriber, or the event log
     * lifecycle debugging keeps (any truthy `debug.lifecycle`, as the log itself reads it). A caller with work to do only
     * for the event (looking up who owns a member) skips it when nothing would hear it. `impl:removed` is always heard:
     * the framework's own metadata and routine records subscribe to it publicly, so it saves no work for that event.
     * @param {string} event - Event name.
     * @returns {boolean} Whether the event is heard.
     * @internal
     *
     * @example
     * if (lifecycle.hears("impl:created")) void lifecycle.emit("impl:created", data);
     */
    hears(event: string): boolean;
    /**
     * Emit an INTERNAL lifecycle event (#398) — delivered ONLY to {@link Lifecycle#subscribeInternal}
     * subscribers (the framework's own metadata/routine/ownership systems), never to public
     * consumers. Used for the construction/contribution stream (`impl:created` / `impl:changed`
     * emitted per contribution, pre-placement, carrying the raw callable the internal systems need).
     * @param {string} event - Event name.
     * @param {object} data - Event data.
     * @returns {Promise<void>}
     * @internal
     */
    emitInternal(event: string, data: object): Promise<void>;
    #private;
}
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=lifecycle.d.mts.map