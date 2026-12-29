// Auto-maintained by the RBAC UI. Edit via `pnpm dev` + UI, or by hand.

import { RoleId, ModuleId } from "@{{name}}/shared";
import { CoreModuleId, perm, defineRbac } from "@carlonicora/nestjs-neo4jsonapi";
import { MODULE_USER_PATHS } from "../features/rbac/module-relationships.map";

export const rbac = defineRbac<typeof MODULE_USER_PATHS>({
  [ModuleId.Feature]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.Auth]: {
    default: perm.full,
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.User]: {
    default: [perm.read, perm.update("id")],
    [RoleId.CompanyAdministrator]: [perm.create, perm.update, perm.delete],
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.HowTo]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.Notification]: {
    default: [perm.read, perm.update],
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.Role]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.S3]: {
    default: [perm.read],
    [RoleId.CompanyAdministrator]: [perm.create, perm.update, perm.delete],
    [RoleId.Administrator]: perm.full,
  },
  [ModuleId.Company]: {
    default: [perm.read],
    [RoleId.CompanyAdministrator]: [perm.create, perm.update, perm.delete],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.Skill]: {
    default: [perm.read],
    [RoleId.CompanyAdministrator]: [perm.create, perm.update, perm.delete],
    [RoleId.Administrator]: perm.full,
  },
  // ── Library sections the permission gate checks (seeded by 20250901_006) ──
  // The gate has no administrator bypass, so the Administrator is granted each
  // one explicitly.
  // Every member subscribes their own device to push notifications.
  [CoreModuleId.Push]: {
    default: perm.full,
    [RoleId.Administrator]: perm.full,
  },
  // Every member can use the assistant.
  [CoreModuleId.Assistant]: {
    default: perm.full,
    [RoleId.Administrator]: perm.full,
  },
  // Reads reach Stripe: no default read.
  [CoreModuleId.Billing]: {
    default: [],
    [RoleId.CompanyAdministrator]: perm.full,
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.Waitlist]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.EmailAutomation]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.EmailBlast]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
  // Own usage reports are reads.
  [CoreModuleId.TokenUsage]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.AiConnection]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.Audit]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  // GET my-code can mint a code: no default read.
  [CoreModuleId.Referral]: {
    default: [],
    [RoleId.CompanyAdministrator]: perm.full,
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.Content]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.Chunk]: {
    default: [perm.read],
    [RoleId.Administrator]: perm.full,
  },
  // Embedding rebuilds spend AI: administration only.
  [CoreModuleId.KeyConcept]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
  [CoreModuleId.Handbook]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
  // MCP client management and OAuth consent.
  [CoreModuleId.OAuthClient]: {
    default: [],
    [RoleId.CompanyAdministrator]: perm.full,
    [RoleId.Administrator]: perm.full,
  },
  // Mounted only with ANALYTICS_ENABLED=true. Page-view events come from every member.
  [CoreModuleId.Analytics]: {
    default: [perm.create],
    [RoleId.Administrator]: perm.full,
  },
  // Mounted only with bootstrap({ blog: {} }). Public reads need no session.
  [CoreModuleId.Blog]: {
    default: [],
    [RoleId.Administrator]: perm.full,
  },
});
