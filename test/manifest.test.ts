// @vitest-environment node
import { describe, expect, it } from "vitest";

import manifest from "../manifest.json";

describe("extension manifest", () => {
  it("opens options as a full page without the embedded close control", () => {
    expect(manifest.options_ui).toEqual({
      page: "options.html",
      open_in_tab: true,
    });
  });

  it("lets the browser inject the gesture script once per document, including iframes", () => {
    expect(manifest.content_scripts).toEqual([
      {
        matches: ["<all_urls>"],
        js: ["inject.js"],
        all_frames: true,
        match_about_blank: true,
        match_origin_as_fallback: true,
      },
    ]);
    expect(manifest.permissions).toEqual(["storage"]);
    expect(manifest).not.toHaveProperty("host_permissions");
  });
});
