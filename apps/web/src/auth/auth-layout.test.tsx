// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AuthLayout } from "./auth-layout.tsx";
import { PasswordSignIn } from "./password-sign-in.tsx";

test("the sign-in form keeps its handle, password and action", () => {
  const html = renderToStaticMarkup(
    <PasswordSignIn onSecondFactor={() => undefined} redirect={undefined} />,
  );
  expect(html).toContain('id="login-handle"');
  expect(html).toContain('id="login-password"');
  expect(html).toContain("Se connecter");
  expect(html).toContain("m-fld");
});

test("an entry screen carries the hero cat, its title and the form column", () => {
  const html = renderToStaticMarkup(
    <AuthLayout hue={140} title="Ta maison est prête" subtitle="Felis">
      <button type="button" className="m-bt m-go">
        Commencer
      </button>
    </AuthLayout>,
  );
  expect(html).toContain("m-enter m-scr m-wel m-solo m-lg8");
  expect(html).toContain("m-haze");
  expect(html).toContain('style="--h:140"');
  expect(html).toContain("Ta maison est prête");
  expect(html).toContain("m-lgf");
});
