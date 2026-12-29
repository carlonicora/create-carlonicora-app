import { RbacModule } from "@carlonicora/nestjs-neo4jsonapi";
import { Module } from "@nestjs/common";
import { OfflineChangeSetModule } from "src/features/essentials/offline-change-set/offline-change-set.module";
import { SearchModule } from "src/features/essentials/search/search.module";
import { MODULE_USER_PATHS } from "src/features/rbac/module-relationships.map";
import { rbac } from "src/rbac/permissions";
import { RBAC_IMPORT_LINES } from "src/rbac/rbac-import-lines";
import moduleIds from "../rbac/module-id.map.json";

@Module({
  imports: [
    SearchModule,
    OfflineChangeSetModule,
    RbacModule.register({
      moduleUserPaths: MODULE_USER_PATHS,
      rbac,
      moduleIds,
      importLines: RBAC_IMPORT_LINES,
      devMode: process.env.NODE_ENV !== "production",
    }),
  ],
})
export class FeaturesModules {}
