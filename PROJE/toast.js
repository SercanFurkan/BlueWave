// toast.js
// Lightweight toast notifications (replaces alert()).
// Usage: Toast.show('Message', 'success'|'error'|'info'|'warn')
//        Toast.success('...'), Toast.error('...') ...

(function () {
  const TYPES = new Set(["success", "error", "info", "warn"]);

  function ensureContainer() {
    let c = document.querySelector(".toast-container");
    if (c) return c;
    c = document.createElement("div");
    c.className = "toast-container";
    document.body.appendChild(c);
    return c;
  }

  function show(message, type = "info", opts = {}) {
    const t = TYPES.has(type) ? type : "info";
    const duration = Math.max(1200, Math.min(8000, Number(opts.duration || 3200)));

    const container = ensureContainer();
    const toast = document.createElement("div");
    toast.className = `toast toast-${t}`;

    const msg = document.createElement("div");
    msg.className = "toast-msg";
    msg.textContent = String(message ?? "");

    const close = document.createElement("button");
    close.className = "toast-close";
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.innerHTML = "&times;";

    close.addEventListener("click", () => {
      toast.classList.add("toast-hide");
      setTimeout(() => toast.remove(), 180);
    });

    toast.appendChild(msg);
    toast.appendChild(close);

    container.appendChild(toast);

    // trigger entrance
    requestAnimationFrame(() => toast.classList.add("toast-show"));

    setTimeout(() => {
      if (!toast.isConnected) return;
      toast.classList.add("toast-hide");
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  window.Toast = {
    show,
    success: (m, o) => show(m, "success", o),
    error: (m, o) => show(m, "error", o),
    info: (m, o) => show(m, "info", o),
    warn: (m, o) => show(m, "warn", o),
  };
})();
