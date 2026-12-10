"use client";

import { useEffect, useState } from "react";
import type { Guide } from "@/lib/guide-schema";

export type AppConfig = { appName: string; appDomain: string; redirectUri: string };
type ConfigFields = Partial<AppConfig>;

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

export function validateConfig(fields: ConfigFields, guide: Pick<Guide, "name">):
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
      appName: errors.appName ? guide.name : name || guide.name,
      appDomain: errors.appDomain ? "" : appDomain || "",
      redirectUri: errors.redirectUri ? DEFAULT_REDIRECT_URI : redirect || DEFAULT_REDIRECT_URI,
    },
    errors,
  };
}

export function parseConfig(raw: string | null): Record<string, ConfigFields> {
  const result: Record<string, ConfigFields> = Object.create(null);
  try {
    const data: unknown = raw ? JSON.parse(raw) : null;
    if (!data || typeof data !== "object" || Array.isArray(data)) return result;
    for (const [slug, fields] of Object.entries(data)) {
      if (!/^[a-z0-9-]+$/.test(slug) || !fields || typeof fields !== "object") continue;
      const values: ConfigFields = {};
      for (const key of ["appName", "appDomain", "redirectUri"] as const) {
        if (typeof fields[key] === "string") values[key] = fields[key];
      }
      const { config, errors } = validateConfig(values, { name: "" });
      const clean = Object.fromEntries(Object.entries(config).filter(([key]) =>
        !errors[key as keyof AppConfig] && Boolean(values[key as keyof AppConfig]?.trim())));
      if (Object.keys(clean).length) result[slug] = clean;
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

export function useAppConfig(guide: Pick<Guide, "name" | "slug">) {
  const [draft, setDraft] = useState<ConfigFields>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setDraft(readConfig()[guide.slug] ?? {});
    setReady(true);
  }, [guide.slug]);
  const { config, errors } = validateConfig(draft, guide);
  const setField = (key: keyof AppConfig, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    const next = validateConfig({ [key]: value }, guide);
    if (next.errors[key]) return;
    const store = readConfig();
    const fields = { ...store[guide.slug] };
    if (value.trim()) fields[key] = next.config[key];
    else delete fields[key];
    if (Object.keys(fields).length) store[guide.slug] = fields;
    else delete store[guide.slug];
    try {
      window.localStorage.setItem(CONFIG_KEY, JSON.stringify(store));
      memoryConfig = undefined;
    } catch {
      memoryConfig = store;
    }
  };
  const artifactConfig = { ...config };
  for (const key of Object.keys(errors) as (keyof AppConfig)[]) artifactConfig[key] = draft[key] ?? "";
  return { ready, draft, config, artifactConfig, errors, setField };
}
