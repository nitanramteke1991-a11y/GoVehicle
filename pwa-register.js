(function () {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("./service-worker.js", {scope:"./"})
      .catch(function (error) { console.warn("GoVehicle offline shell registration failed:", error); });
  });
})();