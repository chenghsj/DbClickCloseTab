import { getRuntimeExtensionSettings } from "@/shared/runtime-extension-settings";

const ACTION_ICONS = {
  enabled: "icon.png",
  disabled: "icon-disable.png",
};

function updateActionIcon(disabled: boolean): void {
  chrome.action.setIcon(
    { path: disabled ? ACTION_ICONS.disabled : ACTION_ICONS.enabled },
    () => chrome.runtime.lastError,
  );
}

const extensionSettings = getRuntimeExtensionSettings();
let displayedDisabled: boolean | undefined;

function syncActionIcon(): void {
  const snapshot = extensionSettings.getSnapshot();
  if (snapshot.status === "loading") return;
  const disabled = !snapshot.confirmed.disabled || snapshot.settings.disabled;
  if (displayedDisabled === disabled) return;
  displayedDisabled = disabled;
  updateActionIcon(displayedDisabled);
}

extensionSettings.subscribe(syncActionIcon);
void extensionSettings.whenReady().then(syncActionIcon);

// Registering this wakes the worker at browser start, so the icon matches the
// saved setting before any other event arrives.
chrome.runtime.onStartup.addListener(syncActionIcon);

chrome.runtime.onMessage.addListener(function (
  message: { closeTab?: boolean },
  sender,
) {
  const tabId = sender.tab?.id;
  if (message.closeTab && tabId !== undefined) chrome.tabs.remove(tabId);
});
