/** Bind browser caches to the organization returned by the authenticated /me endpoint. */
export function companyKey(key: string): string {
  const org = typeof window === "undefined" ? null : sessionStorage.getItem("office_company");
  return org ? `${key}:${org}` : `${key}:signed-out`;
}
