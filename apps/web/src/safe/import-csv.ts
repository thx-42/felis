import {
  loginFieldsSchema,
  type SafeItemSummary,
  type SaveSafeItem,
  siteSchema,
} from "@felis/shared";
import Papa from "papaparse";

/** What the exports of the usual password managers call each column. */
const columns = {
  title: ["title", "name"],
  site: ["url", "login_uri", "website", "urls"],
  username: ["username", "login_username", "email", "login"],
  password: ["password", "login_password"],
  totp: ["otpauth", "login_totp", "otp", "totp"],
} as const;

export type ImportedLogin = {
  title: string;
  site: string;
  username: string;
  password: string;
  totp: string;
};

/** The logins of an export (1Password, Bitwarden, Chrome…); lines without a password are left out. */
export function readExport(text: string): ImportedLogin[] {
  const { data } = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (name) =>
      name
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase(),
  });
  return data.flatMap((row) => {
    const pick = (key: keyof typeof columns) =>
      columns[key].map((name) => row[name]?.trim()).find(Boolean) ?? "";
    const login = {
      title: pick("title"),
      site: hostOf(pick("site")),
      username: pick("username"),
      // Never trimmed: a space may be part of a password.
      password: row.password ?? row.login_password ?? "",
      totp: pick("totp"),
    };
    return login.password === "" ? [] : [login];
  });
}

/** Bitwarden joins several addresses with commas: the first one is kept. */
function hostOf(address: string): string {
  const first = address.split(",")[0]?.trim() ?? "";
  if (first === "") return "";
  const url = first.includes("://") ? first : `https://${first}`;
  const host = URL.canParse(url) ? new URL(url).host : "";
  return siteSchema.safeParse(host).data ?? "";
}

/** The name agents call it by: `sncf-connect` for www.sncf-connect.com. */
export function nameFor(login: ImportedLogin, taken: ReadonlySet<string>) {
  const source = login.title || login.site.replace(/^www\./, "") || "import";
  const slug =
    source
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "import";
  if (!taken.has(slug)) return slug;
  let next = 2;
  while (taken.has(`${slug}-${next}`)) next += 1;
  return `${slug}-${next}`;
}

/** What to create: nothing already there twice, and no agent may use it yet. */
export function itemsToImport(
  logins: readonly ImportedLogin[],
  known: readonly SafeItemSummary[],
  safeId: string,
): { items: SaveSafeItem[]; already: number } {
  const key = (username: string, site: string) => `${username}\n${site}`;
  const there = new Set(
    known.flatMap((item) =>
      item.kind === "login"
        ? (item.sites.length === 0 ? [item.name] : item.sites).map((site) =>
            key(item.subtitle, site),
          )
        : [],
    ),
  );
  const taken = new Set<string>(known.map((item) => item.name));
  const items: SaveSafeItem[] = [];
  let already = 0;
  for (const login of logins) {
    const place = key(login.username, login.site || nameFor(login, new Set()));
    const fields = loginFieldsSchema.safeParse({
      kind: "login",
      username: login.username,
      password: login.password,
      totp: login.totp,
    });
    if (there.has(place) || !fields.success) {
      already += 1;
      continue;
    }
    there.add(place);
    const name = nameFor(login, taken);
    taken.add(name);
    items.push({
      safeId,
      name,
      description: login.title.slice(0, 500),
      sites: login.site === "" ? [] : [login.site],
      allAgents: false,
      agentIds: [],
      fields: fields.data,
    });
  }
  return { items, already };
}
