import { describe, expect, test } from "vitest";
import { createLanGuard, lanRulesScript } from "./lan-guard.ts";

describe("lanRulesScript", () => {
  const script = lanRulesScript();
  const lines = script.split("\n");

  test("drops every private range from cut bridges, on the way out", () => {
    for (const range of [
      "10.0.0.0/8",
      "172.16.0.0/12",
      "192.168.0.0/16",
      "169.254.0.0/16",
      "100.64.0.0/10",
    ]) {
      expect(lines).toContain(
        `iptables -C DOCKER-USER -i chp+ -d ${range} -j DROP 2>/dev/null || iptables -I DOCKER-USER -i chp+ -d ${range} -j DROP`,
      );
    }
  });

  test("keeps the host unreachable from cut bridges but for replies", () => {
    const accept = lines.indexOf(
      "iptables -A FELIS-LAN -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT",
    );
    const drop = lines.indexOf("iptables -A FELIS-LAN -j DROP");
    expect(accept).toBeGreaterThan(lines.indexOf("iptables -F FELIS-LAN"));
    expect(drop).toBeGreaterThan(accept);
    expect(lines).toContain(
      "iptables -C INPUT -i chp+ -j FELIS-LAN 2>/dev/null || iptables -I INPUT -i chp+ -j FELIS-LAN",
    );
  });

  test("adds a rule only when -C does not find it", () => {
    const inserts = lines.filter((line) => / -I /.test(line));
    expect(inserts.length).toBe(9);
    for (const line of inserts) expect(line).toMatch(/ -C .* \|\| /);
  });

  test("keeps the host unreachable from cut bridges over IPv6 too", () => {
    expect(lines).toContain(
      "{ ip6tables -A FELIS-LAN -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT; } 2>/dev/null || true",
    );
    expect(lines).toContain(
      "{ ip6tables -A FELIS-LAN -j DROP; } 2>/dev/null || true",
    );
    expect(lines).toContain(
      "{ ip6tables -C INPUT -i chp+ -j FELIS-LAN 2>/dev/null || ip6tables -I INPUT -i chp+ -j FELIS-LAN; } 2>/dev/null || true",
    );
  });

  test("stops on an IPv4 failure but never on IPv6", () => {
    expect(lines[0]).toBe("set -e");
    const v6 = lines.filter((line) => line.includes("ip6tables"));
    expect(
      v6
        .filter((line) => line.includes(" -d "))
        .map((line) => line.match(/-d (\S+)/)?.[1]),
    ).toEqual(["fc00::/7", "fe80::/10"]);
    for (const line of v6) expect(line).toMatch(/\|\| true$/);
  });
});

describe("createLanGuard", () => {
  test("sets the rules once, then reports the machine isolated", async () => {
    let runs = 0;
    const guard = createLanGuard(
      async () => {
        runs += 1;
      },
      () => undefined,
    );
    expect(await Promise.all([guard.ensure(), guard.ensure()])).toEqual([
      true,
      true,
    ]);
    expect(await guard.ensure()).toBe(true);
    expect(await guard.isolated()).toBe(true);
    expect(runs).toBe(1);
  });

  test("reports a failure, then tries again at the next start", async () => {
    const failures: unknown[] = [];
    let fail = true;
    const guard = createLanGuard(
      async () => {
        if (fail) throw new Error("no iptables");
      },
      (error) => failures.push(error),
    );
    expect(await guard.ensure()).toBe(false);
    expect(await guard.isolated()).toBe(false);
    expect(failures).toHaveLength(1);
    fail = false;
    expect(await guard.ensure()).toBe(true);
    expect(await guard.isolated()).toBe(true);
  });
});
