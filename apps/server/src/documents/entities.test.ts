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
