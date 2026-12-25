import { expect, test } from "vitest";
import config from "../tailwind.config.js";

// Tailwind silently drops a class whose colour is not in the config, which
// leaves the element invisible or unstyled.
test("every theme colour used in the app is defined", () => {
  const files = import.meta.glob("./**/*.jsx", { query: "?raw", import: "default", eager: true });
  const used = new Set(Object.values(files).flatMap((source) => source.match(/\b(?:primary|accent|ink)-\d{2,3}\b/g) || []));
  const { colors } = config.theme.extend;

  const missing = [...used].filter((name) => {
    const [family, shade] = name.split("-");
    return !colors[family][shade];
  });

  expect(used.size).toBeGreaterThan(0);
  expect(missing).toEqual([]);
});
