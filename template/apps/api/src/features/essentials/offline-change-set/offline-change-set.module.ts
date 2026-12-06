import { OfflineChangeSetModule as LibraryOfflineChangeSetModule } from "@carlonicora/nestjs-neo4jsonapi";
import { Module } from "@nestjs/common";
import { OfflineChangeSetController } from "src/features/essentials/offline-change-set/controllers/offline-change-set.controller";

/**
 * The receiving route of offline mode (`bootstrap({ offline: { changeSets: true } })`):
 * the web app sends the changes queued while offline to POST offline-change-sets.
 * The library owns the service and the stored change sets; the route lives in the
 * app because its permission area is the app's.
 */
@Module({
  imports: [LibraryOfflineChangeSetModule],
  controllers: [OfflineChangeSetController],
})
export class OfflineChangeSetModule {}
