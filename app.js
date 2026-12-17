const tabsEl = document.getElementById('tabs');
const contentEl = document.getElementById('content');
const addressEl = document.getElementById('address');
const addressForm = document.getElementById('address-form');
const menu = document.getElementById('menu-popover');
const STORAGE_KEY = 'nova-browser-settings-v1';

const defaultShortcuts = [
  { name: 'YouTube', url: 'https://www.youtube.com', color: '#ef4444', letter: '▶' },
  { name: 'Wikipedia', url: 'https://www.wikipedia.org', color: '#5f6268', letter: 'W' },
  { name: 'GitHub', url: 'https://github.com', color: '#24292f', letter: 'GH' },
  { name: 'Reddit', url: 'https://www.reddit.com', color: '#ff5714', letter: 'r/' },
  { name: 'X', url: 'https://x.com', color: '#202124', letter: 'X' },
  { name: 'Gmail', url: 'https://mail.google.com', color: '#e64d4d', letter: 'M' }
];

function loadSettings() {
  const defaults = { theme: 'light', accent: '#6f7ce8', searchEngine: 'DuckDuckGo', greeting: '', shortcuts: defaultShortcuts, bookmarks: [], history: [] };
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
      ).slice(-200) : []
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

let tabs = [{
  id: crypto.randomUUID(),
  title: 'New Tab',
  url: 'nova://newtab',
  history: ['nova://newtab'],
  historyIndex: 0
}];
let activeTabId = tabs[0].id;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function activeTab() {
  return tabs.find(tab => tab.id === activeTabId);
}

function renderTabs() {
  tabsEl.innerHTML = tabs.map(tab => `
    <div class="tab ${tab.id === activeTabId ? 'active' : ''}" data-tab-id="${tab.id}" title="${escapeHtml(tab.title)}" role="button" tabindex="0">
      <span class="tab-favicon">${tab.url === 'nova://newtab' ? 'N' : '•'}</span>
      <span class="tab-title">${escapeHtml(tab.title)}</span>
      <button class="tab-close" data-close-id="${tab.id}" aria-label="Close tab">×</button>
    </div>
  `).join('');

  tabsEl.querySelectorAll('.tab').forEach(tabButton => {
    tabButton.addEventListener('click', event => {
      if (event.target.classList.contains('tab-close')) return;
      activeTabId = tabButton.dataset.tabId;
      render();
    });
    tabButton.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activeTabId = tabButton.dataset.tabId;
        render();
      }
    });
  });
  tabsEl.querySelectorAll('.tab-close').forEach(closeButton => {
    closeButton.addEventListener('click', event => {
      event.stopPropagation();
      closeTab(closeButton.dataset.closeId);
    });
  });
}

function closeTab(id) {
  if (tabs.length === 1) {
    tabs = [{ id: crypto.randomUUID(), title: 'New Tab', url: 'nova://newtab', history: ['nova://newtab'], historyIndex: 0 }];
  } else {
    const index = tabs.findIndex(tab => tab.id === id);
    tabs.splice(index, 1);
    if (activeTabId === id) activeTabId = tabs[Math.max(0, index - 1)].id;
  }
  render();
}

function newTab() {
  const tab = { id: crypto.randomUUID(), title: 'New Tab', url: 'nova://newtab', history: ['nova://newtab'], historyIndex: 0 };
  tabs.push(tab);
  activeTabId = tab.id;
  render();
}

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
    ? `https://www.bing.com/search?q=${encodeURIComponent(searchQuery)}`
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
  render();
}

function renderNewTab() {
  const greeting = settings.greeting ? `Hello, ${escapeHtml(settings.greeting)}` : `Good ${getDayPeriod()}`;
  contentEl.innerHTML = `
    <div class="new-tab-page">
      <div class="new-tab-inner">
        <div class="brand-mark"><span>N</span></div>
        <h1>${greeting}</h1>
        <form class="search-box" id="search-form">
          <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
          <input id="search-input" type="search" placeholder="Search the web or enter address" autocomplete="off" aria-label="Search">
        </form>
        <p class="search-hint">For in-app results, Nova sends searches to Bing when DuckDuckGo or Google is selected. You can still open your chosen engine in a separate tab.</p>
        <div class="shortcuts">
          ${settings.shortcuts.map(site => `
            <button class="shortcut" data-url="${escapeHtml(site.url)}">
              <span class="shortcut-icon" style="background:${escapeHtml(site.color || settings.accent)}">${escapeHtml(site.letter || site.name.slice(0, 2))}</span>
              <span class="shortcut-name">${escapeHtml(site.name)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  document.getElementById('search-form').addEventListener('submit', event => {
    event.preventDefault();
    navigate(document.getElementById('search-input').value);
  });
  contentEl.querySelectorAll('.shortcut').forEach(button => {
    button.addEventListener('click', () => navigate(button.dataset.url));
  });
  setTimeout(() => document.getElementById('search-input')?.focus(), 50);
}

function getDayPeriod() {
  const hour = new Date().getHours();
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}

function renderPanel(type) {
  let title = '';
  let rows = '';
  if (type === 'history') {
    title = 'History';
    const history = settings.history;
    rows = history.map(url => `
      <button class="panel-row" data-url="${escapeHtml(url.url)}">
        <span class="shortcut-icon" style="width:38px;height:38px;background:#eef0f4;color:#777;font-size:13px">H</span>
        <span><strong>${escapeHtml(url.title || pageTitle(url.url))}</strong><small>${escapeHtml(url.url)}</small></span>
      </button>
    `).join('') || '<p>No browsing history yet.</p>';
    if (history.length) rows += '<button type="button" class="clear-history" id="clear-history">Clear browsing history</button>';
  } else if (type === 'downloads') {
    title = 'Downloads';
    rows = '<p>No recent downloads.</p>';
  } else if (type === 'bookmarks') {
    title = 'Bookmarks';
    rows = settings.bookmarks.map(bookmark => `
      <button class="panel-row" data-url="${escapeHtml(bookmark.url)}">
        <span class="shortcut-icon" style="width:38px;height:38px;background:${settings.accent};font-size:13px">★</span>
        <span><strong>${escapeHtml(bookmark.title)}</strong><small>${escapeHtml(bookmark.url)}</small></span>
      </button>
    `).join('') || '<p>No bookmarks yet. Use the star in the address bar to save a page.</p>';
  } else {
    title = 'Settings';
    rows = `
      <form class="settings-form" id="settings-form">
        <section class="settings-section">
          <h2>Appearance</h2>
          <label class="setting-control">Theme
            <select id="theme-setting">
              <option value="light" ${settings.theme === 'light' ? 'selected' : ''}>Light</option>
              <option value="dark" ${settings.theme === 'dark' ? 'selected' : ''}>Dark</option>
            </select>
          </label>
          <label class="setting-control">Accent color
            <input id="accent-setting" type="color" value="${settings.accent}">
          </label>
          <label class="setting-control">New tab greeting
            <input id="greeting-setting" type="text" maxlength="40" placeholder="Leave blank for time-of-day greeting" value="${escapeHtml(settings.greeting)}">
          </label>
        </section>
        <section class="settings-section">
          <h2>Search</h2>
          <label class="setting-control">Search engine
            <select id="engine-setting">
              ${['DuckDuckGo', 'Google', 'Bing'].map(engine => `<option ${settings.searchEngine === engine ? 'selected' : ''}>${engine}</option>`).join('')}
            </select>
          </label>
        </section>
        <section class="settings-section">
          <h2>New tab shortcuts</h2>
          <div class="shortcut-editor">
            ${settings.shortcuts.map((shortcut, index) => `
              <div class="shortcut-edit-row">
                <span>${escapeHtml(shortcut.name)}</span>
                <small>${escapeHtml(shortcut.url)}</small>
                <button type="button" class="remove-shortcut" data-index="${index}" aria-label="Remove ${escapeHtml(shortcut.name)}">Remove</button>
              </div>
            `).join('')}
          </div>
          <div class="add-shortcut">
            <input id="shortcut-name" type="text" maxlength="24" placeholder="Name" aria-label="Shortcut name">
            <input id="shortcut-url" type="text" placeholder="https://example.com" aria-label="Shortcut URL">
            <button type="button" id="add-shortcut">Add</button>
          </div>
        </section>
        <section class="settings-section settings-about">
          <h2>About this app</h2>
          <p>Nova is a customizable browser-style web app, not a standalone browser. It embeds sites that allow it. Search queries are sent to Bing for in-app results when DuckDuckGo or Google is selected; the selected engine can still be opened in a separate tab. Settings, bookmarks, and history are saved in this browser.</p>
          <button type="button" id="reset-settings">Reset customization</button>
        </section>
        <p class="settings-note">Changes are saved on this device.</p>
      </form>
    `;
  }
  contentEl.innerHTML = `<div class="simple-panel"><div class="panel-inner"><h1>${title}</h1>${rows}</div></div>`;
  contentEl.querySelectorAll('[data-url]').forEach(row => row.addEventListener('click', () => navigate(row.dataset.url)));
  document.getElementById('clear-history')?.addEventListener('click', () => {
    settings.history = [];
    saveSettings();
    renderPanel('history');
  });
  if (type === 'settings') bindSettings();
}

function bindSettings() {
  document.getElementById('theme-setting').addEventListener('change', event => {
    settings.theme = event.target.value;
    saveSettings();
  });
  document.getElementById('accent-setting').addEventListener('input', event => {
    settings.accent = event.target.value;
    saveSettings();
  });
  document.getElementById('greeting-setting').addEventListener('change', event => {
    settings.greeting = event.target.value.trim().slice(0, 40);
    saveSettings();
  });
  document.getElementById('engine-setting').addEventListener('change', event => {
    settings.searchEngine = event.target.value;
    saveSettings();
  });
  contentEl.querySelectorAll('.remove-shortcut').forEach(button => button.addEventListener('click', () => {
    settings.shortcuts.splice(Number(button.dataset.index), 1);
    saveSettings();
    renderPanel('settings');
  }));
  document.getElementById('add-shortcut').addEventListener('click', () => {
    const nameInput = document.getElementById('shortcut-name');
    const urlInput = document.getElementById('shortcut-url');
    const name = nameInput.value.trim();
    const rawUrl = urlInput.value.trim();
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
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
    renderPanel('settings');
  });
  document.getElementById('reset-settings').addEventListener('click', () => {
    settings = loadSettings();
    settings.theme = 'light';
    settings.accent = '#6f7ce8';
    settings.searchEngine = 'DuckDuckGo';
    settings.greeting = '';
    settings.shortcuts = defaultShortcuts.map(item => ({ ...item }));
    saveSettings();
    renderPanel('settings');
  });
}

function renderPage() {
  const tab = activeTab();
  const url = tab.url;

  if (url === 'nova://newtab') return renderNewTab();
  if (url === 'nova://history') return renderPanel('history');
  if (url === 'nova://downloads') return renderPanel('downloads');
  if (url === 'nova://bookmarks') return renderPanel('bookmarks');
  if (url === 'nova://settings') return renderPanel('settings');

  let hostname = tab.title;
  try { hostname = new URL(url).hostname.replace(/^www\./, '') || tab.title; } catch {}
  const message = tab.searchFallbackEngine
    ? `${escapeHtml(tab.searchFallbackEngine)} blocks embedding, so these in-app results use Bing.`
    : "Some sites block embedding. If the page doesn't load, open it separately.";
  const links = tab.searchFallbackUrl
    ? `<div class="external-page-links">
         <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open Bing in new tab</a>
         <a href="${escapeHtml(tab.searchFallbackUrl)}" target="_blank" rel="noopener noreferrer">Open ${escapeHtml(tab.searchFallbackEngine)} in new tab</a>
       </div>`
    : `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open in new tab</a>`;
  contentEl.innerHTML = `
    <div class="external-page">
      <iframe class="page-frame" src="${escapeHtml(url)}" title="${escapeHtml(hostname)}"></iframe>
      <div class="external-page-actions">
        <p>${message}</p>
        ${links}
      </div>
    </div>
  `;
}

function render() {
  renderTabs();
  renderPage();
  const tab = activeTab();
  addressEl.value = tab.url;
  document.getElementById('back').disabled = tab.historyIndex <= 0;
  document.getElementById('forward').disabled = tab.historyIndex >= tab.history.length - 1;
  updateBookmarkButton();
}

function updateBookmarkButton() {
  const button = document.getElementById('bookmark');
  const saved = settings.bookmarks.some(item => item.url === activeTab().url);
  button.classList.toggle('active', saved);
  button.setAttribute('aria-label', saved ? 'Remove bookmark' : 'Bookmark this page');
  button.title = saved ? 'Remove bookmark' : 'Bookmark';
}

document.getElementById('new-tab').addEventListener('click', newTab);
addressForm.addEventListener('submit', event => {
  event.preventDefault();
  navigate(addressEl.value);
});
addressEl.addEventListener('focus', () => addressEl.select());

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
document.getElementById('reload').addEventListener('click', () => renderPage());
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
});
document.getElementById('menu').addEventListener('click', event => {
  event.stopPropagation();
  menu.hidden = !menu.hidden;
});
document.addEventListener('click', () => { menu.hidden = true; });
document.getElementById('open-history').addEventListener('click', () => navigate('nova://history'));
document.getElementById('open-bookmarks').addEventListener('click', () => navigate('nova://bookmarks'));
document.getElementById('open-downloads').addEventListener('click', () => navigate('nova://downloads'));
document.getElementById('open-settings').addEventListener('click', () => navigate('nova://settings'));
document.getElementById('downloads').addEventListener('click', () => navigate('nova://downloads'));
document.getElementById('profile').addEventListener('click', () => navigate('nova://settings'));
document.getElementById('security').addEventListener('click', () => {
  const url = activeTab().url;
  showToast(url.startsWith('https://') ? 'Secure HTTPS address.' : url.startsWith('nova://') ? 'Nova internal page.' : 'This address is not using HTTPS.');
});

document.addEventListener('keydown', event => {
  const shortcutKey = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 'l') {
    event.preventDefault();
    addressEl.focus();
  }
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 't') {
    event.preventDefault();
    newTab();
  }
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 'w') {
    event.preventDefault();
    closeTab(activeTabId);
  }
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 'h') {
    event.preventDefault();
    navigate('nova://history');
  }
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 'j') {
    event.preventDefault();
    navigate('nova://downloads');
  }
  if ((event.ctrlKey || event.metaKey) && shortcutKey === ',') {
    event.preventDefault();
    navigate('nova://settings');
  }
});

applySettings();
render();
