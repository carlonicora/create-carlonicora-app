/**
 * The permissions-file header: the import lines written at the top of
 * `permissions.ts` by both `scripts/rbac-dump.ts` and the dev RBAC editor.
 */
export const RBAC_IMPORT_LINES: string[] = [
  `import { RoleId, ModuleId } from "@{{name}}/shared";`,
  `import { CoreModuleId, perm, defineRbac } from "@carlonicora/nestjs-neo4jsonapi";`,
  `import { MODULE_USER_PATHS } from "../features/rbac/module-relationships.map";`,
];
