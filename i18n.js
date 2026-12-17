// Localization core: JSON catalogs bundled with the code, BCP 47 locale
// lookup and a small ICU MessageFormat subset built on the platform Intl APIs.
import { readFileSync } from "node:fs";

export const SOURCE_LOCALE = "en-US";
export const SUPPORTED_LOCALES = Object.freeze(["en-US", "sv-SE", "ja-JP"]);

const supportedByKey = new Map(
  SUPPORTED_LOCALES.map((locale) => [locale.toLowerCase(), locale]),
);

/**
 * Picks the locale for a `?locale=` value with RFC 4647 lookup: matching is
 * case-insensitive, and trailing subtags such as Unicode extensions are
 * dropped until a supported locale remains ("ja-JP-u-ca-japanese" → "ja-JP").
 * Missing, malformed and unsupported values, including a bare "sv" or "ja"
 * that names no market, fall back to en-US.
 */
export function resolveLocale(requested) {
  if (typeof requested !== "string") return SOURCE_LOCALE;
  let range;
  try {
    [range] = Intl.getCanonicalLocales(requested.trim());
  } catch {
    return SOURCE_LOCALE; // not a well-formed language tag
  }
  for (let candidate = range.toLowerCase(); ; ) {
    const match = supportedByKey.get(candidate);
    if (match) return match;
    const cut = candidate.lastIndexOf("-");
    if (cut === -1) return SOURCE_LOCALE;
    candidate = candidate.slice(0, cut);
  }
}

const NAME = /[A-Za-z_]\w*/y;
const SELECTOR = /=\d+|[a-z]+/y;
const PLURAL_SELECTOR = /^(?:=\d+|zero|one|two|few|many|other)$/;

/**
 * Parses the ICU MessageFormat subset the catalogs use:
 *   {name}                                     named placeholder
 *   {name, plural, =0 {…} one {…} other {…}}   CLDR plural forms; # is the number
 *   '' and '{…}'                               ICU apostrophe quoting
 * Anything else throws a SyntaxError, so a malformed translation fails at
 * startup and in tests instead of reaching a reader.
 */
export function parseMessage(source) {
  let pos = 0;
  const fail = (problem) => {
    throw new SyntaxError(
      `${problem} at offset ${pos} in ${JSON.stringify(source)}`,
    );
  };
  const skipSpace = () => {
    while (/\s/.test(source[pos] ?? "")) pos += 1;
  };
  const read = (pattern) => {
    pattern.lastIndex = pos;
    const match = pattern.exec(source);
    if (!match) return "";
    pos = pattern.lastIndex;
    return match[0];
  };

  function parseNodes(inPlural) {
    const nodes = [];
    let text = "";
    const flush = () => {
      if (text) nodes.push(text);
      text = "";
    };
    while (pos < source.length) {
      const char = source[pos];
      if (char === "'") {
        pos += 1;
        const next = source[pos];
        if (next === "'") {
          text += "'";
          pos += 1;
        } else if (next === "{" || next === "}" || (inPlural && next === "#")) {
          for (;;) {
            if (pos >= source.length) fail("Unterminated quoted literal");
            if (source[pos] === "'") {
              if (source[pos + 1] !== "'") break;
              pos += 1;
            }
            text += source[pos];
            pos += 1;
          }
          pos += 1; // closing apostrophe
        } else {
          text += "'";
        }
      } else if (char === "{") {
        flush();
        nodes.push(parseArgument());
      } else if (char === "}") {
        break; // the caller decides whether a closing brace belongs here
      } else if (char === "#" && inPlural) {
        flush();
        nodes.push({ type: "pound" });
        pos += 1;
      } else {
        text += char;
        pos += 1;
      }
    }
    flush();
    return nodes;
  }

  function parseArgument() {
    pos += 1; // "{"
    skipSpace();
    const name = read(NAME);
    if (!name) fail("Expected a placeholder name");
    skipSpace();
    if (source[pos] === "}") {
      pos += 1;
      return { type: "argument", name };
    }
    if (source[pos] !== ",") fail(`Expected "," or "}" after {${name}`);
    pos += 1;
    skipSpace();
    const kind = read(NAME);
    if (kind !== "plural") fail(`Unsupported argument type "${kind}"`);
    skipSpace();
    if (source[pos] !== ",") fail(`Expected "," after "plural"`);
    pos += 1;
    const branches = new Map();
    for (;;) {
      skipSpace();
      if (source[pos] === "}") {
        pos += 1;
        break;
      }
      const selector = read(SELECTOR);
      if (!PLURAL_SELECTOR.test(selector)) {
        fail(`Expected a plural form, found "${selector}"`);
      }
      if (branches.has(selector)) fail(`Duplicate plural form "${selector}"`);
      skipSpace();
      if (source[pos] !== "{") fail(`Expected "{" after "${selector}"`);
      pos += 1;
      const nodes = parseNodes(true);
      if (source[pos] !== "}") fail(`Unterminated "${selector}" form`);
      pos += 1;
      branches.set(selector, nodes);
    }
    if (!branches.has("other")) fail(`{${name}} needs an "other" form`);
    return { type: "plural", name, branches };
  }

  const nodes = parseNodes(false);
  if (pos < source.length) fail(`Unexpected "}"`);
  return nodes;
}

const intlByLocale = new Map();
function intlFor(locale) {
  let intl = intlByLocale.get(locale);
  if (!intl) {
    intl = {
      number: new Intl.NumberFormat(locale),
      plural: new Intl.PluralRules(locale),
    };
    intlByLocale.set(locale, intl);
  }
  return intl;
}

function render(nodes, values, intl, pluralValue) {
  let text = "";
  for (const node of nodes) {
    if (typeof node === "string") {
      text += node;
    } else if (node.type === "pound") {
      text += intl.number.format(pluralValue);
    } else {
      if (!Object.hasOwn(values, node.name)) {
        throw new TypeError(`Missing a value for {${node.name}}`);
      }
      const value = values[node.name];
      if (node.type === "argument") {
        // Numbers are quantities and get the reader's digits and grouping;
        // identifiers such as booking or pier numbers are passed as strings.
        text += typeof value === "number" ? intl.number.format(value) : String(value);
      } else {
        if (typeof value !== "number") {
          throw new TypeError(`{${node.name}} selects a plural form and must be a number`);
        }
        const branch =
          node.branches.get(`=${value}`) ??
          node.branches.get(intl.plural.select(value)) ??
          node.branches.get("other");
        text += render(branch, values, intl, value);
      }
    }
  }
  return text;
}

/** Compiles one ICU message for a locale into a function of its named values. */
export function compileMessage(locale, source) {
  const nodes = parseMessage(source);
  const intl = intlFor(locale);
  return (values = {}) => render(nodes, values, intl);
}

function* walk(nodes) {
  for (const node of nodes) {
    if (typeof node === "string") continue;
    yield node;
    if (node.type === "plural") {
      for (const branch of node.branches.values()) yield* walk(branch);
    }
  }
}

const placeholderNames = (nodes) =>
  [...new Set([...walk(nodes)].map((node) => node.name).filter(Boolean))].sort().join(", ");

/**
 * Lists every problem that makes a set of catalogs unsafe to serve: syntax
 * errors, missing or unknown messages, placeholders that differ from the
 * en-US source, and plural forms that do not match the locale's CLDR plural
 * categories. `catalogs` maps a locale to its { id: message } object.
 */
export function checkCatalogs(catalogs) {
  const problems = [];
  const parsed = new Map();
  for (const [locale, catalog] of catalogs) {
    const entries = new Map();
    for (const [id, source] of Object.entries(catalog)) {
      try {
        if (typeof source !== "string") throw new TypeError("message must be a string");
        entries.set(id, parseMessage(source));
      } catch (error) {
        problems.push(`${locale} "${id}": ${error.message}`);
      }
    }
    parsed.set(locale, entries);
  }
  const sourceCatalog = catalogs.get(SOURCE_LOCALE);
  if (!sourceCatalog) return [...problems, `No ${SOURCE_LOCALE} source catalog`];
  const reference = parsed.get(SOURCE_LOCALE);
  for (const [locale, catalog] of catalogs) {
    for (const id of Object.keys(sourceCatalog)) {
      if (!Object.hasOwn(catalog, id)) problems.push(`${locale}: missing message "${id}"`);
    }
    const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    for (const [id, nodes] of parsed.get(locale)) {
      if (!Object.hasOwn(sourceCatalog, id)) {
        problems.push(`${locale}: unknown message "${id}"`);
        continue;
      }
      if (!reference.has(id)) continue; // the source message itself failed to parse
      const actual = placeholderNames(nodes);
      const expected = placeholderNames(reference.get(id));
      if (actual !== expected) {
        problems.push(`${locale} "${id}": placeholders {${actual}} differ from ${SOURCE_LOCALE} {${expected}}`);
      }
      for (const plural of [...walk(nodes)].filter((node) => node.type === "plural")) {
        const forms = [...plural.branches.keys()].filter((form) => !form.startsWith("="));
        const missing = categories.filter((category) => !forms.includes(category));
        const unused = forms.filter((form) => !categories.includes(form));
        if (missing.length > 0) {
          problems.push(`${locale} "${id}": {${plural.name}} lacks plural forms ${missing.join(", ")}`);
        }
        if (unused.length > 0) {
          problems.push(`${locale} "${id}": {${plural.name}} has forms ${unused.join(", ")} that ${locale} never selects`);
        }
      }
    }
  }
  return problems;
}

// Catalogs ship with the code and are read once at startup; nothing is
// fetched while serving. A broken or incomplete catalog stops the server here.
const catalogs = new Map(
  SUPPORTED_LOCALES.map((locale) => [
    locale,
    JSON.parse(readFileSync(new URL(`./locales/${locale}.json`, import.meta.url), "utf8")),
  ]),
);
const problems = checkCatalogs(catalogs);
if (problems.length > 0) {
  throw new Error(`Invalid message catalogs:\n- ${problems.join("\n- ")}`);
}
const compiled = new Map(
  [...catalogs].map(([locale, catalog]) => [
    locale,
    new Map(Object.entries(catalog).map(([id, source]) => [id, compileMessage(locale, source)])),
  ]),
);

/** Formats catalog message `id` for a supported locale with named values. */
export function formatMessage(locale, id, values) {
  const format = compiled.get(locale)?.get(id);
  if (!format) throw new RangeError(`No message "${id}" for locale "${locale}"`);
  return format(values);
}
