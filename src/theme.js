(() => {
  const STORAGE_KEY = 'xiaoxi-blog-theme';
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

  function readSavedTheme() {
    try {
      const value = window.localStorage.getItem(STORAGE_KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch {
      return null;
    }
  }

  function saveTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      return;
    }
  }

  function getSystemTheme() {
    return mediaQuery.matches ? 'dark' : 'light';
  }

  function getCurrentTheme() {
    const current = document.documentElement.dataset.theme;
    if (current === 'dark' || current === 'light') {
      return current;
    }
    return readSavedTheme() || getSystemTheme();
  }

  function syncButtons(theme) {
    const isDark = theme === 'dark';
    const label = isDark ? '开灯' : '关灯';
    const ariaLabel = isDark ? '切换为浅色模式（开灯）' : '切换为深色模式（关灯）';
    const buttons = document.querySelectorAll('[data-theme-toggle]');
    for (const button of buttons) {
      button.textContent = label;
      button.setAttribute('aria-pressed', String(isDark));
      button.setAttribute('aria-label', ariaLabel);
    }
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    syncButtons(theme);
  }

  function toggleTheme() {
    const nextTheme = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    saveTheme(nextTheme);
    applyTheme(nextTheme);
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-theme-toggle]') : null;
    if (!target) {
      return;
    }
    toggleTheme();
  });

  mediaQuery.addEventListener('change', (event) => {
    if (readSavedTheme() !== null) {
      return;
    }
    applyTheme(event.matches ? 'dark' : 'light');
  });

  applyTheme(getCurrentTheme());
})();
