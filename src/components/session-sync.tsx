"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const STORAGE_KEY = "pf_session_token";
const HEADER = "x-pf-session";

export function storeSessionToken(token: unknown) {
  if (typeof token !== "string" || !token) return;
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {}
}

export function clearSessionToken() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function readSessionToken() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

let fetchPatched = false;

function installFetchPatch() {
  if (fetchPatched || typeof window === "undefined") return;
  fetchPatched = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const token = readSessionToken();
    if (!token) return original(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let sameOrigin = false;
    try {
      sameOrigin = new URL(url, window.location.href).origin === window.location.origin;
    } catch {}
    if (!sameOrigin) return original(input, init);
    const baseHeaders = input instanceof Request ? input.headers : undefined;
    const headers = new Headers(init?.headers ?? baseHeaders);
    if (!headers.has(HEADER)) headers.set(HEADER, token);
    if (input instanceof Request) {
      return original(new Request(input, { ...init, headers }));
    }
    return original(input, { ...init, headers });
  };
}

export function SessionSync() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    installFetchPatch();
  }, []);

  useEffect(() => {
    const isAuthPage = pathname === "/sign-in" || pathname === "/sign-up";
    if (!isAuthPage) {
      try {
        sessionStorage.removeItem("pf_session_resumed");
      } catch {}
      return;
    }
    if (!readSessionToken()) return;
    try {
      if (sessionStorage.getItem("pf_session_resumed")) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      sessionStorage.setItem("pf_session_resumed", "1");
    } catch {}
    router.replace("/dashboard");
  }, [pathname, router]);

  return null;
}
