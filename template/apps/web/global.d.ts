import type { AppMessages } from "./src/i18n/messages.types";

// next-intl 4 reads message types from AppConfig.
declare module "next-intl" {
  interface AppConfig {
    Messages: AppMessages;
  }
}
