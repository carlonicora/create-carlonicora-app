// MUST stay the first import: it populates process.env for everything below.
// See src/load-env.ts for why this is an import and not an inline statement.
import "./load-env";

import * as path from "path";

import { bootstrap } from "@carlonicora/nestjs-neo4jsonapi";

import config from "src/config/config";
import { FeaturesModules } from "./features/features.modules";
import { getOpenApiConfig } from "./openapi/openapi.config";

// Queue configuration is now via baseConfig.chunkQueues in config/config.ts
bootstrap({
  appModules: [FeaturesModules],
  i18n: {
    fallbackLanguage: "en",
    path: path.join(__dirname, "i18n"),
  },
  config: config,
  contentExtension: {
    additionalRelationships: [],
  },
  // The web app's (public-help) reader reads GET public/howtos/*, unauthenticated:
  // without these routes every help page answers 404. Every guide not marked draft
  // becomes world-readable.
  howTo: { publicRoutes: true },
  // Self-service account deletion, 7-day grace; library default is off.
  accountDeletion: {},
  // Assistant skills (company skills, global skills, /name triggers). Library default is off.
  skill: {},
  // Offline mode: the replay marker and the offline-change-sets service. The receiving
  // route is src/features/essentials/offline-change-set. Library default is off.
  offline: { changeSets: true },
  // Every session request is checked against the caller's role in the token's
  // company; a write route with no @ModuleACL section stops the boot.
  permissions: { enforce: true },
  openApi: getOpenApiConfig(),
});
