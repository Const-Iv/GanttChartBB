import { expect, it } from "vitest";
import { importPrompt, loadChoices, topics, route } from "./importReview";

it("keeps the import review isolated and only authorizes explicit choices", () => {
  expect(importPrompt(loadChoices(null))).toBe("");
  const saved = loadChoices(JSON.stringify({people:{enabled:true,comment:"Сверить план"}, cuts:{enabled:false,comment:"Не включать"}, unknown:{enabled:true,comment:"X"}}));
  expect(Object.keys(saved)).toEqual(["people","cuts"]);
  const prompt = importPrompt(saved);
  expect(prompt).toContain(route);
  expect(prompt).toContain("Сверить план");
  expect(prompt).not.toContain("Не включать");
  expect(prompt).toContain("20261224-092348-8bf3");
  for (const topic of topics) expect(prompt.includes(topic.option)).toBe(topic.id === "people");
});
