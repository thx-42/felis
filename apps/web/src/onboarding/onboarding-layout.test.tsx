// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { OnboardingLayout, Steps } from "./onboarding-layout.tsx";

test("the step bar marks only the steps behind", () => {
  const first = renderToStaticMarkup(<Steps step={1} />);
  expect(first).toContain("Étape 1 sur 4");
  expect(first.match(/<i /g)).toHaveLength(4);
  expect(first).not.toContain('class="m-f"');

  const third = renderToStaticMarkup(<Steps step={3} />);
  expect(third.match(/class="m-f"/g)).toHaveLength(2);
});

test("the onboarding screen keeps its title and form column", () => {
  const html = renderToStaticMarkup(
    <OnboardingLayout step={2} title="Qui fait penser tes agents ?" wide>
      <p>Choix</p>
    </OnboardingLayout>,
  );
  expect(html).toContain("m-enter m-scr m-wel m-solo m-lg8 m-wide");
  expect(html).toContain("Étape 2 sur 4");
  expect(html).toContain("Qui fait penser tes agents ?");
  expect(html).toContain("m-lgf");
});
