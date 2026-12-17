(function () {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./service-worker.js", {scope:"./"})
        .catch(function (error) { console.warn("GoVehicle offline shell registration failed:", error); });
    });
  }

  let installPrompt = null;
  let installButton = null;
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    installPrompt = event;
    if (installButton || document.querySelector('[data-gv-install]')) return;
    installButton = document.createElement("button");
    installButton.type = "button";
    installButton.className = "btn";
    installButton.dataset.gvInstall = "true";
    installButton.textContent = "📲 GoVehicle Install करा";
    installButton.style.position = "fixed";
    installButton.style.right = "16px";
    installButton.style.bottom = "18px";
    installButton.style.zIndex = "9999";
    installButton.style.boxShadow = "0 8px 24px rgba(16,28,58,.25)";
    installButton.addEventListener("click", async function () {
      if (!installPrompt) return;
      installButton.disabled = true;
      await installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      installButton.remove();
      installButton = null;
    });
    document.body.appendChild(installButton);
  });
  window.addEventListener("appinstalled", function () {
    installPrompt = null;
    if (installButton) installButton.remove();
    installButton = null;
  });
})();