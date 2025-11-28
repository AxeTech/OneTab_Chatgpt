// content_script.js

/* Utilities */
function $(s, el = document) { return el.querySelector(s); }
function $all(s, el = document) { return Array.from((el || document).querySelectorAll(s)); }
function uid() { return 'f_' + Math.random().toString(36).slice(2,9); }
function escapeHtml(s) { if (!s) return ""; return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* Panel constants */
const PANEL_ID = "cg-folder-panel-v2";

/* Boot */
function waitForShell() {
  if (document.body) {
    initFolderUI();
    startUrlWatcher();
  } else {
    setTimeout(waitForShell, 500);
  }
}

/* Initialize UI panel if not present */
function initFolderUI() {
  if (document.getElementById(PANEL_ID)) return;

  const panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.className = "cg-folder-panel";

  panel.innerHTML = `
    <div class="cg-header">
      <div class="cg-title">Folders</div>
      <div class="cg-header-right">
        <button id="cg-add-folder" class="cg-btn">+ Folder</button>
      </div>
    </div>
    <div id="cg-folders-list" class="cg-folders-list"></div>
    <div class="cg-footer">
      <small>Local-only folders · Simple</small>
    </div>
  `;

  document.body.appendChild(panel);

  document.getElementById("cg-add-folder").addEventListener("click", onAddFolder);

  // Render existing folders
  renderFolders();
}

/* Render folders from storage */
function renderFolders() {
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    const list = document.getElementById("cg-folders-list");
    if (!list) return;
    list.innerHTML = "";

    // iterate keys in insertion order if possible
    Object.keys(folders).forEach(fid => {
      const folder = folders[fid];
      const folderEl = document.createElement("div");
      folderEl.className = "cg-folder";
      folderEl.dataset.fid = fid;

      // build chat items
      const chatItemsHtml = (folder.chats || []).map((c, idx) => {
        const safeTitle = escapeHtml(c.title || `Chat ${idx+1}`);
        return `
          <div class="cg-chat-row" data-url="${c.url}" data-idx="${idx}">
            <a class="cg-chat-link" href="${c.url}" target="_blank" rel="noopener noreferrer">${safeTitle}</a>
            <div class="cg-chat-actions">
              <button class="cg-chat-rename cg-icon" title="Rename">✎</button>
              <button class="cg-chat-delete cg-icon" title="Delete">🗑</button>
            </div>
          </div>
        `;
      }).join("");

      folderEl.innerHTML = `
        <div class="cg-folder-header">
          <div class="cg-folder-left">
            <button class="cg-toggle" title="Toggle folder">${folder.collapsed ? '▶' : '▼'}</button>
            <span class="cg-folder-name">${escapeHtml(folder.name)}</span>
          </div>
          <div class="cg-folder-controls">
            <button class="cg-new-chat cg-btn" title="New Chat">New Chat</button>
            <button class="cg-folder-rename cg-icon" title="Rename folder">✎</button>
            <button class="cg-folder-delete cg-icon" title="Delete folder">🗑</button>
          </div>
        </div>
        <div class="cg-folder-body ${folder.collapsed ? 'hidden' : ''}">
          <div class="cg-folder-buttons">
            <!-- Buttons row reserved if needed -->
          </div>
          <div class="cg-chats-list">
            ${chatItemsHtml || '<div class="cg-no-chats">No chats yet</div>'}
          </div>
        </div>
      `;

      // attach event handlers after insertion
      list.appendChild(folderEl);

      // controls
      const newBtn = folderEl.querySelector(".cg-new-chat");
      newBtn.addEventListener("click", () => onNewChat(fid));

      const delBtn = folderEl.querySelector(".cg-folder-delete");
      delBtn.addEventListener("click", () => onDeleteFolder(fid));

      const renameBtn = folderEl.querySelector(".cg-folder-rename");
      renameBtn.addEventListener("click", () => onRenameFolder(fid));

      const toggleBtn = folderEl.querySelector(".cg-toggle");
      toggleBtn.addEventListener("click", () => onToggleFolder(fid));

      // chat row controls
      const chatRows = folderEl.querySelectorAll(".cg-chat-row");
      chatRows.forEach(row => {
        const idx = parseInt(row.dataset.idx, 10);
        const rename = row.querySelector(".cg-chat-rename");
        const del = row.querySelector(".cg-chat-delete");
        const url = row.dataset.url;

        rename.addEventListener("click", (e) => {
          e.preventDefault();
          onRenameChat(fid, idx);
        });

        del.addEventListener("click", (e) => {
          e.preventDefault();
          onDeleteChat(fid, idx);
        });
      });
    });
  });
}

/* Add folder */
function onAddFolder() {
  const name = prompt("Folder name:");
  if (!name) return;
  const id = uid();
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    folders[id] = { name: name.trim(), chats: [], collapsed: false };
    chrome.storage.local.set({ folders }, () => {
      renderFolders();
      showToast(`Folder "${name}" created`);
    });
  });
}

/* Delete folder */
function onDeleteFolder(folderId) {
  if (!confirm("Delete this folder and all saved links? (Local only)")) return;
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    if (!folders[folderId]) return;
    const name = folders[folderId].name;
    delete folders[folderId];
    chrome.storage.local.set({ folders }, () => {
      renderFolders();
      showToast(`Folder "${name}" deleted`);
    });
  });
}

/* Rename folder */
function onRenameFolder(folderId) {
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    const folder = folders[folderId];
    if (!folder) return;
    const newName = prompt("Rename folder:", folder.name);
    if (!newName) return;
    folder.name = newName.trim();
    folders[folderId] = folder;
    chrome.storage.local.set({ folders }, () => {
      renderFolders();
      showToast("Folder renamed");
    });
  });
}

/* Toggle collapse */
function onToggleFolder(folderId) {
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    const folder = folders[folderId];
    if (!folder) return;
    folder.collapsed = !folder.collapsed;
    folders[folderId] = folder;
    chrome.storage.local.set({ folders }, () => {
      renderFolders();
    });
  });
}

/* New Chat: open a new chat and set pendingFolder so background will save it when ID appears */
function onNewChat(folderId) {
  chrome.runtime.sendMessage({ action: "openNewChat", folderId }, resp => {
    if (resp && resp.ok) {
      showToast("New chat opened — it will be saved into the folder once ChatGPT assigns an ID.");
    } else {
      showToast("Could not open new chat. Try again.");
    }
  });
}

/* Rename chat (by index inside folder) */
function onRenameChat(folderId, chatIdx) {
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    const folder = folders[folderId];
    if (!folder || !folder.chats || !folder.chats[chatIdx]) return;
    const current = folder.chats[chatIdx].title || `Chat ${chatIdx+1}`;
    const newName = prompt("Rename chat:", current);
    if (!newName) return;
    folder.chats[chatIdx].title = newName.trim();
    folders[folderId] = folder;
    chrome.storage.local.set({ folders }, () => {
      renderFolders();
      showToast("Chat renamed");
    });
  });
}

/* Delete chat */
function onDeleteChat(folderId, chatIdx) {
  if (!confirm("Delete this saved chat? This only removes local link.")) return;
  chrome.storage.local.get(["folders"], data => {
    const folders = data.folders || {};
    const folder = folders[folderId];
    if (!folder || !folder.chats) return;
    const removed = folder.chats.splice(chatIdx, 1);
    folders[folderId] = folder;
    chrome.storage.local.set({ folders }, () => {
      renderFolders();
      showToast("Chat removed");
    });
  });
}

/* URL helper: detect /c/<id> chat URL */
function isChatUrl(u) {
  try {
    const p = new URL(u).pathname;
    return /\/c\/[a-zA-Z0-9\-]+/.test(p);
  } catch (e) {
    return false;
  }
}

/* URL watcher to detect when a new chat gets an ID (SPA navigation) */
let lastPath = location.pathname + location.search + location.hash;
function startUrlWatcher() {
  // initial check
  checkForChatUrl();

  // observe DOM mutations for SPA nav changes
  const mo = new MutationObserver(() => {
    const cur = location.pathname + location.search + location.hash;
    if (cur !== lastPath) {
      lastPath = cur;
      checkForChatUrl();
    }
  });
  mo.observe(document, { subtree: true, childList: true });
}

function checkForChatUrl() {
  const href = location.href;
  if (isChatUrl(href)) {
    // notify background so it saves into pending folder (if any)
    chrome.runtime.sendMessage({ action: "newChatDetected", url: href, title: document.title || href }, resp => {
      if (resp && resp.saved) {
        showToast("New chat detected and saved to folder.");
        setTimeout(renderFolders, 600);
      }
    });
  }
}

/* Toast */
function showToast(msg, timeout = 3000) {
  let t = document.getElementById("cg-toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "cg-toast";
    t.className = "cg-toast";
    document.body.appendChild(t);
  }
  t.innerText = msg;
  t.style.opacity = 1;
  if (t._h) clearTimeout(t._h);
  t._h = setTimeout(() => {
    t.style.opacity = 0;
  }, timeout);
}

/* bootstrap */
waitForShell();
