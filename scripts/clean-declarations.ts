/**
 * The last step of `bun run build:lib`: takes the imports kept only for what they do out of the
 * declarations `tsc` writes into `dist/`, such as `import "./styles/order";` and the stylesheets
 * `styles/order.ts` imports. They put the CSS in order in the source, but in a declaration they'd
 * point at stylesheets the package doesn't ship (its CSS is `styles.css`), which an app's TypeScript
 * checking such imports (`noUncheckedSideEffectImports`) refuses. A declaration needs none of them.
 *
 * It also writes out the extension of every relative import (`./action` becomes `./action.js`, a
 * folder `./types/index.js`), as `tsc` keeps them as the source has them, without one. An app whose
 * TypeScript resolves with `moduleResolution` `bundler` finds them either way, but one with `node16`
 * or `nodenext` reads the package as ES modules and finds nothing without them.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const SIDE_EFFECT_IMPORT = /^import ["'][^"']+["'];\r?\n/gm;
// `from "./x"`, `import("./x")` and `declare module "./x"`, the relative specifiers a declaration has,
// `tsc` writing `import("..")` for a type it reaches through a folder's index.
const RELATIVE_SPECIFIER = /((?:from|import\(|module)\s*)(["'])(\.{1,2}(?:\/[^"']*)?)\2/g;

const declarationsIn = (folder: string): string[] =>
    readdirSync(folder).flatMap((name) => {
        const path = join(folder, name);

        if (statSync(path).isDirectory()) {
            return declarationsIn(path);
        }

        return name.endsWith(".d.ts") ? [path] : [];
    });

/** The specifier with its extension, `./x.js` for `./x.d.ts` and `./x/index.js` for a folder. */
const withExtension = (declaration: string, specifier: string): string => {
    if (/\.(?:js|mjs|cjs|json)$/.test(specifier)) {
        return specifier;
    }

    const target = join(dirname(declaration), specifier);

    if (existsSync(`${target}.d.ts`)) {
        return `${specifier}.js`;
    }

    if (existsSync(join(target, "index.d.ts"))) {
        return `${specifier.replace(/\/$/, "")}/index.js`;
    }

    throw new Error(`${declaration} imports "${specifier}", which has no declaration in dist/.`);
};

let cleaned = 0;
let extended = 0;

for (const path of declarationsIn("dist")) {
    const source = readFileSync(path, "utf8");
    let result = source.replace(SIDE_EFFECT_IMPORT, "");

    if (result !== source) {
        cleaned += 1;
    }

    const withoutSideEffects = result;

    result = result.replace(RELATIVE_SPECIFIER, (_, before: string, quote: string, specifier: string) =>
        `${before}${quote}${withExtension(path, specifier)}${quote}`);

    if (result !== withoutSideEffects) {
        extended += 1;
    }

    if (result !== source) {
        // A declaration left with nothing is still a module, as the file it stands for is.
        writeFileSync(path, result.trim() === "" ? "export {};\n" : result);
    }
}

console.log(`Took the side-effect imports out of ${cleaned} declarations, and wrote out the extensions of ${extended}.`);
