/**
 * Seeds what the request permission check needs (`permissions: { enforce: true }`
 * in src/main.ts): a (Module) node for every library section that no earlier
 * migration seeded (20250901_002 seeds Auth, Company, Feature, Notification,
 * Role, S3, User and HowTo; 20250901_005 seeds Skill).
 *
 * Without these nodes the boot audit refuses to start the api and the worker
 * ("section id(s) referenced by @ModuleACL have no (:Module) node"). Analytics and
 * Blog are off by default; they are seeded so that switching them on needs no migration.
 *
 * The permissions written here are only the starting value. The RBAC reconciler
 * (worker boot, after migrations) sets every section's default and role grants
 * from apps/api/src/rbac/permissions.ts, and refuses to start when that table
 * names a module with no node.
 *
 * Idempotent: `moduleQuery` MERGEs on the id.
 */
import { Action, CoreModuleId, MigrationInterface } from "@carlonicora/nestjs-neo4jsonapi";
import { moduleQuery } from "src/neo4j.migrations/queries/migration.queries";

const CORE_FEATURE_ID = "17036fb0-060b-4c83-a617-f32259819783";
const FULL = JSON.stringify([
  { type: Action.Create, value: true },
  { type: Action.Read, value: true },
  { type: Action.Update, value: true },
  { type: Action.Delete, value: true },
]);
const READ_ONLY = JSON.stringify([{ type: Action.Read, value: true }]);
const CREATE_ONLY = JSON.stringify([{ type: Action.Create, value: true }]);
const NONE = JSON.stringify([]);

export const sectionModules: { name: string; id: string; permissions: string }[] = [
  { name: "Assistant", id: CoreModuleId.Assistant, permissions: FULL },
  { name: "Billing", id: CoreModuleId.Billing, permissions: NONE },
  { name: "Waitlist", id: CoreModuleId.Waitlist, permissions: NONE },
  { name: "EmailAutomation", id: CoreModuleId.EmailAutomation, permissions: NONE },
  { name: "EmailBlast", id: CoreModuleId.EmailBlast, permissions: NONE },
  { name: "TokenUsage", id: CoreModuleId.TokenUsage, permissions: READ_ONLY },
  { name: "AiConnection", id: CoreModuleId.AiConnection, permissions: NONE },
  { name: "Audit", id: CoreModuleId.Audit, permissions: READ_ONLY },
  { name: "Push", id: CoreModuleId.Push, permissions: FULL },
  { name: "Referral", id: CoreModuleId.Referral, permissions: NONE },
  { name: "Content", id: CoreModuleId.Content, permissions: READ_ONLY },
  { name: "Chunk", id: CoreModuleId.Chunk, permissions: READ_ONLY },
  { name: "KeyConcept", id: CoreModuleId.KeyConcept, permissions: NONE },
  { name: "Handbook", id: CoreModuleId.Handbook, permissions: NONE },
  { name: "OAuthClient", id: CoreModuleId.OAuthClient, permissions: NONE },
  { name: "Analytics", id: CoreModuleId.Analytics, permissions: CREATE_ONLY },
  { name: "Blog", id: CoreModuleId.Blog, permissions: NONE },
];

export const migration: MigrationInterface[] = sectionModules.map((module) => ({
  query: moduleQuery,
  queryParams: {
    moduleName: module.name,
    moduleId: module.id,
    featureId: CORE_FEATURE_ID,
    permissions: module.permissions,
  },
}));
