import { getRuntimeExtensionSettings } from "@/shared/runtime-extension-settings";

// Allows for hand movement while pressing the wheel, but is smaller than the
// spacing between neighbouring links.
const MAX_CLICK_DISTANCE_PX = 10;

async function initializeDoubleMiddleClick(): Promise<void> {
  const extensionSettings = getRuntimeExtensionSettings();
  const initialSnapshot = await extensionSettings.whenReady();
  let disabled =
    !initialSnapshot.confirmed.disabled || initialSnapshot.settings.disabled;
  let timeInterval = initialSnapshot.settings.timeInterval;

  let firstClick: { x: number; y: number } | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function resetClicks(): void {
    if (timeout !== undefined) clearTimeout(timeout);
    timeout = undefined;
    firstClick = undefined;
  }

  function handleAuxClick(event: MouseEvent): void {
    if (event.button !== 1) return;
    if (disabled) {
      resetClicks();
      return;
    }

    const { clientX: x, clientY: y } = event;
    const isDoubleClick =
      firstClick !== undefined &&
      Math.hypot(x - firstClick.x, y - firstClick.y) <= MAX_CLICK_DISTANCE_PX;
    resetClicks();
    if (!isDoubleClick) {
      firstClick = { x, y };
      timeout = setTimeout(resetClicks, timeInterval);
      return;
    }

    chrome.runtime.sendMessage({ closeTab: true });
  }

  extensionSettings.subscribe(() => {
    const nextSnapshot = extensionSettings.getSnapshot();
    const nextSettings = nextSnapshot.settings;
    const nextDisabled =
      !nextSnapshot.confirmed.disabled || nextSettings.disabled;
    const nextTimeInterval = nextSnapshot.confirmed.timeInterval
      ? nextSettings.timeInterval
      : timeInterval;
    if (
      disabled === nextDisabled &&
      timeInterval === nextTimeInterval
    ) {
      return;
    }
    disabled = nextDisabled;
    timeInterval = nextTimeInterval;
    resetClicks();
  });

  // Capture, so pages that stop propagation cannot hide the clicks.
  window.addEventListener("auxclick", handleAuxClick, true);
}

void initializeDoubleMiddleClick();
