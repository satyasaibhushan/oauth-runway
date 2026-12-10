"use client";

import { useEffect, useState } from "react";
import type { Guide } from "@/lib/guide-schema";

export type AppConfig = { appName: string; appDomain: string; redirectUri: string };
export type LocalReviewDetails = { ownerInbox: string; caseId: string };
type ConfigFields = Partial<AppConfig & LocalReviewDetails>;
type ConfigField = keyof ConfigFields;
const identityFields = ["appName", "appDomain"] as const;
const appFields = [...identityFields, "redirectUri"] as const;
const identityKey = "$app";
const reviewFields = ["ownerInbox", "caseId"] as const;

export const APP_NAME_PLACEHOLDER = "[your app name]";
export const CONFIG_KEY = "runway.config.v1";
export const DEFAULT_REDIRECT_URI = "https://backend.composio.dev/api/v1/auth-apps/add";

const unsafe = /[\p{Cc}\u2028\u2029]/u;
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function configDomain(value: string): string | null {
  try {
    const https = /^https:\/\//i.test(value);
    const origin = https ? value.slice(8) : value;
    if (!/^[^\s:/?#@\\%]+\/?$/u.test(origin) || (!https && origin.endsWith("/"))) return null;
    const host = new URL(`https://${origin}`).hostname.toLowerCase();
    const validHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
    return host.length <= 253 && validHost.test(host) ? host : null;
  } catch {
    return null;
  }
}

export function validRedirectUri(value: string): boolean {
  if (!/^https?:\/\//i.test(value) || /[\s#\\]/u.test(value) || unsafe.test(value) ||
      /^https?:\/\/[^/?]*@/i.test(value)) return false;
  try {
    const url = new URL(value);
    const rawHost = /^http:\/\/(\[[^\]]+\]|[^:/?]+)(?::\d+)?(?=[/?]|$)/i.exec(value)?.[1]?.toLowerCase();
    return Boolean(url.hostname && !url.username && !url.password &&
      (url.protocol === "https:" || (url.protocol === "http:" && rawHost && localHosts.has(rawHost))));
  } catch {
    return false;
  }
}

export function validateConfig(fields: ConfigFields):
  { config: AppConfig; errors: Partial<Record<keyof AppConfig, string>> } {
  const errors: Partial<Record<keyof AppConfig, string>> = {};
  const name = fields.appName?.trim() || "";
  const domain = fields.appDomain?.trim() || "";
  const redirect = fields.redirectUri?.trim() || "";
  if (unsafe.test(fields.appName ?? "") || [...name].length > 80) errors.appName = "Use up to 80 characters without control characters.";
  const appDomain = domain && configDomain(domain);
  if ((domain && !appDomain) || unsafe.test(fields.appDomain ?? "")) errors.appDomain = "Enter a domain or an HTTPS origin without a port.";
  if ((redirect && !validRedirectUri(redirect)) || unsafe.test(fields.redirectUri ?? "")) errors.redirectUri = "Enter an HTTPS callback, or an HTTP loopback callback for local testing.";
  return {
    config: {
      appName: errors.appName ? "" : name,
      appDomain: errors.appDomain ? "" : appDomain || "",
      redirectUri: errors.redirectUri ? DEFAULT_REDIRECT_URI : redirect || DEFAULT_REDIRECT_URI,
    },
    errors,
  };
}

function validateReviewDetails(fields: ConfigFields) {
  const ownerInbox = fields.ownerInbox?.trim() ?? "";
  const caseId = fields.caseId?.trim() ?? "";
  const errors: Partial<Record<keyof LocalReviewDetails, string>> = {};
  if (unsafe.test(fields.ownerInbox ?? "") || ownerInbox.length > 254 ||
      (ownerInbox && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(ownerInbox))) {
    errors.ownerInbox = "Enter an email address.";
  }
  if (unsafe.test(fields.caseId ?? "") || [...caseId].length > 120) errors.caseId = "Use up to 120 characters on one line.";
  return { details: { ownerInbox: errors.ownerInbox ? "" : ownerInbox, caseId: errors.caseId ? "" : caseId }, errors };
}

function validatedFields(fields: ConfigFields) {
  const app = validateConfig(fields);
  const review = validateReviewDetails(fields);
  return { config: app.config, details: review.details, errors: { ...app.errors, ...review.errors } };
}

export function parseConfig(raw: string | null): Record<string, ConfigFields> {
  const result: Record<string, ConfigFields> = Object.create(null);
  try {
    const data: unknown = raw ? JSON.parse(raw) : null;
    if (!data || typeof data !== "object" || Array.isArray(data)) return result;
    result[identityKey] = {};
    const hasIdentity = Object.hasOwn(data, identityKey);
    for (const [slug, fields] of Object.entries(data)) {
      if ((slug !== identityKey && !/^[a-z0-9-]+$/.test(slug)) || !fields || typeof fields !== "object") continue;
      const values: ConfigFields = {};
      for (const key of [...appFields, ...reviewFields]) {
        if (typeof fields[key] === "string") values[key] = fields[key];
      }
      const { config, details, errors } = validatedFields(values);
      const identity = result[identityKey];
      // Legacy storage has one identity per guide. Keep the first valid value for each field.
      if (slug === identityKey || !hasIdentity) {
        for (const key of identityFields) if (!identity[key] && !errors[key] && config[key]) identity[key] = config[key];
      }
      if (slug === identityKey) continue;
      const local = Object.fromEntries((["redirectUri", ...reviewFields] as const).filter((key) =>
        !errors[key] && values[key]?.trim()).map((key) => [key, { ...config, ...details }[key]]));
      if (Object.keys(local).length) result[slug] = local;
    }
  } catch {
    // Invalid storage starts with defaults.
  }
  return result;
}

let memoryConfig: Record<string, ConfigFields> | undefined;

function readConfig() {
  if (memoryConfig) return memoryConfig;
  try { return parseConfig(window.localStorage.getItem(CONFIG_KEY)); }
  catch { return parseConfig(null); }
}

export function configForGuide(store: ReturnType<typeof parseConfig>, slug: string): ConfigFields {
  return { ...store[identityKey], ...store[slug] };
}

export function useAppConfig(guide: Pick<Guide, "slug">) {
  const [draft, setDraft] = useState<ConfigFields>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setDraft(configForGuide(readConfig(), guide.slug));
    setReady(true);
  }, [guide.slug]);
  const { config, details, errors } = validatedFields(draft);
  const setField = (key: ConfigField, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    const next = validatedFields({ [key]: value });
    if (next.errors[key]) return;
    const store = readConfig();
    const scope = key === "appName" || key === "appDomain" ? identityKey : guide.slug;
    const fields = { ...store[scope] };
    if (value.trim()) fields[key] = { ...next.config, ...next.details }[key];
    else delete fields[key];
    if (scope === identityKey || Object.keys(fields).length) store[scope] = fields;
    else delete store[scope];
    try {
      window.localStorage.setItem(CONFIG_KEY, JSON.stringify(store));
      memoryConfig = undefined;
    } catch {
      memoryConfig = store;
    }
  };
  const artifactConfig = { ...config };
  for (const key of appFields) if (errors[key]) artifactConfig[key] = draft[key] ?? "";
  return { ready, draft, config, artifactConfig, details, errors, setField };
}
