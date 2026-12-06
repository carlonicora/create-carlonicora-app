#!/usr/bin/env node
/**
 * Translation Validation Script
 *
 * Validates that all translation keys used in the codebase exist in EVERY locale file
 * under messages/ (en.json, it.json, ...). Reports missing keys as errors with file
 * locations.
 *
 * - Static keys (`t("a.b")`, `t('a.b')`, ``t(`a.b`)``) must resolve to a leaf message.
 * - Dynamic template-literal keys (``t(`a.b.${x}`)``, ``t(`a.${x}.label`)``) are turned
 *   into a pattern (each `${...}` matches one key segment fragment) and at least one
 *   leaf message in the locale must match it. A dynamic key whose static parts match
 *   nothing is reported.
 *
 * Usage: pnpm validate-translations
 */

import fs from "fs";
import { createRequire } from "node:module";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MESSAGES_DIR = path.join(__dirname, "../messages");
const SRC_PATH = path.join(__dirname, "../src");
const PACKAGES_PATH = path.join(__dirname, "../../../packages");
const LIBRARY_MESSAGES_DIR = path.dirname(
  createRequire(import.meta.url).resolve("@carlonicora/nextjs-jsonapi/messages/en.json"),
);

// Patterns to match translation usage
const USE_TRANSLATIONS_PATTERN = /useTranslations\(\s*["']([^"']*)["']\s*\)/g;
const USE_TRANSLATIONS_NO_NS_PATTERN = /useTranslations\(\s*\)/g;
const T_CALL_PATTERN = /\bt\(\s*["']([^"']+)["']/g;
const T_TEMPLATE_CALL_PATTERN = /\bt\(\s*`([^`]+)`/g;
const GET_TRANSLATIONS_PATTERN = /getTranslations\(\s*["']([^"']*)["']\s*\)/g;

// Dynamic keys whose value set is defined by the backend at runtime, not by any enum
// in this repo, so there is nothing to validate statically. Keep this list short and
// justify every entry.
const DYNAMIC_KEY_ALLOWLIST = new Set([
  // nextjs-jsonapi Notification component: `notificationType` comes from the API and
  // this app's backend currently emits no in-app notification types.
  "notification.${notification.notificationType}.title",
  "notification.${notification.notificationType}.buttons.action",
]);

// Keys the library renders but each app must provide itself (its name, its product
// copy, its own entities): no library fallback. Copied verbatim from the library's
// scripts/validate-messages.mjs.
const APP_PROVIDED_KEYS = [
  /^common\.title$/, // the app's own name
  /^common\.description$/, // the app's own tagline
  /^auth\.login_description$/, // the app's product pitch on the login page
  /^auth\.register_description$/, // the app's product pitch on the register page
  /^features\.assistant\.composer_placeholder$/, // names what the app's assistant knows about
  /^features\.assistant\.starters\./, // example questions about the app's own domain
  /^features\.assistant\.empty_state\.subtitle$/, // says what the app's assistant knows about
  /^auth\.gdpr\.marketing_consent$/, // a consent must name who sends the news: the app
  /^billing\.ui\.wizard\.errors\.discount_sold_out$/, // names who to contact: the app
  // The app's own entities (CommonDeleter / RecentPagesNavigator render
  // `entities.${type}` for any module). Only the library's own entities ship.
  /^entities\.(?!(?:assistants|companies|howtos|rbac|roles|skills|users)(?:\.|$))/,
  // Token-usage operation types an app backend defines (operation-label.ts: the
  // app supplies this vocabulary, unknown types render raw). Only the types the
  // backend library emits, plus its customer/platform scopes, ship.
  /^token_usage\.types\.(?!(?:analyser|blogSummary|blogTranslation|communitySummariser|counterpartIdentificator|customer|decision|documentAi|embedding|ethicist|graphCreator|imageAnalysis|imageGeneration|operator|platform|responder|retrievalEval|strategy|summariser|textGeneration|transcription)$)/,
  // Their optional explanations (operation-label.ts operationDescription): same
  // rule, only the library-emitted types ship one.
  /^token_usage\.type_descriptions\.(?!(?:analyser|blogSummary|blogTranslation|communitySummariser|counterpartIdentificator|decision|documentAi|embedding|ethicist|graphCreator|imageAnalysis|imageGeneration|operator|responder|retrievalEval|strategy|summariser|textGeneration|transcription)$)/,
];

const isAppProvided = (key) => APP_PROVIDED_KEYS.some((pattern) => pattern.test(key));

/**
 * Recursively get all keys from a nested object
 */
function getAllKeys(obj, prefix = "") {
  const keys = new Set();

  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;

    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      const nestedKeys = getAllKeys(value, fullKey);
      nestedKeys.forEach((k) => keys.add(k));
    } else {
      keys.add(fullKey);
    }
  }

  return keys;
}

/**
 * Escape a string for literal use inside a RegExp
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Turn a template-literal key (`a.${x}.label`) into a RegExp matching full leaf keys.
 * Returns null when the template cannot be parsed reliably (nested template literals).
 */
function dynamicKeyToRegExp(template) {
  const parts = [];
  let index = 0;
  while (index < template.length) {
    const start = template.indexOf("${", index);
    if (start === -1) {
      parts.push(escapeRegExp(template.slice(index)));
      break;
    }
    parts.push(escapeRegExp(template.slice(index, start)));
    let depth = 1;
    let cursor = start + 2;
    while (cursor < template.length && depth > 0) {
      if (template[cursor] === "{") depth++;
      else if (template[cursor] === "}") depth--;
      cursor++;
    }
    if (depth !== 0) return null;
    parts.push("[^.]+");
    index = cursor;
  }
  return new RegExp(`^${parts.join("")}$`);
}

/**
 * Leaf keys of the library's messages/<locale>.json, or null when the library does not
 * ship that locale
 */
function libraryKeys(locale) {
  const file = path.join(LIBRARY_MESSAGES_DIR, `${locale}.json`);
  if (!fs.existsSync(file)) return null;
  return getAllKeys(JSON.parse(fs.readFileSync(file, "utf-8")));
}

/**
 * Check if a key exists in the translations
 */
function keyExists(usage, validKeys) {
  if (!usage.dynamic) {
    return validKeys.has(usage.key);
  }

  if (DYNAMIC_KEY_ALLOWLIST.has(usage.key)) return true;

  const pattern = dynamicKeyToRegExp(usage.key);
  if (!pattern) return true;
  for (const validKey of validKeys) {
    if (pattern.test(validKey)) return true;
  }
  return false;
}

/**
 * Extract translation keys from a single file
 */
function extractKeysFromFile(filePath) {
  const content = fs.readFileSync(filePath, "utf-8");
  const usages = [];

  // Find all useTranslations calls with namespaces in this file
  const namespaces = [];

  // Match useTranslations("namespace")
  let match;
  const contentForNamespace = content;

  // Reset regex
  USE_TRANSLATIONS_PATTERN.lastIndex = 0;
  while ((match = USE_TRANSLATIONS_PATTERN.exec(contentForNamespace)) !== null) {
    const lineNumber = content.substring(0, match.index).split("\n").length;
    namespaces.push({ namespace: match[1], line: lineNumber });
  }

  // Match useTranslations() without namespace
  USE_TRANSLATIONS_NO_NS_PATTERN.lastIndex = 0;
  while ((match = USE_TRANSLATIONS_NO_NS_PATTERN.exec(contentForNamespace)) !== null) {
    const lineNumber = content.substring(0, match.index).split("\n").length;
    namespaces.push({ namespace: "", line: lineNumber });
  }

  // Match getTranslations("namespace") for server components
  GET_TRANSLATIONS_PATTERN.lastIndex = 0;
  while ((match = GET_TRANSLATIONS_PATTERN.exec(contentForNamespace)) !== null) {
    const lineNumber = content.substring(0, match.index).split("\n").length;
    namespaces.push({ namespace: match[1], line: lineNumber });
  }

  // If no useTranslations found but t() is used, assume no namespace
  if (namespaces.length === 0) {
    namespaces.push({ namespace: "", line: 0 });
  }

  const activeNamespaceAt = (lineNumber) => {
    let activeNamespace = "";
    for (const ns of namespaces) {
      if (ns.line <= lineNumber) {
        activeNamespace = ns.namespace;
      }
    }
    return activeNamespace;
  };

  const addUsage = (key, index, dynamic) => {
    const lineNumber = content.substring(0, index).split("\n").length;
    const activeNamespace = activeNamespaceAt(lineNumber);
    usages.push({
      key: activeNamespace ? `${activeNamespace}.${key}` : key,
      file: filePath,
      line: lineNumber,
      dynamic,
    });
  };

  // Find all t("key") / t('key') calls
  T_CALL_PATTERN.lastIndex = 0;
  while ((match = T_CALL_PATTERN.exec(content)) !== null) {
    // Plain-quoted strings cannot interpolate; a "{" means this is not a key
    if (match[1].includes("{")) continue;
    addUsage(match[1], match.index, false);
  }

  // Find all t(`key`) and t(`prefix.${expr}.suffix`) calls
  T_TEMPLATE_CALL_PATTERN.lastIndex = 0;
  while ((match = T_TEMPLATE_CALL_PATTERN.exec(content)) !== null) {
    const key = match[1];
    const dynamic = key.includes("${");
    if (!dynamic && key.includes("{")) continue;
    // A key that is nothing but an interpolation carries no static information
    if (dynamic && /^\$\{[^]*\}$/.test(key) && dynamicKeyToRegExp(key)?.source === "^[^.]+$") continue;
    addUsage(key, match.index, dynamic);
  }

  return usages;
}

/**
 * Recursively find all TypeScript/JavaScript files
 */
function findSourceFiles(dir, files = []) {
  if (!fs.existsSync(dir)) {
    return files;
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === ".next" ||
        entry.name === "coverage" ||
        entry.name === "__tests__" ||
        entry.name === "tests"
      ) {
        continue;
      }
      findSourceFiles(fullPath, files);
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx") &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".spec.tsx") &&
      !entry.name.endsWith(".d.ts")
    ) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Main validation function
 */
function validateTranslations() {
  const localeFiles = fs.existsSync(MESSAGES_DIR)
    ? fs.readdirSync(MESSAGES_DIR).filter((name) => name.endsWith(".json")).sort()
    : [];

  if (localeFiles.length === 0) {
    console.error(`Error: No translation files found in ${MESSAGES_DIR}`);
    process.exit(1);
  }

  const locales = localeFiles.map((name) => {
    const translations = JSON.parse(fs.readFileSync(path.join(MESSAGES_DIR, name), "utf-8"));
    const validKeys = getAllKeys(translations);
    console.log(`Loaded ${validKeys.size} translation keys from ${name}`);
    // A key is present for a locale when it is in the app file, the library's file for
    // that locale, or the library's en.json (app-provided keys: the app file only).
    const libraryValidKeys = new Set([...(libraryKeys(path.basename(name, ".json")) ?? []), ...libraryKeys("en")]);
    return { name, validKeys, libraryValidKeys };
  });
  console.log("");

  const sourceFiles = [
    ...findSourceFiles(SRC_PATH),
    ...findSourceFiles(path.join(PACKAGES_PATH, "nextjs-jsonapi/src")),
  ];

  console.log(`Scanning ${sourceFiles.length} source files...\n`);

  const allUsages = [];

  for (const file of sourceFiles) {
    const usages = extractKeysFromFile(file);
    allUsages.push(...usages);
  }

  const missingKeys = [];
  const checkedKeys = new Set();

  for (const usage of allUsages) {
    checkedKeys.add(usage.key);

    const missingIn = locales
      .filter(
        (locale) =>
          !keyExists(usage, locale.validKeys) &&
          (isAppProvided(usage.key) || !keyExists(usage, locale.libraryValidKeys)),
      )
      .map((locale) => locale.name);
    if (missingIn.length > 0) {
      missingKeys.push({ ...usage, missingIn });
    }
  }

  return {
    missingKeys,
    totalKeysChecked: checkedKeys.size,
  };
}

// Run validation
const result = validateTranslations();

console.log(`Checked ${result.totalKeysChecked} unique translation keys\n`);

if (result.missingKeys.length > 0) {
  console.error("Missing translation keys found:\n");

  const byFile = new Map();
  for (const missing of result.missingKeys) {
    const existing = byFile.get(missing.file) || [];
    existing.push(missing);
    byFile.set(missing.file, existing);
  }

  for (const [file, usages] of byFile) {
    const relativePath = path.relative(process.cwd(), file);
    console.error(`  ${relativePath}:`);
    for (const usage of usages) {
      console.error(`    Line ${usage.line}: "${usage.key}"${usage.dynamic ? " (dynamic)" : ""} missing in ${usage.missingIn.join(", ")}`);
    }
    console.error("");
  }

  console.error(`Total: ${result.missingKeys.length} missing key(s)\n`);
  process.exit(1);
} else {
  console.log("All translation keys are valid!\n");
  process.exit(0);
}
