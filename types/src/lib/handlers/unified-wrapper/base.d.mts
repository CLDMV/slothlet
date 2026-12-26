/**
 * The base of the wrapper's class chain.
 * @internal
 *
 * @description
 * An api node keeps a module's members as its own properties, so a member can take any name that is not the
 * framework's (`___` / `____`, see `isFrameworkName()` in `#helpers/reserved-keys`). Everything the wrapper reads of its
 * own state is therefore under such a name: the instance (`____slothlet`), its config, clock, id and error classes.
 * The base does not extend `ComponentBase`, whose accessors (`slothlet`, `clock`, `instanceID`, …) are legal member
 * names, so none of them is on the chain for framework code to reach by mistake.
 */
export class WrapperBase {
    /**
     * Complete set of property names reserved by the slothlet framework (`ComponentBase.INTERNAL_KEYS`).
     * @type {Set<string>}
     */
    static INTERNAL_KEYS: Set<string>;
    /**
     * Put a layer's shared entries in the method table, under its group. Only before the chain is registered, and
     * never over an entry already there.
     * @param {string} group - The layer's group.
     * @param {object} entries - Its entries.
     * @returns {void}
     */
    static define(group: string, entries: object): void;
    /**
     * Ask for the method table once the chain is registered. Only before that, once per class.
     * @param {Function} layer - The layer's class.
     * @param {function(object, Function): void} take - Called with the table and the registered class.
     * @returns {void}
     */
    static linkLayer(layer: Function, take: (arg0: object, arg1: Function) => void): void;
    /**
     * Record a class a layer file built for the chain, and hand it back. Only before the chain is registered;
     * {@link WrapperBase.register} refuses a chain with any class between it and this one that was not recorded here.
     * @param {Function} layer - The layer's class.
     * @returns {*} The class.
     */
    static layer(layer: Function): any;
    /**
     * Register the finished chain: once, from `UnifiedWrapper`'s own definition. Closes the table and hands it to each
     * class of `cls`'s chain that asked for it.
     * @param {Function} cls - The class (`UnifiedWrapper`).
     * @param {symbol} token - The token only its file holds.
     * @returns {void}
     */
    static register(cls: Function, token: symbol): void;
    /**
     * @param {object} slothlet - The slothlet instance.
     */
    constructor(slothlet: object);
    /**
     * The slothlet instance.
     * @returns {object} The instance.
     */
    get ____slothlet(): object;
    /**
     * The instance's configuration.
     * @returns {object} The configuration.
     */
    get ____config(): object;
    /**
     * The instance's clock, or the one slothlet loaded with for an instance (a test's stand-in) that has none.
     * @returns {import("#helpers/clock").Clock} The clock.
     */
    get ____clock(): import("#helpers/clock").Clock;
    /**
     * The instance's id.
     * @returns {string} The id.
     */
    get ____instanceID(): string;
    /**
     * The instance's `SlothletError` class.
     * @returns {Function} The class.
     */
    get ____SlothletError(): Function;
    /**
     * The instance's `SlothletWarning` class.
     * @returns {Function} The class.
     */
    get ____SlothletWarning(): Function;
    #private;
}
//# sourceMappingURL=base.d.mts.map