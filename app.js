const tabsEl = document.getElementById('tabs');
const contentEl = document.getElementById('content');
const addressEl = document.getElementById('address');
const addressForm = document.getElementById('address-form');
const menu = document.getElementById('menu-popover');
const bookmarksBarEl = document.getElementById('bookmarks-bar');
const shellEl = document.getElementById('browser-shell');
const suggestionsEl = document.getElementById('address-suggestions');
const workspacePopover = document.getElementById('workspace-popover');
const tabContextMenu = document.getElementById('tab-context-menu');
const profileButton = document.getElementById('profile');
const STORAGE_KEY = 'nova-browser-settings-v1';
const SESSION_KEY = 'nova-browser-sessions-v1';
const MAX_CLOSED_TABS = 20;

const defaultShortcuts = [
  { name: 'YouTube', url: 'https://www.youtube.com', color: '#ef4444', letter: '▶' },
  { name: 'Wikipedia', url: 'https://www.wikipedia.org', color: '#5f6268', letter: 'W' },
  { name: 'GitHub', url: 'https://github.com', color: '#24292f', letter: 'GH' },
  { name: 'Reddit', url: 'https://www.reddit.com', color: '#ff5714', letter: 'r/' },
  { name: 'X', url: 'https://x.com', color: '#202124', letter: 'X' },
  { name: 'Gmail', url: 'https://mail.google.com', color: '#e64d4d', letter: 'M' }
];

function loadSettings() {
  const defaults = { theme: 'light', accent: '#6f7ce8', searchEngine: 'DuckDuckGo', greeting: '', shortcuts: defaultShortcuts, bookmarks: [], history: [], showBookmarksBar: true };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return defaults;
    return {
      theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : defaults.theme,
      accent: /^#[0-9a-f]{6}$/i.test(saved.accent || '') ? saved.accent : defaults.accent,
      searchEngine: ['DuckDuckGo', 'Google', 'Bing'].includes(saved.searchEngine) ? saved.searchEngine : defaults.searchEngine,
      greeting: typeof saved.greeting === 'string' ? saved.greeting.slice(0, 40) : '',
      shortcuts: Array.isArray(saved.shortcuts) ? saved.shortcuts.filter(item =>
        item && typeof item.name === 'string' && typeof item.url === 'string' && /^https?:\/\//i.test(item.url)
      ).slice(0, 12).map(item => ({ ...item })) : defaults.shortcuts.map(item => ({ ...item })),
      bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks.filter(item =>
        item && typeof item.title === 'string' && typeof item.url === 'string'
      ) : [],
      history: Array.isArray(saved.history) ? saved.history.filter(item =>
        item && typeof item.url === 'string'
      ).slice(-200) : [],
      showBookmarksBar: typeof saved.showBookmarksBar === 'boolean' ? saved.showBookmarksBar : true
    };
  } catch (error) {
    console.warn('Could not load Nova settings:', error);
    return defaults;
  }
}

let settings = loadSettings();

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    applySettings();
    return true;
  } catch (error) {
    console.error('Could not save Nova settings:', error);
    showToast('Could not save settings in this browser.');
    return false;
  }
}

function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty('--accent', settings.accent);
  document.documentElement.style.setProperty('--blue', settings.accent);
}

function showToast(message) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => { toast.hidden = true; }, 2600);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function makeTab(data = {}) {
  const url = typeof data.url === 'string' && data.url ? data.url : 'nova://newtab';
  let history = Array.isArray(data.history) ? data.history.filter(item => typeof item === 'string') : [];
  if (!history.length) history = [url];
  let historyIndex = Number.isInteger(data.historyIndex) ? data.historyIndex : history.length - 1;
  historyIndex = Math.max(0, Math.min(historyIndex, history.length - 1));
  return {
    id: typeof data.id === 'string' && data.id ? data.id : makeId(),
    title: typeof data.title === 'string' ? data.title : pageTitle(url),
    url,
    pinned: Boolean(data.pinned),
    history,
    historyIndex,
    searchFallbackUrl: typeof data.searchFallbackUrl === 'string' ? data.searchFallbackUrl : null,
    searchFallbackEngine: typeof data.searchFallbackEngine === 'string' ? data.searchFallbackEngine : null
  };
}

function serializeTab(tab) {
  return {
    id: tab.id,
    title: tab.title,
    url: tab.url,
    pinned: Boolean(tab.pinned),
    history: tab.history.slice(-50),
    historyIndex: tab.historyIndex,
    searchFallbackUrl: tab.searchFallbackUrl || null,
    searchFallbackEngine: tab.searchFallbackEngine || null
  };
}

/* ---------- Workspaces & session persistence ---------- */

const DEFAULT_WORKSPACES = ['Personal', 'School', 'Work'];

function freshSession() {
  const tab = makeTab();
  return { tabs: [tab], activeTabId: tab.id, closedTabs: [] };
}

function sanitizeSession(saved) {
  if (!saved || typeof saved !== 'object' || !Array.isArray(saved.tabs)) return null;
  const seen = new Set();
  const list = saved.tabs
    .filter(item => item && typeof item.url === 'string')
    .slice(0, 60)
    .map(item => makeTab(item))
    .filter(tab => (seen.has(tab.id) ? false : (seen.add(tab.id), true)));
  if (!list.length) return null;
  const ordered = [...list.filter(t => t.pinned), ...list.filter(t => !t.pinned)];
  const activeTabId = ordered.some(t => t.id === saved.activeTabId) ? saved.activeTabId : ordered[0].id;
  const closedTabs = Array.isArray(saved.closedTabs)
    ? saved.closedTabs.filter(item => item && typeof item.url === 'string').slice(-MAX_CLOSED_TABS).map(item => serializeTab(makeTab(item)))
    : [];
  return { tabs: ordered, activeTabId, closedTabs };
}

function loadWorkspaceState() {
  const state = {
    workspaces: DEFAULT_WORKSPACES.map(name => ({ id: makeId(), name })),
    activeWorkspaceId: null,
    sessions: {}
  };
  state.activeWorkspaceId = state.workspaces[0].id;
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (saved && Array.isArray(saved.workspaces)) {
      const list = saved.workspaces
        .filter(w => w && typeof w.id === 'string' && typeof w.name === 'string' && w.name.trim())
        .map(w => ({ id: w.id, name: w.name.trim().slice(0, 24) }));
      if (list.length) {
        state.workspaces = list;
        state.activeWorkspaceId = list.some(w => w.id === saved.activeWorkspaceId) ? saved.activeWorkspaceId : list[0].id;
        const sessions = saved.sessions && typeof saved.sessions === 'object' ? saved.sessions : {};
        list.forEach(w => {
          const session = sanitizeSession(sessions[w.id]);
          if (session) state.sessions[w.id] = session;
        });
      }
    }
  } catch (error) {
    console.warn('Could not load Nova sessions:', error);
  }
  return state;
}

let workspaceState = loadWorkspaceState();
let tabs;
let activeTabId;
let closedTabs;

function activeWorkspace() {
  return workspaceState.workspaces.find(w => w.id === workspaceState.activeWorkspaceId) || workspaceState.workspaces[0];
}

function loadActiveWorkspaceSession() {
  const session = workspaceState.sessions[workspaceState.activeWorkspaceId] || freshSession();
  tabs = session.tabs;
  activeTabId = session.activeTabId;
  closedTabs = session.closedTabs;
}

function saveSession() {
  try {
    workspaceState.sessions[workspaceState.activeWorkspaceId] = {
      tabs: tabs.map(serializeTab),
      activeTabId,
      closedTabs: closedTabs.slice(-MAX_CLOSED_TABS)
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(workspaceState));
  } catch (error) {
    console.warn('Could not save Nova session:', error);
  }
}

loadActiveWorkspaceSession();

function activeTab() {
  return tabs.find(tab => tab.id === activeTabId) || tabs[0];
}

/* ---------- Favicons ---------- */

const NOVA_PAGE_LETTERS = {
  'nova://newtab': 'N',
  'nova://history': 'H',
  'nova://bookmarks': '★',
  'nova://downloads': '↓',
  'nova://settings': '⚙'
};

function hostnameOf(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

function faviconHtml(url, sizeClass = '') {
  const cls = 'favicon ' + sizeClass;
  if (!/^https?:\/\//i.test(url || '')) {
    const letter = NOVA_PAGE_LETTERS[url] || 'N';
    return '<span class="' + cls + ' favicon-letter nova-favicon">' + escapeHtml(letter) + '</span>';
  }
  const host = hostnameOf(url);
  if (!host) return '<span class="' + cls + ' favicon-letter">?</span>';
  const letter = host.replace(/^www\./, '').charAt(0).toUpperCase() || '?';
  return '<span class="' + cls + ' favicon-wrap">' +
    '<img class="favicon-img" src="https://www.google.com/s2/favicons?sz=32&domain=' + encodeURIComponent(host) + '" alt="" loading="lazy" draggable="false">' +
    '<span class="favicon-letter" hidden>' + escapeHtml(letter) + '</span></span>';
}

document.addEventListener('error', event => {
  const img = event.target;
  if (img && img.tagName === 'IMG' && img.classList.contains('favicon-img')) {
    img.hidden = true;
    const fallback = img.nextElementSibling;
    if (fallback) fallback.hidden = false;
  }
}, true);

/* ---------- Tabs ---------- */

let draggedTabId = null;

function renderTabs() {
  tabsEl.innerHTML = tabs.map(tab => {
    const pinned = Boolean(tab.pinned);
    return '<div class="tab ' + (tab.id === activeTabId ? 'active' : '') + (pinned ? ' pinned' : '') + '" data-tab-id="' + escapeHtml(tab.id) + '" draggable="true" title="' + escapeHtml(tab.title + (pinned ? ' (pinned)' : '')) + '" role="button" tabindex="0">' +
      faviconHtml(tab.url, 'tab-favicon') +
      (pinned ? '' : '<span class="tab-title">' + escapeHtml(tab.title) + '</span>' +
        '<button class="tab-close" data-close-id="' + escapeHtml(tab.id) + '" aria-label="Close tab">×</button>') +
      '</div>';
  }).join('');

  tabsEl.querySelectorAll('.tab').forEach(tabButton => {
    const id = tabButton.dataset.tabId;
    tabButton.addEventListener('click', event => {
      if (event.target.closest('.tab-close')) return;
      if (activeTabId !== id) { activeTabId = id; render(); }
    });
    tabButton.addEventListener('auxclick', event => {
      if (event.button === 1) { event.preventDefault(); closeTab(id); }
    });
    tabButton.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activeTabId = id;
        render();
      }
    });
    tabButton.addEventListener('contextmenu', event => {
      event.preventDefault();
      openTabContextMenu(id, event.clientX, event.clientY);
    });
    tabButton.addEventListener('dragstart', event => {
      draggedTabId = id;
      tabButton.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      try { event.dataTransfer.setData('text/plain', id); } catch {}
    });
    tabButton.addEventListener('dragend', () => {
      draggedTabId = null;
      tabsEl.querySelectorAll('.tab').forEach(t => t.classList.remove('dragging', 'drop-before', 'drop-after'));
    });
    tabButton.addEventListener('dragover', event => {
      if (!draggedTabId || draggedTabId === id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const rect = tabButton.getBoundingClientRect();
      const after = event.clientX > rect.left + rect.width / 2;
      tabButton.classList.toggle('drop-after', after);
      tabButton.classList.toggle('drop-before', !after);
    });
    tabButton.addEventListener('dragleave', () => tabButton.classList.remove('drop-before', 'drop-after'));
    tabButton.addEventListener('drop', event => {
      event.preventDefault();
      const rect = tabButton.getBoundingClientRect();
      const after = event.clientX > rect.left + rect.width / 2;
      tabButton.classList.remove('drop-before', 'drop-after');
      if (draggedTabId) reorderTab(draggedTabId, id, after);
    });
  });
  tabsEl.querySelectorAll('.tab-close').forEach(closeButton => {
    closeButton.addEventListener('click', event => {
      event.stopPropagation();
      closeTab(closeButton.dataset.closeId);
    });
  });
}

function reorderTab(fromId, toId, after) {
  const from = tabs.find(t => t.id === fromId);
  const to = tabs.find(t => t.id === toId);
  if (!from || !to || from === to) return;
  tabs.splice(tabs.indexOf(from), 1);
  let index = tabs.indexOf(to) + (after ? 1 : 0);
  // Keep pinned tabs grouped on the left.
  const pinnedCount = tabs.filter(t => t.pinned).length;
  if (from.pinned) index = Math.min(index, pinnedCount);
  else index = Math.max(index, pinnedCount);
  tabs.splice(index, 0, from);
  renderTabs();
  saveSession();
}

function rememberClosed(tab) {
  closedTabs.push(serializeTab(tab));
  if (closedTabs.length > MAX_CLOSED_TABS) closedTabs = closedTabs.slice(-MAX_CLOSED_TABS);
}

function closeTab(id, options = {}) {
  const index = tabs.findIndex(tab => tab.id === id);
  if (index < 0) return;
  const tab = tabs[index];
  if (tab.pinned && options.fromShortcut) {
    showToast('This tab is pinned. Right-click it and choose Unpin or Close tab.');
    return;
  }
  rememberClosed(tab);
  removePanel(id);
  if (tabs.length === 1) {
    const fresh = makeTab();
    tabs = [fresh];
    activeTabId = fresh.id;
  } else {
    tabs.splice(index, 1);
    if (activeTabId === id) activeTabId = tabs[Math.max(0, index - 1)].id;
  }
  render();
}

function reopenClosedTab() {
  const saved = closedTabs.pop();
  if (!saved) {
    showToast('No recently closed tabs.');
    return;
  }
  const tab = makeTab({ ...saved, id: makeId() });
  if (tab.pinned) {
    const pinnedCount = tabs.filter(t => t.pinned).length;
    tabs.splice(pinnedCount, 0, tab);
  } else {
    tabs.push(tab);
  }
  activeTabId = tab.id;
  render();
}

function newTab() {
  const tab = makeTab();
  tabs.push(tab);
  activeTabId = tab.id;
  render();
}

function duplicateTab(id) {
  const source = tabs.find(t => t.id === id);
  if (!source) return;
  const copy = makeTab({ ...serializeTab(source), id: makeId(), pinned: false });
  tabs.splice(tabs.indexOf(source) + 1, 0, copy);
  activeTabId = copy.id;
  render();
}

function togglePin(id) {
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  tab.pinned = !tab.pinned;
  tabs.splice(tabs.indexOf(tab), 1);
  const pinnedCount = tabs.filter(t => t.pinned).length;
  tabs.splice(pinnedCount, 0, tab);
  renderTabs();
  saveSession();
  showToast(tab.pinned ? 'Tab pinned.' : 'Tab unpinned.');
}

function openTabContextMenu(id, x, y) {
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  closePopovers();
  tabContextMenu.innerHTML =
    '<button role="menuitem" data-action="pin"><span>' + (tab.pinned ? 'Unpin tab' : 'Pin tab') + '</span></button>' +
    '<button role="menuitem" data-action="duplicate"><span>Duplicate tab</span></button>' +
    '<div class="menu-separator"></div>' +
    '<button role="menuitem" data-action="close"><span>Close tab</span></button>';
  tabContextMenu.hidden = false;
  const rect = tabContextMenu.getBoundingClientRect();
  tabContextMenu.style.left = Math.max(6, Math.min(x, window.innerWidth - rect.width - 6)) + 'px';
  tabContextMenu.style.top = Math.max(6, Math.min(y, window.innerHeight - rect.height - 6)) + 'px';
  tabContextMenu.querySelectorAll('button').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    tabContextMenu.hidden = true;
    const action = button.dataset.action;
    if (action === 'pin') togglePin(id);
    if (action === 'duplicate') duplicateTab(id);
    if (action === 'close') closeTab(id);
  }));
}

/* ---------- Navigation ---------- */

function normalizeUrl(input) {
  const value = input.trim();
  if (!value) return 'nova://newtab';
  if (value.startsWith('nova://')) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?(?:\/.*)?$/i.test(value)) return 'http://' + value;
  if (value.includes('.') && !value.includes(' ')) return 'https://' + value;
  const engines = {
    DuckDuckGo: 'https://duckduckgo.com/?q=',
    Google: 'https://www.google.com/search?q=',
    Bing: 'https://www.bing.com/search?q='
  };
  return engines[settings.searchEngine] + encodeURIComponent(value);
}

function getSearchQuery(input) {
  const value = input.trim();
  if (!value || value.startsWith('nova://') || /^https?:\/\//i.test(value)) return null;
  if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?(?:\/.*)?$/i.test(value)) return null;
  if (value.includes('.') && !value.includes(' ')) return null;
  return value;
}

function pageTitle(url) {
  if (url === 'nova://newtab') return 'New Tab';
  if (url === 'nova://history') return 'History';
  if (url === 'nova://bookmarks') return 'Bookmarks';
  if (url === 'nova://downloads') return 'Downloads';
  if (url === 'nova://settings') return 'Settings';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host || 'Page';
  } catch {
    return 'Page';
  }
}

function navigate(input, addToHistory = true) {
  const tab = activeTab();
  const requestedUrl = normalizeUrl(input);
  const searchQuery = getSearchQuery(input);
  const searchFallbackEngine = searchQuery && settings.searchEngine !== 'Bing'
    ? settings.searchEngine
    : null;
  const url = searchFallbackEngine
    ? 'https://www.bing.com/search?q=' + encodeURIComponent(searchQuery)
    : requestedUrl;
  tab.url = url;
  tab.title = pageTitle(url);
  tab.searchFallbackUrl = searchFallbackEngine ? requestedUrl : null;
  tab.searchFallbackEngine = searchFallbackEngine;
  if (addToHistory) {
    tab.history = tab.history.slice(0, tab.historyIndex + 1);
    tab.history.push(url);
    tab.historyIndex = tab.history.length - 1;
    if (!url.startsWith('nova://')) {
      settings.history.unshift({ title: tab.title, url });
      settings.history = settings.history.slice(0, 200);
      saveSettings();
    }
  }
  hideSuggestions();
  render();
}

/* ---------- Per-tab panels (iframes stay mounted across tab switches) ---------- */

const panels = new Map(); // tab.id -> { el, key }

function contentKey(tab) {
  if (tab.url.startsWith('nova://')) {
    // Internal pages reflect settings/bookmarks/history, so re-render when those change.
    return JSON.stringify(['internal', tab.url, settings.theme, settings.accent, settings.greeting, settings.searchEngine,
      settings.shortcuts, settings.bookmarks, settings.history, settings.showBookmarksBar,
      workspaceState.workspaces, workspaceState.activeWorkspaceId]);
  }
  return JSON.stringify(['page', tab.url, tab.searchFallbackUrl || null, tab.searchFallbackEngine || null, tab.reloadNonce || 0]);
}

function removePanel(id) {
  const panel = panels.get(id);
  if (panel) {
    panel.el.remove();
    panels.delete(id);
  }
}

function renderTabPanel(tab, force = false) {
  let panel = panels.get(tab.id);
  if (!panel) {
    const el = document.createElement('div');
    el.className = 'tab-panel';
    el.dataset.tabId = tab.id;
    contentEl.appendChild(el);
    panel = { el, key: null };
    panels.set(tab.id, panel);
  }
  const key = contentKey(tab);
  if (force || panel.key !== key) {
    panel.key = key;
    renderInto(panel.el, tab);
  }
}

function syncPanels(forceActive = false) {
  const ids = new Set(tabs.map(t => t.id));
  [...panels.keys()].forEach(id => { if (!ids.has(id)) removePanel(id); });
  tabs.forEach(tab => {
    // Only build background tabs lazily; active tab always checked.
    if (tab.id === activeTabId || panels.has(tab.id)) renderTabPanel(tab, forceActive && tab.id === activeTabId);
  });
  panels.forEach((panel, id) => {
    const active = id === activeTabId;
    panel.el.classList.toggle('active', active);
    panel.el.hidden = !active;
  });
}

function clearAllPanels() {
  [...panels.keys()].forEach(removePanel);
}

/* ---------- Internal pages ---------- */

function renderNewTab(root) {
  const greeting = settings.greeting ? 'Hello, ' + escapeHtml(settings.greeting) : 'Good ' + getDayPeriod();
  root.innerHTML =
    '<div class="new-tab-page">' +
      '<div class="new-tab-inner">' +
        '<div class="brand-mark"><span>N</span></div>' +
        '<h1>' + greeting + '</h1>' +
        '<form class="search-box" data-role="search-form">' +
          '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>' +
          '<input data-role="search-input" type="search" placeholder="Search the web or enter address" autocomplete="off" aria-label="Search">' +
        '</form>' +
        '<p class="search-hint">For in-app results, Nova sends searches to Bing when DuckDuckGo or Google is selected. You can still open your chosen engine in a separate tab.</p>' +
        '<div class="shortcuts">' +
          settings.shortcuts.map(site =>
            '<button class="shortcut" data-url="' + escapeHtml(site.url) + '">' +
              '<span class="shortcut-icon" style="background:' + escapeHtml(site.color || settings.accent) + '">' + escapeHtml(site.letter || site.name.slice(0, 2)) + '</span>' +
              '<span class="shortcut-name">' + escapeHtml(site.name) + '</span>' +
            '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
    '</div>';
  root.querySelector('[data-role="search-form"]').addEventListener('submit', event => {
    event.preventDefault();
    navigate(root.querySelector('[data-role="search-input"]').value);
  });
  root.querySelectorAll('.shortcut').forEach(button => {
    button.addEventListener('click', () => navigate(button.dataset.url));
  });
  if (root.classList.contains('active') || !root.hidden) {
    setTimeout(() => { if (!root.hidden) root.querySelector('[data-role="search-input"]')?.focus(); }, 50);
  }
}

function getDayPeriod() {
  const hour = new Date().getHours();
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}

function rowIcon(url, fallback) {
  if (/^https?:\/\//i.test(url)) {
    return '<span class="shortcut-icon row-favicon" style="width:38px;height:38px">' + faviconHtml(url, 'row-favicon-inner') + '</span>';
  }
  return '<span class="shortcut-icon" style="width:38px;height:38px;background:#eef0f4;color:#777;font-size:13px">' + fallback + '</span>';
}

function renderPanel(root, type) {
  let title = '';
  let rows = '';
  if (type === 'history') {
    title = 'History';
    const history = settings.history;
    rows = history.map(url =>
      '<button class="panel-row" data-url="' + escapeHtml(url.url) + '">' +
        rowIcon(url.url, 'H') +
        '<span><strong>' + escapeHtml(url.title || pageTitle(url.url)) + '</strong><small>' + escapeHtml(url.url) + '</small></span>' +
      '</button>'
    ).join('') || '<p>No browsing history yet.</p>';
    if (history.length) rows += '<button type="button" class="clear-history" data-role="clear-history">Clear browsing history</button>';
  } else if (type === 'downloads') {
    title = 'Downloads';
    rows = '<p>No recent downloads.</p>';
  } else if (type === 'bookmarks') {
    title = 'Bookmarks';
    rows = settings.bookmarks.map(bookmark =>
      '<button class="panel-row" data-url="' + escapeHtml(bookmark.url) + '">' +
        rowIcon(bookmark.url, '★') +
        '<span><strong>' + escapeHtml(bookmark.title) + '</strong><small>' + escapeHtml(bookmark.url) + '</small></span>' +
      '</button>'
    ).join('') || '<p>No bookmarks yet. Use the star in the address bar to save a page.</p>';
  } else {
    title = 'Settings';
    rows =
      '<form class="settings-form" data-role="settings-form">' +
        '<section class="settings-section">' +
          '<h2>Appearance</h2>' +
          '<label class="setting-control">Theme' +
            '<select data-setting="theme">' +
              '<option value="light" ' + (settings.theme === 'light' ? 'selected' : '') + '>Light</option>' +
              '<option value="dark" ' + (settings.theme === 'dark' ? 'selected' : '') + '>Dark</option>' +
            '</select>' +
          '</label>' +
          '<label class="setting-control">Accent color' +
            '<input data-setting="accent" type="color" value="' + settings.accent + '">' +
          '</label>' +
          '<label class="setting-control">New tab greeting' +
            '<input data-setting="greeting" type="text" maxlength="40" placeholder="Leave blank for time-of-day greeting" value="' + escapeHtml(settings.greeting) + '">' +
          '</label>' +
          '<label class="setting-control">Show bookmarks bar' +
            '<input data-setting="bookmarks-bar" type="checkbox" ' + (settings.showBookmarksBar ? 'checked' : '') + '>' +
          '</label>' +
        '</section>' +
        '<section class="settings-section">' +
          '<h2>Search</h2>' +
          '<label class="setting-control">Search engine' +
            '<select data-setting="engine">' +
              ['DuckDuckGo', 'Google', 'Bing'].map(engine => '<option ' + (settings.searchEngine === engine ? 'selected' : '') + '>' + engine + '</option>').join('') +
            '</select>' +
          '</label>' +
        '</section>' +
        '<section class="settings-section">' +
          '<h2>Workspaces</h2>' +
          '<div class="shortcut-editor">' +
            workspaceState.workspaces.map(w =>
              '<div class="shortcut-edit-row workspace-row">' +
                '<span>' + escapeHtml(w.name) + (w.id === workspaceState.activeWorkspaceId ? ' <em class="workspace-current">Current</em>' : '') + '</span>' +
                '<small>' + ((workspaceState.sessions[w.id]?.tabs.length) ?? (w.id === workspaceState.activeWorkspaceId ? tabs.length : 0)) + ' tab(s)</small>' +
                (w.id === workspaceState.activeWorkspaceId
                  ? '<span></span>'
                  : '<button type="button" class="workspace-switch" data-workspace-id="' + escapeHtml(w.id) + '">Switch</button>') +
              '</div>'
            ).join('') +
          '</div>' +
        '</section>' +
        '<section class="settings-section">' +
          '<h2>New tab shortcuts</h2>' +
          '<div class="shortcut-editor">' +
            settings.shortcuts.map((shortcut, index) =>
              '<div class="shortcut-edit-row">' +
                '<span>' + escapeHtml(shortcut.name) + '</span>' +
                '<small>' + escapeHtml(shortcut.url) + '</small>' +
                '<button type="button" class="remove-shortcut" data-index="' + index + '" aria-label="Remove ' + escapeHtml(shortcut.name) + '">Remove</button>' +
              '</div>'
            ).join('') +
          '</div>' +
          '<div class="add-shortcut">' +
            '<input data-setting="shortcut-name" type="text" maxlength="24" placeholder="Name" aria-label="Shortcut name">' +
            '<input data-setting="shortcut-url" type="text" placeholder="https://example.com" aria-label="Shortcut URL">' +
            '<button type="button" data-setting="add-shortcut">Add</button>' +
          '</div>' +
        '</section>' +
        '<section class="settings-section settings-about">' +
          '<h2>About this app</h2>' +
          '<p>Nova is a customizable browser-style web app, not a standalone browser. It embeds sites that allow it. Search queries are sent to Bing for in-app results when DuckDuckGo or Google is selected; the selected engine can still be opened in a separate tab. Settings, bookmarks, history, open tabs, and workspaces are saved in this browser.</p>' +
          '<button type="button" data-setting="reset">Reset customization</button>' +
        '</section>' +
        '<p class="settings-note">Changes are saved on this device.</p>' +
      '</form>';
  }
  root.innerHTML = '<div class="simple-panel"><div class="panel-inner"><h1>' + title + '</h1>' + rows + '</div></div>';
  root.querySelectorAll('[data-url]').forEach(row => row.addEventListener('click', () => navigate(row.dataset.url)));
  root.querySelector('[data-role="clear-history"]')?.addEventListener('click', () => {
    settings.history = [];
    saveSettings();
    refreshInternalPanels();
  });
  if (type === 'settings') bindSettings(root);
}

function bindSettings(root) {
  const q = sel => root.querySelector(sel);
  q('[data-setting="theme"]').addEventListener('change', event => {
    settings.theme = event.target.value;
    saveSettings();
  });
  q('[data-setting="accent"]').addEventListener('input', event => {
    settings.accent = event.target.value;
    saveSettings();
    renderBookmarksBar();
  });
  q('[data-setting="greeting"]').addEventListener('change', event => {
    settings.greeting = event.target.value.trim().slice(0, 40);
    saveSettings();
    refreshInternalPanels();
  });
  q('[data-setting="bookmarks-bar"]').addEventListener('change', event => {
    setBookmarksBar(event.target.checked);
  });
  q('[data-setting="engine"]').addEventListener('change', event => {
    settings.searchEngine = event.target.value;
    saveSettings();
  });
  root.querySelectorAll('.workspace-switch').forEach(button => button.addEventListener('click', () => switchWorkspace(button.dataset.workspaceId)));
  root.querySelectorAll('.remove-shortcut').forEach(button => button.addEventListener('click', () => {
    settings.shortcuts.splice(Number(button.dataset.index), 1);
    saveSettings();
    refreshInternalPanels();
  }));
  q('[data-setting="add-shortcut"]').addEventListener('click', () => {
    const nameInput = q('[data-setting="shortcut-name"]');
    const urlInput = q('[data-setting="shortcut-url"]');
    const name = nameInput.value.trim();
    const rawUrl = urlInput.value.trim();
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl;
    let parsed;
    try { parsed = new URL(url); } catch {}
    if (!name || !parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      showToast('Enter a name and a valid website address.');
      return;
    }
    if (settings.shortcuts.length >= 12) {
      showToast('You can add up to 12 shortcuts.');
      return;
    }
    settings.shortcuts.push({ name, url: parsed.href, color: settings.accent, letter: name.slice(0, 2).toUpperCase() });
    saveSettings();
    refreshInternalPanels();
  });
  q('[data-setting="reset"]').addEventListener('click', () => {
    const bookmarks = settings.bookmarks;
    const history = settings.history;
    settings = loadSettings();
    settings.theme = 'light';
    settings.accent = '#6f7ce8';
    settings.searchEngine = 'DuckDuckGo';
    settings.greeting = '';
    settings.shortcuts = defaultShortcuts.map(item => ({ ...item }));
    settings.bookmarks = bookmarks;
    settings.history = history;
    settings.showBookmarksBar = true;
    saveSettings();
    renderBookmarksBar();
    refreshInternalPanels();
  });
}

/* ---------- External pages & embed-blocked bar ---------- */

const KNOWN_BLOCKERS = ['youtube.com', 'github.com', 'reddit.com', 'x.com', 'twitter.com', 'mail.google.com', 'google.com', 'instagram.com', 'tiktok.com', 'discord.com'];

function isKnownBlocker(url) {
  const host = hostnameOf(url).toLowerCase();
  if (!host) return false;
  // Bing results are the in-app search fallback and normally embed fine.
  if (host === 'www.bing.com' || host === 'bing.com') return false;
  return KNOWN_BLOCKERS.some(domain => host === domain || host.endsWith('.' + domain));
}

function renderExternal(root, tab) {
  const url = tab.url;
  let hostname = tab.title;
  try { hostname = new URL(url).hostname.replace(/^www\./, '') || tab.title; } catch {}
  const message = tab.searchFallbackEngine
    ? escapeHtml(tab.searchFallbackEngine) + ' blocks embedding, so these in-app results use Bing.'
    : "Some sites block embedding. If the page doesn't load, open it separately.";
  const links = tab.searchFallbackUrl
    ? '<div class="external-page-links">' +
         '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">Open Bing in new tab</a>' +
         '<a href="' + escapeHtml(tab.searchFallbackUrl) + '" target="_blank" rel="noopener noreferrer">Open ' + escapeHtml(tab.searchFallbackEngine) + ' in new tab</a>' +
       '</div>'
    : '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">Open in new tab</a>';
  const blocked = isKnownBlocker(url);
  const barText = blocked
    ? '<strong>' + escapeHtml(hostname) + '</strong> usually blocks embedding, so it may appear blank here.'
    : 'Some sites block embedding in frames.';
  const showBar = !tab.embedBarDismissed;
  root.innerHTML =
    '<div class="external-page">' +
      (showBar
        ? '<div class="embed-bar' + (blocked ? ' embed-bar-strong' : '') + '" role="status">' +
            '<span class="embed-bar-icon" aria-hidden="true">' + (blocked ? '⚠' : 'ℹ') + '</span>' +
            '<p>' + barText + '</p>' +
            '<a class="embed-bar-button primary" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">Open in new tab</a>' +
            '<button type="button" class="embed-bar-button" data-action="reload-frame">Reload</button>' +
            '<button type="button" class="embed-bar-close" data-action="dismiss-bar" aria-label="Dismiss notice" title="Dismiss">×</button>' +
          '</div>'
        : '') +
      '<iframe class="page-frame" src="' + escapeHtml(url) + '" title="' + escapeHtml(hostname) + '"></iframe>' +
      '<div class="external-page-actions">' +
        '<p>' + message + '</p>' +
        links +
      '</div>' +
    '</div>';
  root.querySelector('[data-action="dismiss-bar"]')?.addEventListener('click', () => {
    tab.embedBarDismissed = true;
    root.querySelector('.embed-bar')?.remove();
  });
  root.querySelector('[data-action="reload-frame"]')?.addEventListener('click', () => reloadTab(tab.id));
}

function renderInto(root, tab) {
  const url = tab.url;
  if (url === 'nova://newtab') return renderNewTab(root);
  if (url === 'nova://history') return renderPanel(root, 'history');
  if (url === 'nova://downloads') return renderPanel(root, 'downloads');
  if (url === 'nova://bookmarks') return renderPanel(root, 'bookmarks');
  if (url === 'nova://settings') return renderPanel(root, 'settings');
  return renderExternal(root, tab);
}

function refreshInternalPanels() {
  tabs.forEach(tab => {
    if (tab.url.startsWith('nova://') && panels.has(tab.id)) renderTabPanel(tab);
  });
}

function reloadTab(id = activeTabId) {
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  tab.reloadNonce = (tab.reloadNonce || 0) + 1;
  tab.embedBarDismissed = false;
  renderTabPanel(tab, true);
}

/* ---------- Bookmarks bar ---------- */

function renderBookmarksBar() {
  const show = settings.showBookmarksBar !== false;
  bookmarksBarEl.hidden = !show;
  shellEl.classList.toggle('has-bookmarks-bar', show);
  const toggle = document.getElementById('toggle-bookmarks-bar');
  if (toggle) toggle.querySelector('span').textContent = show ? 'Hide bookmarks bar' : 'Show bookmarks bar';
  if (!show) return;
  if (!settings.bookmarks.length) {
    bookmarksBarEl.innerHTML = '<span class="bookmarks-bar-hint">Your bookmarks will appear here. Click the star in the address bar to save a page.</span>';
    return;
  }
  bookmarksBarEl.innerHTML = settings.bookmarks.map(bookmark =>
    '<button class="bookmarks-bar-item" data-url="' + escapeHtml(bookmark.url) + '" title="' + escapeHtml(bookmark.title + '\n' + bookmark.url) + '">' +
      faviconHtml(bookmark.url, 'bar-favicon') +
      '<span>' + escapeHtml(bookmark.title || pageTitle(bookmark.url)) + '</span>' +
    '</button>'
  ).join('');
  bookmarksBarEl.querySelectorAll('.bookmarks-bar-item').forEach(button => {
    button.addEventListener('click', () => navigate(button.dataset.url));
  });
}

function setBookmarksBar(show) {
  settings.showBookmarksBar = Boolean(show);
  saveSettings();
  renderBookmarksBar();
  refreshInternalPanels();
}

/* ---------- Address bar autocomplete ---------- */

let suggestionItems = [];
let suggestionIndex = -1;
let addressEdited = false;

function buildSuggestions(raw) {
  const value = raw.trim();
  const query = addressEdited ? value.toLowerCase() : '';
  const items = [];
  const seen = new Set();
  const add = (item) => {
    if (!item.url || seen.has(item.url) || items.length >= 7) return;
    seen.add(item.url);
    items.push(item);
  };
  const matches = (title, url) => !query || (title || '').toLowerCase().includes(query) || (url || '').toLowerCase().includes(query);
  settings.bookmarks.forEach(b => { if (matches(b.title, b.url)) add({ kind: 'Bookmark', title: b.title, url: b.url }); });
  settings.shortcuts.forEach(s => { if (matches(s.name, s.url)) add({ kind: 'Shortcut', title: s.name, url: s.url }); });
  settings.history.forEach(h => { if (matches(h.title, h.url)) add({ kind: 'History', title: h.title || pageTitle(h.url), url: h.url }); });
  const searchQuery = addressEdited ? getSearchQuery(value) : null;
  if (searchQuery) items.unshift({ kind: 'Search', search: true, title: 'Search ' + settings.searchEngine + ' for “' + searchQuery + '”', url: null, query: searchQuery });
  return items;
}

function showSuggestions() {
  suggestionItems = buildSuggestions(addressEl.value);
  suggestionIndex = -1;
  if (!suggestionItems.length) { hideSuggestions(); return; }
  suggestionsEl.innerHTML = suggestionItems.map((item, index) =>
    '<button type="button" class="suggestion' + (item.search ? ' suggestion-search' : '') + '" role="option" id="suggestion-' + index + '" data-index="' + index + '" aria-selected="false">' +
      (item.search
        ? '<span class="favicon suggestion-icon"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></span>'
        : faviconHtml(item.url)) +
      '<span class="suggestion-title">' + escapeHtml(item.title) + '</span>' +
      (item.url ? '<span class="suggestion-url">' + escapeHtml(item.url) + '</span>' : '') +
      '<span class="suggestion-kind">' + item.kind + '</span>' +
    '</button>'
  ).join('');
  suggestionsEl.hidden = false;
  addressEl.setAttribute('aria-expanded', 'true');
  suggestionsEl.querySelectorAll('.suggestion').forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => chooseSuggestion(Number(button.dataset.index)));
  });
}

function hideSuggestions() {
  suggestionsEl.hidden = true;
  suggestionIndex = -1;
  addressEl.setAttribute('aria-expanded', 'false');
  addressEl.removeAttribute('aria-activedescendant');
}

function highlightSuggestion(index) {
  suggestionIndex = index;
  suggestionsEl.querySelectorAll('.suggestion').forEach((el, i) => {
    el.classList.toggle('highlighted', i === index);
    el.setAttribute('aria-selected', i === index ? 'true' : 'false');
  });
  if (index >= 0) {
    addressEl.setAttribute('aria-activedescendant', 'suggestion-' + index);
    const item = suggestionItems[index];
    addressEl.value = item.search ? item.query : item.url;
  } else {
    addressEl.removeAttribute('aria-activedescendant');
  }
}

function chooseSuggestion(index) {
  const item = suggestionItems[index];
  if (!item) return;
  hideSuggestions();
  navigate(item.search ? item.query : item.url);
  addressEl.blur();
}

addressEl.addEventListener('input', () => {
  addressEdited = true;
  showSuggestions();
});
addressEl.addEventListener('focus', () => {
  addressEl.select();
  addressEdited = false;
  showSuggestions();
});
addressEl.addEventListener('blur', () => setTimeout(hideSuggestions, 120));
addressEl.addEventListener('keydown', event => {
  if (suggestionsEl.hidden) {
    if (event.key === 'ArrowDown') { addressEdited = true; showSuggestions(); if (!suggestionsEl.hidden) event.preventDefault(); }
    return;
  }
  const count = suggestionItems.length;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    highlightSuggestion(suggestionIndex + 1 >= count ? -1 : suggestionIndex + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    highlightSuggestion(suggestionIndex - 1 < -1 ? count - 1 : suggestionIndex - 1);
  } else if (event.key === 'Enter') {
    if (suggestionIndex >= 0) {
      event.preventDefault();
      chooseSuggestion(suggestionIndex);
    } else {
      hideSuggestions();
    }
  } else if (event.key === 'Escape') {
    event.preventDefault();
    hideSuggestions();
    addressEl.value = activeTab().url;
  }
});

/* ---------- Workspace switcher ---------- */

function updateProfileButton() {
  const ws = activeWorkspace();
  const letter = (ws.name.trim().charAt(0) || 'P').toUpperCase();
  profileButton.textContent = letter;
  profileButton.title = 'Workspace: ' + ws.name;
  profileButton.setAttribute('aria-label', 'Workspace: ' + ws.name);
}

function renderWorkspacePopover() {
  workspacePopover.innerHTML =
    '<div class="workspace-heading">Workspaces</div>' +
    workspaceState.workspaces.map(w =>
      '<button class="workspace-option' + (w.id === workspaceState.activeWorkspaceId ? ' current' : '') + '" data-workspace-id="' + escapeHtml(w.id) + '">' +
        '<span class="workspace-avatar">' + escapeHtml((w.name.charAt(0) || '?').toUpperCase()) + '</span>' +
        '<span class="workspace-name">' + escapeHtml(w.name) + '</span>' +
        (w.id === workspaceState.activeWorkspaceId ? '<span class="workspace-check">✓</span>' : '') +
      '</button>'
    ).join('') +
    '<form class="workspace-create" id="workspace-create-form">' +
      '<input id="workspace-name-input" type="text" maxlength="24" placeholder="New workspace name" aria-label="New workspace name" autocomplete="off">' +
      '<button type="submit">Add</button>' +
    '</form>' +
    '<div class="menu-separator"></div>' +
    '<button id="workspace-settings"><span>Settings</span><kbd>Ctrl ,</kbd></button>';
  workspacePopover.querySelectorAll('.workspace-option').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    workspacePopover.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
    switchWorkspace(button.dataset.workspaceId);
  }));
  workspacePopover.querySelector('#workspace-create-form').addEventListener('submit', event => {
    event.preventDefault();
    event.stopPropagation();
    const input = workspacePopover.querySelector('#workspace-name-input');
    const name = input.value.trim().slice(0, 24);
    if (!name) { showToast('Enter a workspace name.'); return; }
    if (workspaceState.workspaces.some(w => w.name.toLowerCase() === name.toLowerCase())) { showToast('That workspace already exists.'); return; }
    if (workspaceState.workspaces.length >= 12) { showToast('You can have up to 12 workspaces.'); return; }
    saveSession();
    const ws = { id: makeId(), name };
    workspaceState.workspaces.push(ws);
    workspaceState.sessions[ws.id] = freshSession();
    workspacePopover.hidden = true;
    profileButton.setAttribute('aria-expanded', 'false');
    switchWorkspace(ws.id);
    showToast('Workspace “' + name + '” created.');
  });
  workspacePopover.querySelector('#workspace-create-form').addEventListener('click', event => event.stopPropagation());
  workspacePopover.querySelector('#workspace-settings').addEventListener('click', () => {
    workspacePopover.hidden = true;
    navigate('nova://settings');
  });
}

function switchWorkspace(id) {
  if (!workspaceState.workspaces.some(w => w.id === id)) return;
  if (id === workspaceState.activeWorkspaceId) return;
  saveSession();
  workspaceState.activeWorkspaceId = id;
  loadActiveWorkspaceSession();
  clearAllPanels();
  hideSuggestions();
  updateProfileButton();
  render();
  showToast('Switched to ' + activeWorkspace().name + '.');
}

/* ---------- Popovers ---------- */

function closePopovers(except) {
  if (except !== menu) menu.hidden = true;
  if (except !== workspacePopover) { workspacePopover.hidden = true; profileButton.setAttribute('aria-expanded', 'false'); }
  if (except !== tabContextMenu) tabContextMenu.hidden = true;
}

/* ---------- Main render ---------- */

function render(forceActive = false) {
  renderTabs();
  syncPanels(forceActive);
  const tab = activeTab();
  if (document.activeElement !== addressEl) addressEl.value = tab.url;
  document.getElementById('back').disabled = tab.historyIndex <= 0;
  document.getElementById('forward').disabled = tab.historyIndex >= tab.history.length - 1;
  updateBookmarkButton();
  renderBookmarksBar();
  updateProfileButton();
  saveSession();
}

function updateBookmarkButton() {
  const button = document.getElementById('bookmark');
  const saved = settings.bookmarks.some(item => item.url === activeTab().url);
  button.classList.toggle('active', saved);
  button.setAttribute('aria-label', saved ? 'Remove bookmark' : 'Bookmark this page');
  button.title = saved ? 'Remove bookmark' : 'Bookmark';
}

/* ---------- Events ---------- */

document.getElementById('new-tab').addEventListener('click', newTab);
addressForm.addEventListener('submit', event => {
  event.preventDefault();
  hideSuggestions();
  navigate(addressEl.value);
  addressEl.blur();
});

document.getElementById('back').addEventListener('click', () => {
  const tab = activeTab();
  if (tab.historyIndex > 0) {
    tab.historyIndex--;
    tab.url = tab.history[tab.historyIndex];
    tab.title = pageTitle(tab.url);
    tab.searchFallbackUrl = null;
    tab.searchFallbackEngine = null;
    render();
  }
});
document.getElementById('forward').addEventListener('click', () => {
  const tab = activeTab();
  if (tab.historyIndex < tab.history.length - 1) {
    tab.historyIndex++;
    tab.url = tab.history[tab.historyIndex];
    tab.title = pageTitle(tab.url);
    tab.searchFallbackUrl = null;
    tab.searchFallbackEngine = null;
    render();
  }
});
document.getElementById('reload').addEventListener('click', () => reloadTab());
document.getElementById('bookmark').addEventListener('click', () => {
  const tab = activeTab();
  const existing = settings.bookmarks.findIndex(item => item.url === tab.url);
  if (existing >= 0) {
    settings.bookmarks.splice(existing, 1);
    showToast('Bookmark removed.');
  } else {
    settings.bookmarks.unshift({ title: tab.title, url: tab.url });
    showToast('Bookmark saved.');
  }
  saveSettings();
  updateBookmarkButton();
  renderBookmarksBar();
  refreshInternalPanels();
});
document.getElementById('menu').addEventListener('click', event => {
  event.stopPropagation();
  const willOpen = menu.hidden;
  closePopovers(menu);
  menu.hidden = !willOpen;
});
profileButton.addEventListener('click', event => {
  event.stopPropagation();
  const willOpen = workspacePopover.hidden;
  closePopovers(workspacePopover);
  if (willOpen) renderWorkspacePopover();
  workspacePopover.hidden = !willOpen;
  profileButton.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
});
workspacePopover.addEventListener('click', event => event.stopPropagation());
document.addEventListener('click', () => closePopovers());
document.addEventListener('contextmenu', event => {
  if (!event.target.closest('.tab')) tabContextMenu.hidden = true;
});
window.addEventListener('resize', () => { tabContextMenu.hidden = true; });

document.getElementById('reopen-tab').addEventListener('click', reopenClosedTab);
document.getElementById('toggle-bookmarks-bar').addEventListener('click', () => setBookmarksBar(settings.showBookmarksBar === false));
document.getElementById('open-history').addEventListener('click', () => navigate('nova://history'));
document.getElementById('open-bookmarks').addEventListener('click', () => navigate('nova://bookmarks'));
document.getElementById('open-downloads').addEventListener('click', () => navigate('nova://downloads'));
document.getElementById('open-settings').addEventListener('click', () => navigate('nova://settings'));
document.getElementById('downloads').addEventListener('click', () => navigate('nova://downloads'));
document.getElementById('security').addEventListener('click', () => {
  const url = activeTab().url;
  showToast(url.startsWith('https://') ? 'Secure HTTPS address.' : url.startsWith('nova://') ? 'Nova internal page.' : 'This address is not using HTTPS.');
});

document.addEventListener('keydown', event => {
  const shortcutKey = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  if (event.key === 'Escape') {
    closePopovers();
  }
  if (mod && shortcutKey === 'l') {
    event.preventDefault();
    addressEl.focus();
  }
  if (mod && shortcutKey === 't' && event.shiftKey) {
    event.preventDefault();
    reopenClosedTab();
  } else if (mod && shortcutKey === 't') {
    event.preventDefault();
    newTab();
  }
  if (mod && shortcutKey === 'b' && event.shiftKey) {
    event.preventDefault();
    setBookmarksBar(settings.showBookmarksBar === false);
  }
  if (mod && shortcutKey === 'w') {
    event.preventDefault();
    closeTab(activeTabId, { fromShortcut: true });
  }
  if (mod && shortcutKey === 'h') {
    event.preventDefault();
    navigate('nova://history');
  }
  if (mod && shortcutKey === 'j') {
    event.preventDefault();
    navigate('nova://downloads');
  }
  if (mod && shortcutKey === ',') {
    event.preventDefault();
    navigate('nova://settings');
  }
  if (mod && event.key === 'Tab' && tabs.length > 1) {
    event.preventDefault();
    const index = tabs.findIndex(t => t.id === activeTabId);
    const next = (index + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length;
    activeTabId = tabs[next].id;
    render();
  }
});

window.addEventListener('beforeunload', saveSession);

applySettings();
updateProfileButton();
render();
