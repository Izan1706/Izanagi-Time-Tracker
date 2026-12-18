(function () {
  try {
    var saved = localStorage.getItem('izanagi-theme');
    if (saved !== 'light' && saved !== 'dark') {
      saved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', saved);
  } catch (error) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
