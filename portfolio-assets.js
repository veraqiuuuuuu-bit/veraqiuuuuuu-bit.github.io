(() => {
  const scripts = new Map();

  window.loadPortfolioScript = (source) => {
    if (!scripts.has(source)) {
      const script = document.createElement('script');
      script.src = source;
      const loading = new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => {
          scripts.delete(source);
          script.remove();
          reject(new Error(`Could not load ${source}`));
        };
      });
      scripts.set(source, loading);
      document.head.append(script);
    }
    return scripts.get(source);
  };
})();
