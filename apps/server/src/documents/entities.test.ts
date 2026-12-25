import { expect, test } from "vitest";
import { entities, personName } from "./entities.ts";

test("French street variants, duplicate words and phones converge", () => {
  const values = (s: string) => entities(s, "file").map((v) => v.value);
  expect(values("12 r. rue des Lilás, 77000 MELUN")).toEqual([
    "12 rue lilas 77000",
  ]);
  const home = ["12 rue lilas 77000"];
  expect(values("12, rue Rue de lilas, 77000 Melun, FRANCE")).toEqual(home);
  expect(values("12 RUE DE LA LILAS\nClient : 94023146 77000 MELUN")).toEqual(
    home,
  );
  expect(values("8 av. du Pré 77000 Melun")).toEqual(
    values("8 avenue du pre, 77000 Melun"),
  );
  expect(values("06 00 00 00 00")).toEqual(["+33600000000"]);
  expect(values("+33 (0)6.00.00.00.00")).toEqual(["+33600000000"]);
  expect(personName("M. MARTIN Paul")).toEqual(personName("Paul Martin"));
  expect(personName("M. et Mme MARTIN").value).toBe("couple:martin");
});

test("an amount keeps its value whatever marks its thousands", () => {
  const amount = (text: string) =>
    entities(text, "file", "Montant").find((one) => one.kind === "money")
      ?.value;
  expect(amount("1.234,56 €")).toBe("1234.56EUR");
  expect(amount("1,234.56 €")).toBe("1234.56EUR");
  expect(amount("1 234 567,8 €")).toBe("1234567.8EUR");
  expect(amount("1,234,567 €")).toBe("1234567EUR");
  expect(amount("0,125 €")).toBe("0.125EUR");
  expect(amount("42 €")).toBe("42EUR");
});
