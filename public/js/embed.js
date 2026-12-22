(() => {
  try {
    if (new URLSearchParams(location.search).get('embed') === '1') {
      document.body.classList.add('is-embed');
    }
  } catch (e) { /* keep the server-rendered embed class */ }
  function postHeight() {
    if (window.parent === window) return;
    const height = Math.max(
      document.body ? document.body.scrollHeight : 0,
      document.documentElement ? document.documentElement.scrollHeight : 0
    );
    window.parent.postMessage({ type: 'iceboard-resize', height }, '*');
  }
  window.addEventListener('load', postHeight);
  window.addEventListener('resize', postHeight);
  if (window.ResizeObserver && document.body) new ResizeObserver(postHeight).observe(document.body);
})();
