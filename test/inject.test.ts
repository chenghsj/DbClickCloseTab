import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createExtensionSettings } from "../src/shared/extension-settings";
import { InMemorySettingsStorage } from "../src/shared/in-memory-settings-storage";

async function installSettings(initial: Record<string, unknown>) {
  const storage = new InMemorySettingsStorage(initial);
  const settings = createExtensionSettings(storage);
  await settings.whenReady();
  vi.doMock("../src/shared/runtime-extension-settings", () => ({
    getRuntimeExtensionSettings: () => settings,
  }));
  return { settings, storage };
}

interface ClickOptions {
  at?: number;
  target?: EventTarget;
  trusted?: boolean;
  x?: number;
  y?: number;
}

// Scripts cannot create trusted events or choose their timestamp, so the
// listener under test reads both from here instead of from the jsdom event.
const userInput = new WeakMap<Event, { isTrusted: boolean; timeStamp: number }>();

function middleClick({
  at = Date.now(),
  target = window,
  trusted = true,
  x = 0,
  y = 0,
}: ClickOptions = {}): MouseEvent {
  const event = new MouseEvent("auxclick", {
    bubbles: true,
    button: 1,
    cancelable: true,
    clientX: x,
    clientY: y,
  });
  userInput.set(event, { isTrusted: trusted, timeStamp: at });
  target.dispatchEvent(event);
  return event;
}

function withUserInput(event: Event): Event {
  const input = userInput.get(event);
  if (!input) return event;
  return new Proxy(event, {
    get(target, key) {
      if (key === "isTrusted" || key === "timeStamp") return input[key];
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("content script settings", () => {
  const auxClickListeners: EventListener[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    const addEventListener = window.addEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation(
      (type, listener, options) => {
        if (type !== "auxclick") {
          addEventListener(type, listener, options);
          return;
        }
        const auxClickListener: EventListener = (event) =>
          (listener as EventListener)(withUserInput(event));
        auxClickListeners.push(auxClickListener);
        addEventListener(type, auxClickListener, options);
      },
    );
  });

  afterEach(() => {
    for (const listener of auxClickListeners.splice(0)) {
      window.removeEventListener("auxclick", listener);
      window.removeEventListener("auxclick", listener, true);
    }
    vi.restoreAllMocks();
  });

  it("stops closing tabs while disabled and resumes immediately when enabled", async () => {
    const { storage } = await installSettings({ disabled: true, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick();
    middleClick();
    expect(sendMessage).not.toHaveBeenCalled();

    storage.emitExternalChange({ disabled: false });
    middleClick();
    middleClick();
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(sendMessage).toHaveBeenCalledWith({ closeTab: true });
  });

  it("does not close tabs when the enabled setting cannot be loaded", async () => {
    const storage = new InMemorySettingsStorage({ disabled: true, timeInterval: 400 });
    storage.failNextRead(new Error("unavailable"));
    const settings = createExtensionSettings(storage);
    await settings.whenReady();
    vi.doMock("../src/shared/runtime-extension-settings", () => ({
      getRuntimeExtensionSettings: () => settings,
    }));
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick();
    middleClick();

    expect(sendMessage).not.toHaveBeenCalled();

    storage.emitExternalChange({ theme: "dark" });
    middleClick();
    middleClick();
    expect(sendMessage).not.toHaveBeenCalled();

    storage.emitExternalChange({ disabled: false });
    middleClick();
    middleClick();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("stays paused when an unrelated setting changes before a failed read settles", async () => {
    const storage = new InMemorySettingsStorage({ disabled: true, timeInterval: 400 });
    storage.failNextRead(new Error("unavailable"));
    const settings = createExtensionSettings(storage);
    storage.emitExternalChange({ theme: "dark" });
    await settings.whenReady();
    vi.doMock("../src/shared/runtime-extension-settings", () => ({
      getRuntimeExtensionSettings: () => settings,
    }));
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick();
    middleClick();

    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("preserves a fractional numeric-string interval written by released versions", async () => {
    await installSettings({ disabled: false, timeInterval: "650.5" });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick();
    await vi.advanceTimersByTimeAsync(500);
    middleClick();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("keeps the last confirmed interval after a malformed storage change", async () => {
    const { storage } = await installSettings({ disabled: false, timeInterval: 650 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    storage.emitExternalChange({ timeInterval: "bad" });
    middleClick();
    await vi.advanceTimersByTimeAsync(500);
    middleClick();

    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("resets an active gesture when the confirmed interval changes", async () => {
    const { storage } = await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick();
    storage.emitExternalChange({ timeInterval: 700 });
    middleClick();
    expect(sendMessage).not.toHaveBeenCalled();
    middleClick();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("ignores two clicks in different places and counts the second as a new first click", async () => {
    await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick({ x: 40, y: 28 });
    await vi.advanceTimersByTimeAsync(300);
    middleClick({ x: 40, y: 308 });
    expect(sendMessage).not.toHaveBeenCalled();

    // The interval restarts at the second click, 300 ms after the first.
    await vi.advanceTimersByTimeAsync(300);
    middleClick({ x: 40, y: 308 });
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("allows slight pointer movement between the two clicks", async () => {
    await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick({ x: 100, y: 100 });
    middleClick({ x: 104, y: 97 });
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("recognizes the gesture when the page stops the click from propagating", async () => {
    await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;
    const target = document.createElement("div");
    target.addEventListener("auxclick", (event) => event.stopPropagation());
    document.body.append(target);

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick({ target });
    middleClick({ target });
    target.remove();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("ignores clicks dispatched by page scripts", async () => {
    await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    middleClick({ trusted: false });
    middleClick({ trusted: false });
    expect(sendMessage).not.toHaveBeenCalled();

    // A scripted click must not complete a gesture the user started either.
    middleClick();
    middleClick({ trusted: false });
    expect(sendMessage).not.toHaveBeenCalled();
    middleClick();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("measures the interval from when the clicks happened, not when a busy page handles them", async () => {
    await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    // Both clicks are handled back to back, before any timer can run.
    middleClick({ at: 1000 });
    middleClick({ at: 1800 });
    expect(sendMessage).not.toHaveBeenCalled();

    // The late click counts as a new first click. Exactly 400 ms still counts.
    middleClick({ at: 2200 });
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("cancels only the click that completes the gesture, so a link opens once", async () => {
    const { storage } = await installSettings({ disabled: false, timeInterval: 400 });
    const sendMessage = vi.fn();
    globalThis.chrome = {
      runtime: { lastError: undefined, sendMessage },
    } as unknown as typeof chrome;

    await import("../src/content/inject");
    await Promise.resolve();
    expect(middleClick().defaultPrevented).toBe(false);
    expect(middleClick().defaultPrevented).toBe(true);

    storage.emitExternalChange({ disabled: true });
    expect(middleClick().defaultPrevented).toBe(false);
    expect(middleClick().defaultPrevented).toBe(false);
  });
});
