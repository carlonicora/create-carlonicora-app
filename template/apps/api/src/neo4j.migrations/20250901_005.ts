/**
 * Seeds the (Module) node for the library's skills section (CoreModuleId.Skill),
 * mounted by `bootstrap({ skill: {} })`.
 *
 * The RBAC reconciler (worker boot, after migrations) sets the section's default
 * and role grants from src/rbac/permissions.ts, and it refuses to start when the
 * table names a module with no node. That is why the node is seeded here, with
 * read as its starting value: every member reads the active skills, only the
 * Company Administrator and the Administrator write.
 *
 * Idempotent: moduleQuery MERGEs on the id.
 */
import { Action, MigrationInterface } from "@carlonicora/nestjs-neo4jsonapi";
import { moduleQuery } from "src/neo4j.migrations/queries/migration.queries";

export const migration: MigrationInterface[] = [
  {
    query: moduleQuery,
    queryParams: {
      moduleName: "Skill",
      // CoreModuleId.Skill
      moduleId: "ad3bdb3d-9472-4de8-b080-6046b25118d6",
      featureId: "17036fb0-060b-4c83-a617-f32259819783",
      permissions: JSON.stringify([{ type: Action.Read, value: true }]),
    },
  },
];
