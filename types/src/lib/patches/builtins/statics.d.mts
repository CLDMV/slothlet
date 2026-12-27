declare const _default: ({
    host: string;
    wrap: {
        /** Atomics.load — dispatches on the typed array at argument 0 (read). */
        load: string;
        /** Atomics.store — dispatches on the typed array at argument 0 (write). */
        store: string;
        /** Atomics.add — dispatches on the typed array at argument 0 (write). */
        add: string;
        /** Atomics.sub — dispatches on the typed array at argument 0 (write). */
        sub: string;
        /** Atomics.and — dispatches on the typed array at argument 0 (write). */
        and: string;
        /** Atomics.or — dispatches on the typed array at argument 0 (write). */
        or: string;
        /** Atomics.xor — dispatches on the typed array at argument 0 (write). */
        xor: string;
        /** Atomics.exchange — dispatches on the typed array at argument 0 (write). */
        exchange: string;
        /** Atomics.compareExchange — dispatches on the typed array at argument 0 (write). */
        compareExchange: string;
        /** Atomics.isLockFree — dispatches on the typed array at argument 0 (read). */
        isLockFree: string;
        /** Atomics.wait — dispatches on the typed array at argument 0 (read). */
        wait: string;
        /** Atomics.waitAsync — dispatches on the typed array at argument 0 (read). */
        waitAsync: string;
        /** Atomics.notify — classified arg0-write even though it takes a SharedArrayBuffer, not a typed array. */
        notify: string;
        /** Atomics.pause — classified arg0-write even though it takes no typed array. */
        pause: string;
        isView?: undefined;
        isError?: undefined;
        toString?: undefined;
    };
    getters: {};
    generic: never[];
    enabled?: undefined;
} | {
    host: string;
    wrap: {
        /** Classifier — answers whether the value is an ArrayBuffer view without consulting the receiver's traps. */
        isView: string;
        load?: undefined;
        store?: undefined;
        add?: undefined;
        sub?: undefined;
        and?: undefined;
        or?: undefined;
        xor?: undefined;
        exchange?: undefined;
        compareExchange?: undefined;
        isLockFree?: undefined;
        wait?: undefined;
        waitAsync?: undefined;
        notify?: undefined;
        pause?: undefined;
        isError?: undefined;
        toString?: undefined;
    };
    getters: {};
    generic: never[];
    enabled?: undefined;
} | {
    host: string;
    wrap: {
        /** Classifier — answers whether the value is an Error without consulting the receiver's traps; only present on newer engines — the registry skips missing keys. */
        isError: string;
        load?: undefined;
        store?: undefined;
        add?: undefined;
        sub?: undefined;
        and?: undefined;
        or?: undefined;
        xor?: undefined;
        exchange?: undefined;
        compareExchange?: undefined;
        isLockFree?: undefined;
        wait?: undefined;
        waitAsync?: undefined;
        notify?: undefined;
        pause?: undefined;
        isView?: undefined;
        toString?: undefined;
    };
    getters: {};
    generic: never[];
    enabled?: undefined;
} | {
    host: string;
    enabled: boolean;
    wrap: {
        /** Classifier — answers its tag without consulting the receiver's traps. */
        toString: string;
        load?: undefined;
        store?: undefined;
        add?: undefined;
        sub?: undefined;
        and?: undefined;
        or?: undefined;
        xor?: undefined;
        exchange?: undefined;
        compareExchange?: undefined;
        isLockFree?: undefined;
        wait?: undefined;
        waitAsync?: undefined;
        notify?: undefined;
        pause?: undefined;
        isView?: undefined;
        isError?: undefined;
    };
    getters: {};
    generic: never[];
})[];
export default _default;
//# sourceMappingURL=statics.d.mts.map