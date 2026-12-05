const $ = <T extends Element = Element>(selector: string, root: ParentNode = document) =>
  root.querySelector(selector) as T | null;
const $$ = <T extends Element = Element>(selector: string, root: ParentNode = document) =>
  [...root.querySelectorAll(selector)] as T[];

function track(event: string, data?: Record<string, unknown>) {
  (window as any).umami?.track?.(event, data);
}

function initExternalLinks() {
  $$('a[target="_blank"]').forEach((link) => {
    const label = link.textContent?.replace(/[\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!label) return;
    if (!link.hasAttribute('aria-label')) link.setAttribute('aria-label', `${label}（新窗口）`);
    if (!link.hasAttribute('title')) link.setAttribute('title', `在新窗口打开 · ${label}`);
  });
}

function currentTheme(): 'light' | 'dark' {
  const saved = document.documentElement.dataset.theme;
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function initTheme() {
  $$<HTMLButtonElement>('[data-theme-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch {}
      track('theme-toggle', { theme: next });
    });
  });
}

let closeDrawerWithoutFocus: (() => void) | null = null;

function initMobileDrawer() {
  const layer = $('[data-drawer-layer]');
  const toggle = $<HTMLButtonElement>('[data-drawer-toggle]');
  if (!layer || !toggle) return;

  const closeButton = $<HTMLButtonElement>('[data-drawer-close]', layer);
  let opener: HTMLElement | null = null;

  const setDrawer = (open: boolean, restoreFocus = true) => {
    layer.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) {
      opener = toggle;
      requestAnimationFrame(() => closeButton?.focus());
    } else if (restoreFocus) {
      opener?.focus();
      opener = null;
    }
  };

  closeDrawerWithoutFocus = () => setDrawer(false, false);

  toggle.addEventListener('click', () => {
    const next = layer.hidden;
    setDrawer(next);
    if (next) track('menu-open');
  });
  $$<HTMLElement>('[data-drawer-close]', layer).forEach((element) => {
    element.addEventListener('click', () => setDrawer(false));
  });
  $$('a[href]', layer).forEach((link) => {
    link.addEventListener('click', () => setDrawer(false));
  });
  document.addEventListener('keydown', (event) => {
    if (!layer.hidden && event.key === 'Escape') setDrawer(false);
  });
  window.matchMedia('(min-width: 860px)').addEventListener('change', (event) => {
    if (event.matches) setDrawer(false, false);
  });
}

function initHomeTabs() {
  const section = $('[data-home-tabs]');
  if (!section) return;

  const buttons = $$<HTMLButtonElement>('[data-home-tab]', section);
  const panels = $$<HTMLElement>('[data-home-panel]', section);
  if (!buttons.length || !panels.length) return;

  let active = buttons[0].dataset.homeTab ?? panels[0].dataset.homePanel ?? '';
  const desktop = window.matchMedia('(min-width: 860px)');

  const apply = () => {
    buttons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.homeTab === active));
    });
    panels.forEach((panel) => {
      panel.hidden = desktop.matches ? false : panel.dataset.homePanel !== active;
    });
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      active = button.dataset.homeTab ?? active;
      apply();
      track('home-tab-select', { tab: active });
    });
  });
  desktop.addEventListener('change', apply);
  apply();
}

function initSourceTabs() {
  const root = $('[data-source-tabs]');
  if (!root) return;

  const tabs = $$<HTMLButtonElement>('[data-source-tab]', root);
  const panels = $$<HTMLElement>('[data-source-panel]', root);
  if (!tabs.length || tabs.length !== panels.length) return;

  const select = (key: string, updateUrl = false) => {
    const tab = tabs.find((item) => item.dataset.sourceTab === key);
    const panel = panels.find((item) => item.dataset.sourcePanel === key);
    if (!tab || !panel) return;

    tabs.forEach((item) => {
      const active = item === tab;
      item.classList.toggle('active', active);
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
    });
    panels.forEach((item) => { item.hidden = item !== panel; });

    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.delete('c');
      url.hash = key;
      history.replaceState(null, '', url);
      track('source-tab-select', { source: key });
    }
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => select(tab.dataset.sourceTab ?? '', true));
  });

  $('[role="tablist"]', root)?.addEventListener('keydown', (event) => {
    const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;

    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;

    event.preventDefault();
    tabs[next].focus();
    select(tabs[next].dataset.sourceTab ?? '', true);
  });

  window.addEventListener('hashchange', () => select(window.location.hash.slice(1)));
  const requested = window.location.hash.slice(1) || new URL(window.location.href).searchParams.get('c') || '';
  select(tabs.some((tab) => tab.dataset.sourceTab === requested) ? requested : tabs[0].dataset.sourceTab ?? '');
}

function updateCurrentDates() {
  const timeZone = 'Asia/Shanghai';
  const now = new Date();
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const dateLabel = `${get('year')}年${get('month')}月${get('day')}日${get('weekday')}`;
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now).split('-').map(Number);
  const current = new Date(Date.UTC(year, month - 1, day));
  const weekday = current.getUTCDay() || 7;
  current.setUTCDate(current.getUTCDate() + 4 - weekday);
  const start = new Date(Date.UTC(current.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((current.getTime() - start.getTime()) / 86400000 + 1) / 7);

  $$('[data-current-date]').forEach((element) => { element.textContent = dateLabel; });
  $$('[data-current-week]').forEach((element) => { element.textContent = `Week ${week}`; });
}

type ModalKind = 'reward' | 'follow';

function modalContent(kind: ModalKind, qr: { follow: string; reward: string }, social: { github: string; x: string }) {
  if (kind === 'reward') {
    return `
      <div class="modal-content">
        <h2 id="modal-title">打赏支持</h2>
        <p>如果这里的内容对你有帮助，可以请 Chuan 喝杯咖啡。</p>
        <img class="qr-image" src="${qr.reward}" width="220" height="220" alt="打赏二维码" />
      </div>`;
  }
  return `
    <div class="modal-content">
      <h2 id="modal-title">欢迎关注</h2>
      <p>微信扫码关注公众号「Deep Into X」</p>
      <img class="qr-image" src="${qr.follow}" width="220" height="220" alt="公众号二维码" />
      <div class="modal-links">
        <a href="${social.github}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="${social.x}" target="_blank" rel="noopener noreferrer">X @gechuan</a>
      </div>
    </div>`;
}

function initModal(qr: { follow: string; reward: string }, social: { github: string; x: string }) {
  const layer = $('[data-modal-layer]');
  const card = $('.modal-card');
  const content = $('[data-modal-content]');
  if (!layer || !card || !content) return;
  let opener: HTMLElement | null = null;

  const open = (kind: ModalKind, from: HTMLElement) => {
    const fromDrawer = Boolean(from.closest('[data-drawer-layer]'));
    if (fromDrawer) {
      closeDrawerWithoutFocus?.();
      const toggle = $<HTMLButtonElement>('[data-drawer-toggle]');
      if (toggle) from = toggle;
    }
    opener = from;
    content.innerHTML = modalContent(kind, qr, social);
    layer.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => card.focus());
  };
  const close = () => {
    layer.hidden = true;
    content.innerHTML = '';
    document.body.style.overflow = '';
    opener?.focus();
  };

  $$<HTMLButtonElement>('[data-modal-open]').forEach((button) => {
    button.addEventListener('click', () => open(button.dataset.modalOpen as ModalKind, button));
  });
  $$<HTMLButtonElement>('[data-modal-close]', layer).forEach((button) => button.addEventListener('click', close));
  document.addEventListener('keydown', (event) => {
    if (layer.hidden) return;
    if (event.key === 'Escape') close();
    if (event.key !== 'Tab') return;
    const focusables = $$<HTMLElement>('button, a[href]', layer);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

function initFilters() {
  const root = $('[data-project-filters]');
  const container = $('[data-filter-items]');
  if (!root || !container) return;

  const template = $('[data-filter-template]', root.parentElement ?? document);
  const buttons = $$<HTMLButtonElement>('[data-filter]', root);
  const searchInput = $<HTMLInputElement>('[data-filter-search]', root);
  const countElement = $('[data-filter-count]', root.parentElement ?? document) ?? $('[data-project-count]');
  const visibleCountElement = $('[data-filter-visible]', root.parentElement ?? document);
  const emptyElement = $('[data-filter-empty]', root.parentElement ?? document);
  const clearButton = $<HTMLButtonElement>('[data-filter-clear]', root.parentElement ?? document);
  const loadMoreButton = $<HTMLButtonElement>('[data-load-more]', root.parentElement ?? document);
  const entries = [...container.children].filter((element) => element.hasAttribute('data-category'));
  const templateEntries = template ? [...template.content.children].filter((element) => element.hasAttribute('data-category')) : [];
  const allEntries = [...entries, ...templateEntries] as HTMLElement[];
  const pageSize = 30;
  let visibleCount = entries.length || pageSize;
  let activeFilter = 'all';
  let query = '';

  const matches = (element: HTMLElement) => {
    const category = element.dataset.category ?? '';
    const text = (element.dataset.search ?? element.textContent ?? '').toLowerCase();
    const categoryMatches = activeFilter === 'all' || category === activeFilter;
    const queryMatches = !query || text.includes(query);
    return categoryMatches && queryMatches;
  };

  const render = (resetCount = false) => {
    if (resetCount) visibleCount = pageSize;
    const results = allEntries.filter(matches);
    const visible = results.slice(0, visibleCount);
    container.replaceChildren(...visible.map((element) => {
      const clone = element.cloneNode(true) as HTMLElement;
      clone.hidden = false;
      return clone;
    }));
    if (countElement) countElement.textContent = String(results.length);
    if (visibleCountElement) visibleCountElement.textContent = String(visible.length);
    if (emptyElement) emptyElement.hidden = results.length > 0;
    if (loadMoreButton) loadMoreButton.hidden = visible.length >= results.length;
    buttons.forEach((button) => {
      const isActive = button.dataset.filter === activeFilter;
      button.setAttribute('aria-pressed', String(isActive));
      button.classList.toggle('active', isActive);
    });
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filter ?? 'all';
      render(true);
      track('filter-select', { filter: activeFilter, query });
    });
  });

  searchInput?.addEventListener('input', () => {
    query = searchInput.value.trim().toLowerCase();
    render(true);
  });

  clearButton?.addEventListener('click', () => {
    activeFilter = 'all';
    query = '';
    if (searchInput) searchInput.value = '';
    render(true);
  });

  loadMoreButton?.addEventListener('click', () => {
    visibleCount += pageSize;
    render();
    track('filter-load-more', { filter: activeFilter, query, visibleCount });
  });

  render();
}

export function initSite() {
  const body = document.body;
  initTheme();
  initExternalLinks();
  initMobileDrawer();
  initHomeTabs();
  initSourceTabs();
  updateCurrentDates();
  initModal(
    { follow: body.dataset.qrFollow || '', reward: body.dataset.qrReward || '' },
    { github: body.dataset.github || '', x: body.dataset.x || '' },
  );
  initFilters();
}
