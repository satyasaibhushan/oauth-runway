import { readFileSync } from "node:fs";
import { Guide, type Timing } from "../../src/lib/guide-schema";

export const sendScope = "https://www.googleapis.com/auth/gmail.send";
export const readScope = "https://www.googleapis.com/auth/gmail.readonly";
export const estimate = (startEvent = "submission"): Timing =>
  ({ kind: "provider-estimate", sourceIds: ["google-verification"], startEvent });

export function savedGuide(slug: string): Guide {
  return Guide.parse(JSON.parse(readFileSync(`data/guides/${slug}.json`, "utf8")));
}

export function routedGuide(): Guide {
  const guide = savedGuide("gmail");
  // Model the eight legacy requirement slots; the fixture authors its own routes below.
  guide.requirements = guide.requirements.slice(0, 8);
  guide.composio = {
    slug: "GMAIL", managedOAuth: true, authScheme: "OAUTH2", managedScopes: [sendScope], customScopes: [sendScope, readScope],
  };
  guide.requirements[0] = { ...guide.requirements[0], owner: "devops", highRejectionRisk: true };
  guide.routes = [{
    id: "send-only", label: "Send mail", summary: "Send a user-composed message.", default: true,
    production: { ...guide.production, days: { min: 2, max: 10 }, submitStepId: "submit",
      timing: estimate(), decisionOwner: "Google", reviewRequired: true },
    excludeStepIds: ["casa", "recertify"], excludeRequirementIndices: [6],
    scopes: [sendScope], managedEligible: true,
    testModeWarning: { label: "Testing mode", detail: "Testing authorizations expire in seven days.", expiresAfterDays: 7 },
    phases: [],
  }, {
    id: "restricted-server", label: "Restricted read", summary: "Read mail for a user-directed feature.",
    scopes: [readScope], renewal: "both",
    production: { ...guide.production, days: null, reviewRequired: true, decisionOwner: "Google", submitStepId: "submit" },
    includeStepIds: ["pick-scopes", "submit", "casa", "recertify"], includeRequirementIndices: [0, 6],
  }];
  guide.aiPolicy = {
    status: "restricted", summary: "Google limits model data use.", detail: "Use Gmail data with permission for a user-directed feature.",
    evidence: { status: "sourced", sourceIds: ["google-userdata-policy"] },
  };
  guide.reviewContact = { label: "Google verification support", url: "https://support.google.com/cloud/answer/13463073", email: "review@google.com" };
  guide.rejectionReasons = [{
    id: "scope", symptom: "Scope mismatch", cause: "The consent screen requests another scope.", fix: "Match the requested scope and resubmit.",
    stepId: "submit", requirementIndexes: [0], evidence: { status: "sourced", sourceIds: ["google-verification"] },
  }];
  guide.oauthProbe = {
    probedAt: "2026-12-01T00:00:00Z", issuer: "https://accounts.google.com",
    discoveryUrl: "https://accounts.google.com/.well-known/openid-configuration",
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth?prompt=consent&scope=old&scope=older&state=placeholder",
    tokenEndpoint: "https://oauth2.googleapis.com/token", pkceSupported: true, scopesSupportedCount: 0,
  };
  return guide;
}
