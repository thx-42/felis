import type { SafeItemSummary } from "@felis/shared";
import { expect, test } from "vitest";
import { itemsToImport, readExport } from "./import-csv.ts";

const chrome = `name,url,username,password,note
www.sncf-connect.com,https://www.sncf-connect.com/login,camille,"a,b ",
Vide,https://exemple.fr,camille,,`;
const bitwarden = `folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp
,,login,Énergie & Cie,,,0,"https://energie.example,https://autre.example",camille,secret,JBSWY3DPEHPK3PXP`;
const onePassword = `\uFEFFTitle,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes
Netflix,https://netflix.com,camille,pw,,false,false,,`;

test("reads the exports of the usual password managers", () => {
  expect(readExport(chrome)).toEqual([
    {
      title: "www.sncf-connect.com",
      site: "www.sncf-connect.com",
      username: "camille",
      password: "a,b ",
      totp: "",
    },
  ]);
  expect(readExport(bitwarden)[0]).toMatchObject({
    site: "energie.example",
    password: "secret",
    totp: "JBSWY3DPEHPK3PXP",
  });
  expect(readExport(onePassword)[0]).toMatchObject({ title: "Netflix" });
});

test("names each login, opens none to agents and skips those already there", () => {
  const known = {
    kind: "login",
    name: "netflix",
    subtitle: "camille",
    sites: ["netflix.com"],
  } as SafeItemSummary;
  const logins = [
    ...readExport(onePassword),
    ...readExport(bitwarden),
    ...readExport(onePassword).map((one) => ({ ...one, username: "léo" })),
  ];
  const { items, already } = itemsToImport(logins, [known], "mine");
  expect(already).toBe(1);
  expect(items.map((item) => item.name)).toEqual(["energie-cie", "netflix-2"]);
  expect(items.every((item) => !item.allAgents)).toBe(true);
});
