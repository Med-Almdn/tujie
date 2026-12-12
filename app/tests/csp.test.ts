import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A screen_crop carries its picture as a data: URL; the glass window must be allowed to show it
// (it was blocked once: a broken-image icon where the crop should be).
describe("the glass window's content policy", () => {
  it("allows images from data: URLs", () => {
    const html = readFileSync(join(__dirname, "../src/renderer/highlighter.html"), "utf8");
    expect(html).toMatch(/img-src[^;"]*data:/);
  });
});
