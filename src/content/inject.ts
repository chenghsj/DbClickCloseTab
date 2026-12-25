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

  let firstClick: { time: number; x: number; y: number } | undefined;

  function handleAuxClick(event: MouseEvent): void {
    // Pages, including embedded ads, can dispatch their own clicks. Only the
    // user may close the tab.
    if (!event.isTrusted || event.button !== 1) return;
    if (disabled) return;

    // The event's own time stays accurate when a busy page handles it late.
    const { clientX: x, clientY: y, timeStamp: time } = event;
    const isDoubleClick =
      firstClick !== undefined &&
      time - firstClick.time <= timeInterval &&
      Math.hypot(x - firstClick.x, y - firstClick.y) <= MAX_CLICK_DISTANCE_PX;
    if (!isDoubleClick) {
      firstClick = { time, x, y };
      return;
    }

    firstClick = undefined;
    chrome.runtime.sendMessage({ closeTab: true });
    // The first click already opened the link under the pointer, if any.
    event.preventDefault();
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
    firstClick = undefined;
  });

  // Capture, so pages that stop propagation cannot hide the clicks.
  window.addEventListener("auxclick", handleAuxClick, true);
}

void initializeDoubleMiddleClick();
