/**
 * Module IDs as seeded in apps/api/src/neo4j.migrations/20250901_002.ts.
 * Authoritative identity for the (Module) nodes in Neo4j.
 *
 * Feature modules register their entity descriptors using these IDs — NOT by
 * name — so renames in the migration never silently desync the catalog.
 *
 * Keep this file in sync with the migration file. Add a new entry here for
 * every business module you introduce, then run `pnpm build-module-id-map`
 * and `pnpm generate:rbac-paths` in apps/api.
 */
export const ModuleId = {
  // Framework modules (20250901_002.ts)
  Auth: "035fe8a6-d467-40c0-9d1d-6a87f0dd286e",
  Company: "f9e77c8f-bfd1-4fd4-80b0-e1d891ab7113",
  Feature: "025fdd23-2803-4360-9fd9-eaa3612c2e23",
  Notification: "9259d704-c670-4e77-a3a1-a728ffc5be3d",
  Role: "9f6416e6-7b9b-4e1a-a99f-833191eca8a9",
  S3: "db41ba46-e171-4324-8845-99353eba8568",
  User: "04cfc677-0fd2-4f5e-adf4-2483a00c0277",
  HowTo: "6f975207-0df3-4c0d-b541-ed5dc04487b2",
  // Library Assistant skills (20250901_005.ts)
  Skill: "ad3bdb3d-9472-4de8-b080-6046b25118d6",
  // Library sections the permission gate checks (20250901_006.ts)
  Assistant: "1d30b63e-c5e9-46a4-b26e-91ad397c75af",
  Billing: "8db0b573-9ba3-48c9-8a2d-6f093d339048",
  Waitlist: "ceed89c9-54ee-4168-9a41-045ccabbe822",
  EmailAutomation: "ac29ede6-6c80-4e99-9e88-732cc3efb946",
  EmailBlast: "5d8e2b7a-3c41-4f6e-9a12-7b0c4e8d2f63",
  TokenUsage: "15fba3d5-4637-4fa4-8d30-b33227ddba43",
  AiConnection: "73960c40-4501-4aae-a3f1-c187b6a6af8c",
  Audit: "445cf50b-2a5c-4c73-83a1-2f23e9989a59",
  Push: "b7abe58f-908d-4fb7-893e-9584dff17c70",
  Referral: "d792daf3-2296-46ae-9408-daf9c122029a",
  Content: "bd6d9360-c816-4e8a-aabe-d5ca03408067",
  Chunk: "3b60a9ff-e511-4683-9411-f1a11a80b498",
  KeyConcept: "f69f5384-d4aa-4001-920d-95d8fa572198",
  Handbook: "7b04d088-3512-4554-852a-c26804e618ec",
  OAuthClient: "f7812e20-16d6-44a0-bcd5-2b47a44808e9",
  Analytics: "a057a946-f835-4b7e-bf11-226308d230b5",
  Blog: "c1d0e6a2-4b8f-4f3e-9a7d-2e5b8c6f1a90",
} as const;

export type ModuleId = (typeof ModuleId)[keyof typeof ModuleId];
