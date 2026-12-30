import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { actionFor, addressText, networkText, parseNetwork, parseRules, type RuleAction } from "./networks";

const canonical = (input: string) => {
  const network = parseNetwork(input);
  return network && networkText(network);
};

describe("parseNetwork and networkText", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    [" 203.0.113.7 ", "203.0.113.7"],
    ["203.0.113.7/32", "203.0.113.7"],
    ["203.0.113.7/24", "203.0.113.0/24"],
    ["203.0.113.255/25", "203.0.113.128/25"],
    ["255.255.255.255/1", "128.0.0.0/1"],
    ["198.51.100.1/0", "0.0.0.0/0"],
    ["2001:DB8:0:0:0:0:0:1", "2001:db8::1"],
    ["2001:db8::1/128", "2001:db8::1"],
    ["2001:db8:1:2:3:4:5:6/64", "2001:db8:1:2::/64"],
    ["2001:db8:ffff::/33", "2001:db8:8000::/33"],
    ["2001:db8::1:0:0:1", "2001:db8::1:0:0:1"],
    ["::/0", "::/0"],
    ["::1", "::1"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["::FFFF:cb00:7107", "203.0.113.7"],
    ["::ffff:203.0.113.7/120", "203.0.113.0/24"],
    ["::ffff:0:0/96", "0.0.0.0/0"],
    ["64:ff9b::203.0.113.7", "64:ff9b::cb00:7107"],
  ])("reads %s as %s", (input, output) => {
    expect(canonical(input)).toBe(output);
    expect(canonical(output)).toBe(output);
  });

  it.each([
    "", "/", "/24", "unknown", "203.0.113", "203.0.113.256", "010.0.0.1", "203.0.113.7/", "203.0.113.7/33",
    "203.0.113.7/-1", "203.0.113.7/2 4", "203.0.113.7/24/1", "203.0.113.7/x", "2001:db8::/129", "2001:db8:::1",
    "fe80::1%eth0", "fe80::1%eth0/64", "::ffff:203.0.113.7/24", "example.com",
  ])("refuses %j", (input) => {
    expect(canonical(input)).toBeNull();
  });
});

describe("addressText", () => {
  it("drops the zone, and gives null for text that is not an address", () => {
    expect(addressText("fe80::1%eth0")).toBe("fe80::1");
    expect(addressText("::ffff:192.0.2.1")).toBe("192.0.2.1");
    expect(addressText("unknown")).toBeNull();
    expect(addressText("")).toBeNull();
    expect(addressText("192.0.2.0/24")).toBeNull();
  });
});

describe("actionFor", () => {
  const rules = (...rows: [string, RuleAction][]) => parseRules(rows.map(([network, action]) => ({ network, action })));

  it("gives null with no rule for the address", () => {
    expect(actionFor([], "203.0.113.7")).toBeNull();
    expect(actionFor(rules(["203.0.113.0/24", "deny"]), "203.0.114.0")).toBeNull();
    expect(actionFor(rules(["203.0.113.0/24", "deny"]), "203.0.112.255")).toBeNull();
  });

  it("lets the most specific network win, in any order, and the exact address beat a range", () => {
    const rows: [string, RuleAction][] = [
      ["203.0.0.0/16", "deny"],
      ["203.0.113.0/24", "allow"],
      ["203.0.113.128/25", "deny"],
      ["203.0.113.200", "allow"],
    ];
    for (const list of [rules(...rows), rules(...rows.toReversed())]) {
      expect(actionFor(list, "203.0.1.1")).toBe("deny");
      expect(actionFor(list, "203.0.113.1")).toBe("allow");
      expect(actionFor(list, "203.0.113.129")).toBe("deny");
      expect(actionFor(list, "203.0.113.200")).toBe("allow");
    }
  });

  it("matches IPv6, and an IPv4-mapped address as IPv4", () => {
    const list = rules(["2001:db8::/32", "deny"], ["2001:db8:1::/48", "allow"], ["203.0.113.0/24", "deny"]);
    expect(actionFor(list, "2001:DB8:2::1")).toBe("deny");
    expect(actionFor(list, "2001:db8:1::1")).toBe("allow");
    expect(actionFor(list, "2001:db9::1")).toBeNull();
    expect(actionFor(list, "::ffff:203.0.113.7")).toBe("deny");
  });

  it("keeps IPv4 and IPv6 apart", () => {
    expect(actionFor(rules(["::/0", "deny"]), "203.0.113.7")).toBeNull();
    expect(actionFor(rules(["::/0", "deny"]), "::ffff:203.0.113.7")).toBeNull();
    expect(actionFor(rules(["0.0.0.0/0", "deny"]), "2001:db8::1")).toBeNull();
    expect(actionFor(rules(["0.0.0.0/0", "deny"]), "203.0.113.7")).toBe("deny");
  });

  it("never denies a client with no usable address", () => {
    const list = rules(["0.0.0.0/0", "deny"], ["::/0", "deny"]);
    for (const ip of ["unknown", "", "garbage"]) {
      expect(actionFor(list, ip)).toBeNull();
    }
  });

  it("leaves out a row that is not a network", () => {
    expect(rules(["nonsense", "deny"], ["203.0.113.7", "deny"])).toHaveLength(1);
  });
});

describe("SPUNServer's copies", () => {
  it.each(["networks.ts", "refusallog.ts"])("%s is the same file", (name) => {
    const server = path.join(__dirname, "../../../server/src", name);
    expect(readFileSync(server, "utf8")).toBe(readFileSync(path.join(__dirname, name), "utf8"));
  });
});
