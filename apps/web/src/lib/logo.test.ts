import { describe, expect, it } from "vitest";
import { isLogoDataUrl, isLogoType, markColourOf } from "./logo.ts";

const pixels = (...colours: [number, number, number, number][]) =>
  new Uint8ClampedArray(colours.flat());

describe("the colour of a logo's mark (KO-103)", () => {
  it("is the average of the visible pixels", () => {
    expect(markColourOf(pixels([14, 116, 144, 255], [14, 116, 144, 255]))).toBe("#0e7490");
    expect(markColourOf(pixels([0, 0, 0, 255], [200, 100, 50, 255]))).toBe("#643219");
  });

  it("ignores transparent pixels", () => {
    expect(markColourOf(pixels([255, 255, 255, 0], [37, 99, 235, 255]))).toBe("#2563eb");
  });

  it("is nothing for a picture with nothing visible", () => {
    expect(markColourOf(pixels([10, 10, 10, 0]))).toBeNull();
    expect(markColourOf(new Uint8ClampedArray())).toBeNull();
  });

  it("darkens a pale colour so that the initial stays readable", () => {
    expect(markColourOf(pixels([255, 255, 255, 255]))).toBe("#8c8c8c");
  });

  it("takes PNG, JPEG and WebP pictures only", () => {
    expect(["image/png", "image/jpeg", "image/webp"].every(isLogoType)).toBe(true);
    expect(isLogoType("image/svg+xml")).toBe(false);
    expect(isLogoType("text/html")).toBe(false);
  });

  it("loads a data-URL picture only, never a link", () => {
    expect(isLogoDataUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isLogoDataUrl("https://tracker.example/pixel.png")).toBe(false);
    expect(isLogoDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(false);
    expect(isLogoDataUrl("javascript:alert(1)")).toBe(false);
  });
});
