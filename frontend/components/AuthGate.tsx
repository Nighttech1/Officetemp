"use client";

import { useEffect, useState } from "react";
import { ApiError, clearToken, ensureDevSession, fetchMe, getToken } from "@/lib/api";
import { syncWorkspaceOnLogin } from "@/lib/workspace-sync";
import { loadCompanySignatureLibrary } from "@/lib/signature-sync";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    async function open() {
      try {
        if (process.env.NODE_ENV === "development" && !getToken()) await ensureDevSession();
        if (!getToken()) {
          window.location.replace("/login");
          return;
        }
        const me = await fetchMe();
        if (!active) return;
        sessionStorage.setItem("office_company", me.organization_id);
        await Promise.all([syncWorkspaceOnLogin(), loadCompanySignatureLibrary()]);
        if (active) setReady(true);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          clearToken();
          window.location.replace("/login");
        } else {
          setError(true);
        }
      }
    }
    void open();
    return () => { active = false; };
  }, []);
  if (error) return <p role="alert">Не удалось открыть кабинет. <button onClick={() => location.reload()}>Повторить</button></p>;
  if (!ready) return <p role="status">Открываем кабинет…</p>;
  return <>{children}</>;
}
