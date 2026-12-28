declare const _default: ({
    host: string;
    wrap: {
        slice: string;
        resize: string;
        transfer: string;
        transferToFixedLength: string;
    };
    getters: {
        byteLength: string;
        maxByteLength: string;
        resizable: string;
        detached: string;
    };
    generic: string[];
}[] | {
    constructor: string;
}[] | {
    host: string;
    wrap: {
        getInt8: string;
        setInt8: string;
        getUint8: string;
        setUint8: string;
        getInt16: string;
        setInt16: string;
        getUint16: string;
        setUint16: string;
        getInt32: string;
        setInt32: string;
        getUint32: string;
        setUint32: string;
        getFloat16: string;
        setFloat16: string;
        getFloat32: string;
        setFloat32: string;
        getFloat64: string;
        setFloat64: string;
        getBigInt64: string;
        setBigInt64: string;
        getBigUint64: string;
        setBigUint64: string;
    };
    getters: {
        buffer: string;
        byteLength: string;
        byteOffset: string;
    };
    generic: string[];
}[] | {
    host: string;
    wrap: {
        toString: string;
        toDateString: string;
        toTimeString: string;
        toISOString: string;
        toUTCString: string;
        toGMTString: string;
        getDate: string;
        setDate: string;
        getDay: string;
        getFullYear: string;
        setFullYear: string;
        getHours: string;
        setHours: string;
        getMilliseconds: string;
        setMilliseconds: string;
        getMinutes: string;
        setMinutes: string;
        getMonth: string;
        setMonth: string;
        getSeconds: string;
        setSeconds: string;
        getTime: string;
        setTime: string;
        getTimezoneOffset: string;
        getUTCDate: string;
        setUTCDate: string;
        getUTCDay: string;
        getUTCFullYear: string;
        setUTCFullYear: string;
        getUTCHours: string;
        setUTCHours: string;
        getUTCMilliseconds: string;
        setUTCMilliseconds: string;
        getUTCMinutes: string;
        setUTCMinutes: string;
        getUTCMonth: string;
        setUTCMonth: string;
        getUTCSeconds: string;
        setUTCSeconds: string;
        valueOf: string;
        getYear: string;
        setYear: string;
        toLocaleString: string;
        toLocaleDateString: string;
        toLocaleTimeString: string;
        toTemporalInstant: string;
    };
    generic: string[];
}[] | {
    host: string;
    wrap: {
        get: string;
        set: string;
        has: string;
        delete: string;
        clear: string;
        entries: string;
        forEach: string;
        keys: string;
        values: string;
        getOrInsert: string;
        getOrInsertComputed: string;
        "Symbol.iterator": string;
    };
    getters: {
        size: string;
    };
    callbacks: {
        forEach: number;
        getOrInsertComputed: number;
    };
    generic: string[];
}[] | {
    host: string;
    wrap: {
        has: string;
        add: string;
        delete: string;
        clear: string;
        entries: string;
        forEach: string;
        values: string;
        keys: string;
        "Symbol.iterator": string;
        union: string;
        intersection: string;
        difference: string;
        symmetricDifference: string;
        isSubsetOf: string;
        isSupersetOf: string;
        isDisjointFrom: string;
    };
    getters: {
        size: string;
    };
    callbacks: {
        forEach: number;
    };
    generic: string[];
}[] | ({
    host: string;
    wrap: {
        get: string;
        set: string;
        has: string;
        delete: string;
        getOrInsert: string;
        getOrInsertComputed: string;
        add?: undefined;
        deref?: undefined;
    };
    callbacks: {
        getOrInsertComputed: number;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        has: string;
        add: string;
        delete: string;
        get?: undefined;
        set?: undefined;
        getOrInsert?: undefined;
        getOrInsertComputed?: undefined;
        deref?: undefined;
    };
    generic: string[];
    callbacks?: undefined;
} | {
    host: string;
    wrap: {
        deref: string;
        get?: undefined;
        set?: undefined;
        has?: undefined;
        delete?: undefined;
        getOrInsert?: undefined;
        getOrInsertComputed?: undefined;
        add?: undefined;
    };
    generic: string[];
    callbacks?: undefined;
})[] | {
    host: string;
    wrap: {
        slice: string;
        grow: string;
    };
    getters: {
        byteLength: string;
        maxByteLength: string;
        growable: string;
    };
    generic: string[];
}[] | ({
    host: string;
    wrap: {
        entries: string;
        keys: string;
        values: string;
        at: string;
        copyWithin: string;
        every: string;
        fill: string;
        filter: string;
        find: string;
        findIndex: string;
        findLast: string;
        findLastIndex: string;
        forEach: string;
        includes: string;
        indexOf: string;
        join: string;
        lastIndexOf: string;
        map: string;
        reverse: string;
        reduce: string;
        reduceRight: string;
        set: string;
        slice: string;
        some: string;
        sort: string;
        subarray: string;
        toReversed: string;
        toSorted: string;
        with: string;
        toLocaleString: string;
        "Symbol.iterator": string;
        toBase64?: undefined;
        setFromBase64?: undefined;
        toHex?: undefined;
        setFromHex?: undefined;
    };
    getters: {
        buffer: string;
        byteLength: string;
        byteOffset: string;
        length: string;
        "Symbol.toStringTag": string;
    };
    callbacks: {
        every: number;
        filter: number;
        find: number;
        findIndex: number;
        findLast: number;
        findLastIndex: number;
        forEach: number;
        map: number;
        reduce: number;
        reduceRight: number;
        some: number;
        sort: number;
        toSorted: number;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        toBase64: string;
        setFromBase64: string;
        toHex: string;
        setFromHex: string;
        entries?: undefined;
        keys?: undefined;
        values?: undefined;
        at?: undefined;
        copyWithin?: undefined;
        every?: undefined;
        fill?: undefined;
        filter?: undefined;
        find?: undefined;
        findIndex?: undefined;
        findLast?: undefined;
        findLastIndex?: undefined;
        forEach?: undefined;
        includes?: undefined;
        indexOf?: undefined;
        join?: undefined;
        lastIndexOf?: undefined;
        map?: undefined;
        reverse?: undefined;
        reduce?: undefined;
        reduceRight?: undefined;
        set?: undefined;
        slice?: undefined;
        some?: undefined;
        sort?: undefined;
        subarray?: undefined;
        toReversed?: undefined;
        toSorted?: undefined;
        with?: undefined;
        toLocaleString?: undefined;
        "Symbol.iterator"?: undefined;
    };
    getters: {
        buffer?: undefined;
        byteLength?: undefined;
        byteOffset?: undefined;
        length?: undefined;
        "Symbol.toStringTag"?: undefined;
    };
    generic: string[];
    callbacks?: undefined;
})[] | {
    host: string;
    wrap: {
        exec: string;
        compile: string;
        test: string;
        "Symbol.match": string;
        "Symbol.matchAll": string;
        "Symbol.replace": string;
        "Symbol.search": string;
        "Symbol.split": string;
    };
    getters: {
        source: string;
        global: string;
        ignoreCase: string;
        multiline: string;
        dotAll: string;
        hasIndices: string;
        sticky: string;
        unicode: string;
        unicodeSets: string;
    };
    generic: string[];
}[] | ({
    host: string;
    wrap: {
        toExponential: string;
        toFixed: string;
        toPrecision: string;
        toString: string;
        valueOf: string;
        toLocaleString: string;
        "Symbol.toPrimitive"?: undefined;
    };
    getters: {
        description?: undefined;
    };
    generic: never[];
} | {
    host: string;
    wrap: {
        toString: string;
        valueOf: string;
        toExponential?: undefined;
        toFixed?: undefined;
        toPrecision?: undefined;
        toLocaleString?: undefined;
        "Symbol.toPrimitive"?: undefined;
    };
    getters: {
        description?: undefined;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        toString: string;
        valueOf: string;
        "Symbol.toPrimitive": string;
        toExponential?: undefined;
        toFixed?: undefined;
        toPrecision?: undefined;
        toLocaleString?: undefined;
    };
    getters: {
        description: string;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        toLocaleString: string;
        toString: string;
        valueOf: string;
        toExponential?: undefined;
        toFixed?: undefined;
        toPrecision?: undefined;
        "Symbol.toPrimitive"?: undefined;
    };
    getters: {
        description?: undefined;
    };
    generic: string[];
})[] | ({
    host: string;
    wrap: {
        load: string;
        store: string;
        add: string;
        sub: string;
        and: string;
        or: string;
        xor: string;
        exchange: string;
        compareExchange: string;
        isLockFree: string;
        wait: string;
        waitAsync: string;
        notify: string;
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
})[])[];
export default _default;
//# sourceMappingURL=index.d.mts.map