// background.js

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.action) return;

  if (msg.action === "openNewChat") {
    const folderId = msg.folderId;
    chrome.storage.local.set({ pendingFolder: folderId }, () => {
      chrome.tabs.create({ url: "https://chat.openai.com/chat" }, () => {
        sendResponse({ ok: true });
      });
    });
    // indicate async response
    return true;
  }

  if (msg.action === "newChatDetected") {
    const chatUrl = msg.url;
    const chatTitle = msg.title || chatUrl;

    chrome.storage.local.get(["pendingFolder", "folders"], data => {
      const pending = data.pendingFolder;
      const folders = data.folders || {};

      if (!pending || !folders[pending]) {
        // clear pending to avoid stale state
        chrome.storage.local.remove("pendingFolder", () => {
          sendResponse({ saved: false, reason: "no pending folder" });
        });
        return;
      }

      const folder = folders[pending];
      folder.chats = folder.chats || [];

      // Avoid duplicate url saves
      if (!folder.chats.some(c => c.url === chatUrl)) {
        // default name Chat N based on count + 1
        const nextIndex = folder.chats.length + 1;
        const defaultTitle = `Chat ${nextIndex}`;
        folder.chats.push({ title: defaultTitle, url: chatUrl });
      }

      folders[pending] = folder;

      // clear pendingFolder after saving
      chrome.storage.local.set({ folders, pendingFolder: null }, () => {
        sendResponse({ saved: true });
      });
    });

    return true;
  }
});
