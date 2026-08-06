type SearchParamsReader = {
  get: (name: string) => string | null;
};

type AuthLogoutVisibilityInput = {
  pathname: string;
  searchParams: SearchParamsReader;
  basePath?: string;
};

const normalizeBasePath = (basePath: string): string => {
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === "/") return "";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.replace(/\/+$/, "");
};

const normalizePathname = (pathname: string, basePath: string): string => {
  const resolvedPathname = pathname.trim() || "/";
  const normalizedBasePath = normalizeBasePath(basePath);
  const pathWithoutBase = normalizedBasePath && resolvedPathname === normalizedBasePath
    ? "/"
    : normalizedBasePath && resolvedPathname.startsWith(`${normalizedBasePath}/`)
      ? resolvedPathname.slice(normalizedBasePath.length)
      : resolvedPathname;

  return pathWithoutBase.replace(/\/+$/, "") || "/";
};

export const shouldShowAuthLogout = ({
  pathname,
  searchParams,
  basePath = "",
}: AuthLogoutVisibilityInput): boolean => {
  if (normalizePathname(pathname, basePath) !== "/") return false;
  if (searchParams.get("projectId")?.trim()) return false;
  return searchParams.get("new") !== "1";
};
