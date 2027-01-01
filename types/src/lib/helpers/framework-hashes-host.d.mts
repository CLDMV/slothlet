/**
 * The copies the `node` arm reads `src/` with (see `frameworkHashesFromSrc` there) and the `browser` arm makes its
 * empty list with: one read, of what this file took at its load.
 * @returns {object} The copies.
 * @internal
 *
 * @example
 * const { map } = frameworkHashCopies();
 */
export function frameworkHashCopies(): object;
/**
 * The file the condition resolves supplies the list it holds (#2020). The first supply stands: the instance build's
 * component walk imports every file under `lib/helpers/` directly by its path — the `browser` file of this split among
 * them, under Node too — and the empty list its top level would supply must not stand the one the condition's file
 * supplied down (#1756). Once one file of the split has supplied, a later one supplies nothing.
 * @param {Map<string, Array<string>>} suppliedList - The list, by path from the folder holding `lib/`, with `/`.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkHashes(new Map());
 */
export function useFrameworkHashes(suppliedList: Map<string, Array<string>>): void;
/**
 * Register the read of the list on disk, which the `node` arm of the split makes: the check of a file of slothlet's
 * own that first loads after the decision was sealed and misses the list the process loaded reads the list on disk
 * once, on that mismatching late load and never on a call path, and a build swapped in under the running process
 * holds the file's hash — the feature the file carries refuses with `SLOTHLET_UPGRADED_ON_DISK` until the process
 * restarts (#1756, #2111). In development the list is the tree itself, so the read is the walk again; in the built
 * copy it is this split's list file, read as it is on the disk now.
 * @param {function(string): Array<string>|null} reader - The read, from a path relative to the folder holding `lib/`
 *   to the hashes the list on disk holds for it, or null when it holds nothing for the path or cannot be read.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkHashDiskReader((path) => diskList.get(path));
 */
export function useFrameworkHashDiskReader(reader: (arg0: string) => Array<string> | null): void;
/**
 * Register the maker of the framework's own errors, which `lib/errors` makes as it loads: the check throws the
 * upgrade refusal through it, so the error carries the code's translated message like every error of the
 * framework's own. This file imports nothing of slothlet's (see {@link frameworkHashCopies}), so the maker comes
 * here instead of the error class.
 * @param {function(string): Error} maker - The maker, from the feature the refusal names to the error to throw.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkHashErrorMaker((feature) => new SlothletError("SLOTHLET_UPGRADED_ON_DISK", { feature }));
 */
export function useFrameworkHashErrorMaker(maker: (arg0: string) => Error): void;
/**
 * Register the hardened reader of stack frames, which `lib/helpers/stack-read` is as it loads: the check reads the
 * frame it judges through it from then on, so code that replaced `Error.prepareStackTrace` or
 * `Error.captureStackTrace` after that file loaded changes nothing the check reads — the reader holds the frame
 * budget and the formatter on a `vm` realm of slothlet's own, which no module's code is handed. Until it registered
 * — the earliest files of the split, which load before any module's code can run — the check reads the frame
 * directly, through the copies this file took at its load.
 * @param {function(function(Error, Array<object>): unknown, object): {value: unknown}|null} reader - The reader:
 *   what `stack-read.mjs` exports as `readStack`.
 * @returns {void}
 * @internal
 *
 * @example
 * useFrameworkStackReader(readStack); // stack-read registers itself as it loads
 */
export function useFrameworkStackReader(reader: (arg0: (arg0: Error, arg1: Array<object>) => unknown, arg1: object) => {
    value: unknown;
} | null): void;
/**
 * Run the load-time check with this file as the frame it judges: the direct caller of the check is this wrapper,
 * so the frame the read takes is this file's own. The files of the split that supply the list call it after they
 * supplied, since while this file's body ran the list was not supplied yet and the check would have said nothing
 * (#1756).
 * @returns {void}
 * @internal
 *
 * @example
 * checkHostFrameworkScript(); // this file's own script, compared with the list
 */
export function checkHostFrameworkScript(): void;
/**
 * The list the condition's file supplied: a path (relative to the folder holding `lib/`, with `/`) to the hashes a
 * script compiled from that file hashes to — the raw bytes, the text decoded as UTF-8, and the text without a
 * byte-order mark.
 * @returns {Map<string, Array<string>>} The list.
 * @internal
 *
 * @example
 * frameworkHashList(); // the list the condition's file supplied
 */
export function frameworkHashList(): Map<string, Array<string>>;
/**
 * Whether the source of slothlet's own was transformed on its way in (#1756): any file of slothlet's own whose
 * running script is none the list holds for it set this at its load, so a loader — or a hook registered before it
 * loaded — compiles the framework's files from another source, and the pinned comparison would read every frame of
 * slothlet's own as evaluated code. The frames of slothlet's own are taken by their path then, as under vitest's
 * runner. The decision is made once, from the files that load before the first instance starts loading modules (see
 * {@link sealFrameworkSource}): a file loading after it that runs in a script the list does not hold for it is
 * foreign for its own frames alone, which the pinned comparison reads from the hashes the build wrote — and when the
 * list on disk holds its hash, the feature the file carries refuses with `SLOTHLET_UPGRADED_ON_DISK` until the
 * process restarts (#1756, #2111). Nothing it reads stands this down.
 * @returns {boolean} True when the source was transformed.
 * @internal
 *
 * @example
 * frameworkSourceTransformed(); // whether the comparison is stood down
 */
export function frameworkSourceTransformed(): boolean;
/**
 * Seal the source decision (see {@link frameworkSourceTransformed}): from here on, nothing a file of slothlet's own
 * loading later reads into it — its frames answer from the hashes the build wrote for its path, as every frame does.
 * The first instance seals it when it starts loading modules, before any module file is imported.
 * @returns {void}
 * @internal
 *
 * @example
 * sealFrameworkSource(); // the decision stands as the loads up to now made it
 */
export function sealFrameworkSource(): void;
/**
 * Whether the runner's own compiles run the code (#714): vitest's worker is on the global and holds the modules it
 * evaluated, so the files of slothlet's own run in the runner's compiles and no script hash answers for them. The
 * load-time check stands down for this (see {@link checkFrameworkScript}), and so does every caller-script
 * comparison (see `ownCallerScript` in `#helpers/instance-imports`): under the runner the frames of slothlet's own
 * answer by their path, as they did before the pinned comparison.
 * @returns {boolean} True when the runner's own compiles run the code.
 * @internal
 *
 * @example
 * frameworkRunnerCompiles(); // true under vitest's runner
 */
export function frameworkRunnerCompiles(): boolean;
/**
 * The load-time check every file of slothlet's own runs when it loads (#1756): the script the file's own code runs in
 * is compared with the hashes the list holds for the file. While the decision is open — the files loading before the
 * first instance starts loading modules — one the list does not hold stands the comparison down for the whole run: a
 * loader compiled the file's code from another source, and the pinned comparison would read every frame of slothlet's
 * own as evaluated code. Once the decision is sealed (see {@link sealFrameworkSource}) nothing stands it down: the
 * file loading then answers for its own frames alone, and one whose hash the list on disk holds — a build swapped in
 * under the running process — refuses the feature the file carries with `SLOTHLET_UPGRADED_ON_DISK` until the process
 * restarts (#1756, #2111). A file in neither list is foreign for its own frames with no error.
 *
 * The frame is read through {@link readCallerSite}, and the caller's own frame is the one compared: the file that
 * called this at its top level. The read runs through the hardened reader of stack frames where that registered (see
 * {@link useFrameworkStackReader}), so nothing a module's code did to the engine's stack settings reaches it.
 *
 * The check says nothing — and the pinned comparison stays — for a file that reports no script hash, a stack that
 * cannot be read, and wherever the runner's own compiles run the code (#714): the walk decides those by their path as
 * it did before the pinned comparison.
 * @returns {void}
 * @internal
 *
 * @example
 * checkFrameworkScript(); // this file's own script, compared with the list at its load
 */
export function checkFrameworkScript(): void;
//# sourceMappingURL=framework-hashes-host.d.mts.map