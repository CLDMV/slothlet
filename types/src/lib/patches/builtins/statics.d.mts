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
        /** Classifier — answers whether the value is an ArrayBuffer view without consulting the receiver's traps. */
        isView?: undefined;
        /** Classifier — answers whether the value is an Error without consulting the receiver's traps; only present on newer engines — the registry skips missing keys. */
        isError?: undefined;
        /** Classifier — answers its tag without consulting the receiver's traps. */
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
        /** Atomics.load — dispatches on the typed array at argument 0 (read). */
        load?: undefined;
        /** Atomics.store — dispatches on the typed array at argument 0 (write). */
        store?: undefined;
        add?: undefined;
        /** Atomics.sub — dispatches on the typed array at argument 0 (write). */
        sub?: undefined;
        /** Atomics.and — dispatches on the typed array at argument 0 (write). */
        and?: undefined;
        /** Atomics.or — dispatches on the typed array at argument 0 (write). */
        or?: undefined;
        /** Atomics.xor — dispatches on the typed array at argument 0 (write). */
        xor?: undefined;
        /** Atomics.exchange — dispatches on the typed array at argument 0 (write). */
        exchange?: undefined;
        /** Atomics.compareExchange — dispatches on the typed array at argument 0 (write). */
        compareExchange?: undefined;
        /** Atomics.isLockFree — dispatches on the typed array at argument 0 (read). */
        isLockFree?: undefined;
        /** Atomics.wait — dispatches on the typed array at argument 0 (read). */
        wait?: undefined;
        /** Atomics.waitAsync — dispatches on the typed array at argument 0 (read). */
        waitAsync?: undefined;
        /** Atomics.notify — classified arg0-write even though it takes a SharedArrayBuffer, not a typed array. */
        notify?: undefined;
        /** Atomics.pause — classified arg0-write even though it takes no typed array. */
        pause?: undefined;
        /** Classifier — answers whether the value is an Error without consulting the receiver's traps; only present on newer engines — the registry skips missing keys. */
        isError?: undefined;
        /** Classifier — answers its tag without consulting the receiver's traps. */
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
        /** Atomics.load — dispatches on the typed array at argument 0 (read). */
        load?: undefined;
        /** Atomics.store — dispatches on the typed array at argument 0 (write). */
        store?: undefined;
        add?: undefined;
        /** Atomics.sub — dispatches on the typed array at argument 0 (write). */
        sub?: undefined;
        /** Atomics.and — dispatches on the typed array at argument 0 (write). */
        and?: undefined;
        /** Atomics.or — dispatches on the typed array at argument 0 (write). */
        or?: undefined;
        /** Atomics.xor — dispatches on the typed array at argument 0 (write). */
        xor?: undefined;
        /** Atomics.exchange — dispatches on the typed array at argument 0 (write). */
        exchange?: undefined;
        /** Atomics.compareExchange — dispatches on the typed array at argument 0 (write). */
        compareExchange?: undefined;
        /** Atomics.isLockFree — dispatches on the typed array at argument 0 (read). */
        isLockFree?: undefined;
        /** Atomics.wait — dispatches on the typed array at argument 0 (read). */
        wait?: undefined;
        /** Atomics.waitAsync — dispatches on the typed array at argument 0 (read). */
        waitAsync?: undefined;
        /** Atomics.notify — classified arg0-write even though it takes a SharedArrayBuffer, not a typed array. */
        notify?: undefined;
        /** Atomics.pause — classified arg0-write even though it takes no typed array. */
        pause?: undefined;
        /** Classifier — answers whether the value is an ArrayBuffer view without consulting the receiver's traps. */
        isView?: undefined;
        /** Classifier — answers its tag without consulting the receiver's traps. */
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
        /** Atomics.load — dispatches on the typed array at argument 0 (read). */
        load?: undefined;
        /** Atomics.store — dispatches on the typed array at argument 0 (write). */
        store?: undefined;
        add?: undefined;
        /** Atomics.sub — dispatches on the typed array at argument 0 (write). */
        sub?: undefined;
        /** Atomics.and — dispatches on the typed array at argument 0 (write). */
        and?: undefined;
        /** Atomics.or — dispatches on the typed array at argument 0 (write). */
        or?: undefined;
        /** Atomics.xor — dispatches on the typed array at argument 0 (write). */
        xor?: undefined;
        /** Atomics.exchange — dispatches on the typed array at argument 0 (write). */
        exchange?: undefined;
        /** Atomics.compareExchange — dispatches on the typed array at argument 0 (write). */
        compareExchange?: undefined;
        /** Atomics.isLockFree — dispatches on the typed array at argument 0 (read). */
        isLockFree?: undefined;
        /** Atomics.wait — dispatches on the typed array at argument 0 (read). */
        wait?: undefined;
        /** Atomics.waitAsync — dispatches on the typed array at argument 0 (read). */
        waitAsync?: undefined;
        /** Atomics.notify — classified arg0-write even though it takes a SharedArrayBuffer, not a typed array. */
        notify?: undefined;
        /** Atomics.pause — classified arg0-write even though it takes no typed array. */
        pause?: undefined;
        /** Classifier — answers whether the value is an ArrayBuffer view without consulting the receiver's traps. */
        isView?: undefined;
        /** Classifier — answers whether the value is an Error without consulting the receiver's traps; only present on newer engines — the registry skips missing keys. */
        isError?: undefined;
    };
    getters: {};
    generic: never[];
})[];
export default _default;
//# sourceMappingURL=statics.d.mts.map