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

  it("lets the browser inject the gesture script once per document", () => {
    expect(manifest.content_scripts).toEqual([
      { matches: ["<all_urls>"], js: ["inject.js"] },
    ]);
    expect(manifest.permissions).toEqual(["storage"]);
    expect(manifest).not.toHaveProperty("host_permissions");
  });
});
