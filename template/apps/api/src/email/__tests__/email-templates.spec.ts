import * as fs from "fs";
import * as Handlebars from "handlebars";
import { join } from "path";

// Deep subpath on purpose: importing the package root pulls the whole barrel,
// and with it the LLM services and every module they load, to register three
// Handlebars helpers. The library's "./core/*" export maps this subpath to
// dist/core/email/email.helpers.js, so it resolves under `nodenext`.
import { registerEmailTemplateHelpers } from "@carlonicora/nestjs-neo4jsonapi/core/email/email.helpers";

/**
 * Guards the templates EmailService loads from process.cwd()/templates/email.
 *
 * The partials are the load-bearing part: Handlebars throws on an unregistered
 * partial, so a missing header.hbs breaks every template in this app AND every
 * template that ships inside the library.
 */
const TEMPLATE_ROOT = join(__dirname, "..", "..", "..", "templates", "email");

// The partials print the app's display name, written into them when the app
// was generated; this literal is written with the same value.
const DISPLAY = "{{display}}";

const EXPIRES_AT = "2026-08-09T14:32:05.000Z";
const URL = "https://app.example.test/";

type Fixture = { params: Record<string, unknown>; expectedLink: string };

const FIXTURES: Record<string, Fixture> = {
  activationEmail: {
    params: {
      to: "grace@example.com",
      activationLink: "https://app.example.test/en/activation/abc123",
      expirationDate: "Sun Aug 09 2026",
      expirationTime: "14:32:05 GMT+0000",
      expiresAt: EXPIRES_AT,
      companyName: "Acme Tenancy",
    },
    expectedLink: "https://app.example.test/en/activation/abc123",
  },
  resetEmail: {
    params: {
      to: "grace@example.com",
      resetLink: "https://app.example.test/en/reset/abc123",
      expirationDate: "Sun Aug 09 2026",
      expirationTime: "14:32:05 GMT+0000",
      expiresAt: EXPIRES_AT,
    },
    expectedLink: "https://app.example.test/en/reset/abc123",
  },
  invitationEmail: {
    params: {
      to: "grace@example.com",
      activationLink: "https://app.example.test/en/invitation/abc123",
      expirationDate: "Sun Aug 09 2026",
      expirationTime: "14:32:05 GMT+0000",
      expiresAt: EXPIRES_AT,
      companyName: "Acme Tenancy",
    },
    expectedLink: "https://app.example.test/en/invitation/abc123",
  },
  waitlistConfirmation: {
    params: {
      to: "grace@example.com",
      confirmationLink: "https://app.example.test/en/waitlist/confirm/abc123",
      expirationDate: "Sun Aug 09 2026",
      expirationTime: "14:32:05 GMT+0000",
      expiresAt: EXPIRES_AT,
    },
    expectedLink: "https://app.example.test/en/waitlist/confirm/abc123",
  },
  waitlistInvitation: {
    params: {
      to: "grace@example.com",
      registrationLink: "https://app.example.test/en/register?invite=abc123",
      expirationDate: "Sun Aug 09 2026",
      expirationTime: "14:32:05 GMT+0000",
      expiresAt: EXPIRES_AT,
    },
    expectedLink: "https://app.example.test/en/register?invite=abc123",
  },
  registrationAdminNotification: {
    params: {
      to: "admin@example.com",
      adminName: "Ada",
      userName: "Grace Hopper",
      userEmail: "grace@example.com",
      companyName: "Acme Tenancy",
      activatedAt: EXPIRES_AT,
      dashboardLink: "https://app.example.test/en/administration",
    },
    expectedLink: "https://app.example.test/en/administration",
  },
  waitlistAdminNotification: {
    params: {
      to: "admin@example.com",
      adminName: "Ada",
      userEmail: "grace@example.com",
      confirmedAt: EXPIRES_AT,
      questionnaire: { "How did you hear about us?": "A friend", "Team size?": "5" },
      dashboardLink: "https://app.example.test/en/administration/waitlist",
    },
    expectedLink: "https://app.example.test/en/administration/waitlist",
  },
};

const render = (name: string, params: Record<string, unknown>): string => {
  const source = fs.readFileSync(join(TEMPLATE_ROOT, "en", `${name}.hbs`), "utf8");
  return Handlebars.compile(source)({ url: URL, ...params });
};

const renderPartial = (name: string): string =>
  Handlebars.compile(fs.readFileSync(join(TEMPLATE_ROOT, `${name}.hbs`), "utf8"))({ url: URL });

const squash = (html: string): string => html.replace(/\s+/g, " ").trim();

beforeAll(() => {
  registerEmailTemplateHelpers(Handlebars);
  for (const partial of ["header", "footer"]) {
    Handlebars.registerPartial(partial, fs.readFileSync(join(TEMPLATE_ROOT, `${partial}.hbs`), "utf8"));
  }
});

describe("email partials", () => {
  it.each(["header", "footer"])("%s.hbs exists", (name) => {
    expect(fs.existsSync(join(TEMPLATE_ROOT, `${name}.hbs`))).toBe(true);
  });

  it.each(["header", "footer"])("%s.hbs renders the display name", (name) => {
    expect(renderPartial(name)).toContain(DISPLAY);
  });
});

describe.each(Object.entries(FIXTURES))("%s", (name, fixture) => {
  it("renders without throwing", () => {
    expect(() => render(name, fixture.params)).not.toThrow();
  });

  it("emits a non-empty title", () => {
    const match = render(name, fixture.params).match(/<title>([^<]*)<\/title>/);
    expect(match).not.toBeNull();
    expect(match![1].trim().length).toBeGreaterThan(0);
  });

  it("contains its primary link", () => {
    // The templates use {{link}}, so Handlebars HTML-escapes the URL ("=" becomes "&#x3D;");
    // mail clients decode it back. Compare against the escaped form.
    expect(render(name, fixture.params)).toContain(Handlebars.escapeExpression(fixture.expectedLink));
  });

  it("leaves no unresolved placeholder", () => {
    expect(render(name, fixture.params)).not.toContain("{{");
  });

  it("includes the header and footer partials", () => {
    // Handlebars re-indents a partial to its call site, so compare with
    // whitespace collapsed.
    const html = squash(render(name, fixture.params));
    expect(html).toContain(squash(renderPartial("header")));
    expect(html).toContain(squash(renderPartial("footer")));
  });
});
