(() => {
  if (
    typeof window.__BACKEND_URL__ === "string" &&
    window.__BACKEND_URL__.trim() !== ""
  ) {
    return;
  }

  const isLocalHost =
    ["localhost", "127.0.0.1"].includes(window.location.hostname) ||
    window.location.protocol === "file:";

  if (!isLocalHost) {
    window.__BACKEND_URL__ = "https://climatecraft.onrender.com";
  }
})();
