// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createExtensionSettings } from "../src/shared/extension-settings";
import { InMemorySettingsStorage } from "../src/shared/in-memory-settings-storage";

describe("background action icon", () => {
  beforeEach(() => vi.resetModules());

  it("uses the disabled icon and updates it when the setting changes", async () => {
    const storage = new InMemorySettingsStorage({ disabled: true });
    const settings = createExtensionSettings(storage);
    await settings.whenReady();
    vi.doMock("../src/shared/runtime-extension-settings", () => ({
      getRuntimeExtensionSettings: () => settings,
    }));
    const setIcon = vi.fn(
      (_details: { path: string }, callback: () => void) => callback(),
    );
    globalThis.chrome = {
      action: { setIcon },
      runtime: {
        lastError: undefined,
        onMessage: { addListener: vi.fn() },
        onStartup: { addListener: vi.fn() },
      },
      tabs: { remove: vi.fn() },
    } as unknown as typeof chrome;

    await import("../src/background/index");
    await Promise.resolve();
    expect(setIcon).toHaveBeenLastCalledWith(
      { path: "icon-disable.png" },
      expect.any(Function),
    );

    storage.emitExternalChange({ disabled: false });
    expect(setIcon).toHaveBeenLastCalledWith(
      { path: "icon.png" },
      expect.any(Function),
    );
  });

  it("uses the disabled icon when the enabled setting cannot be loaded", async () => {
    const storage = new InMemorySettingsStorage({ disabled: false });
    storage.failNextRead(new Error("unavailable"));
    const settings = createExtensionSettings(storage);
    await settings.whenReady();
    vi.doMock("../src/shared/runtime-extension-settings", () => ({
      getRuntimeExtensionSettings: () => settings,
    }));
    const setIcon = vi.fn(
      (_details: { path: string }, callback: () => void) => callback(),
    );
    globalThis.chrome = {
      action: { setIcon },
      runtime: {
        lastError: undefined,
        onMessage: { addListener: vi.fn() },
        onStartup: { addListener: vi.fn() },
      },
      tabs: { remove: vi.fn() },
    } as unknown as typeof chrome;

    await import("../src/background/index");
    await Promise.resolve();

    expect(setIcon).toHaveBeenLastCalledWith(
      { path: "icon-disable.png" },
      expect.any(Function),
    );

    storage.emitExternalChange({ theme: "dark" });
    expect(setIcon).toHaveBeenLastCalledWith(
      { path: "icon-disable.png" },
      expect.any(Function),
    );

    storage.emitExternalChange({ disabled: false });
    expect(setIcon).toHaveBeenLastCalledWith(
      { path: "icon.png" },
      expect.any(Function),
    );
  });

  it("closes only the tab that sent the close message", async () => {
    const settings = createExtensionSettings(new InMemorySettingsStorage());
    vi.doMock("../src/shared/runtime-extension-settings", () => ({
      getRuntimeExtensionSettings: () => settings,
    }));
    const onMessage = vi.fn();
    const remove = vi.fn();
    globalThis.chrome = {
      action: { setIcon: vi.fn() },
      runtime: {
        lastError: undefined,
        onMessage: { addListener: onMessage },
        onStartup: { addListener: vi.fn() },
      },
      tabs: { remove },
    } as unknown as typeof chrome;

    await import("../src/background/index");
    const listener = onMessage.mock.calls[0][0];

    listener({}, { tab: { id: 7 } });
    listener({ closeTab: true }, {});
    expect(remove).not.toHaveBeenCalled();

    listener({ closeTab: true }, { tab: { id: 7 } });
    expect(remove).toHaveBeenCalledExactlyOnceWith(7);
  });
});
