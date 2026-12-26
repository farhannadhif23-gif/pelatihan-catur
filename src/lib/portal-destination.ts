export function portalDestination(value: string | null | undefined, role: "student" | "admin") {
  const fallback = role === "admin" ? "/admin" : "/learn";
  if (!value) return fallback;
  const [path, query] = value.split("?", 2);
  if (path === "/admin" || path === "/coach") return role === "admin" ? path : fallback;
  if (path !== "/learn") return fallback;

  const incoming = new URLSearchParams(query);
  const allowed = new URLSearchParams();
  for (const key of ["tab", "lesson", "puzzle"]) {
    const entry = incoming.get(key);
    if (entry && /^[a-z0-9_-]{1,128}$/i.test(entry)) allowed.set(key, entry);
  }
  return allowed.size ? `/learn?${allowed}` : "/learn";
}
