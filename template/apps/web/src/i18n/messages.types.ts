import type { MessageKeys, NestedKeyOf } from "next-intl";
import type libraryEn from "@carlonicora/nextjs-jsonapi/messages/en.json";
import type en from "../../messages/en.json";

// The runtime merges the library's messages under the app's (src/i18n/request.ts),
// so the message type is both together.
export type AppMessages = typeof libraryEn & typeof en;

// Any leaf key: what `t()` accepts with no namespace.
export type MessageKey = MessageKeys<AppMessages, NestedKeyOf<AppMessages>>;

// A key under `entities.*`, e.g. "companies". Modules name their entity at runtime,
// so a module name becomes an EntityName only after `t.has` confirms the key.
type Entities = AppMessages["entities"];
export type EntityName = { [K in keyof Entities]: Entities[K] extends string ? K : never }[keyof Entities] & string;

// The type of `t` from `useTranslations()` with no namespace. Never write
// `ReturnType<typeof useTranslations>`: with the namespace left open, TypeScript
// expands every namespace × key pair and runs out of memory on large message files.
export type Translator = ReturnType<typeof import("next-intl").useTranslations<never>>;
