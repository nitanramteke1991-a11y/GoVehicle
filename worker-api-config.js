// Worker API stays disabled until a Cloudflare Worker and D1 database are provisioned and verified.
(function (root) {
  "use strict";
  root.GV_WORKER_API_CONFIG = Object.freeze({
    baseUrl: "",
    enabled: false
  });
})(typeof window !== "undefined" ? window : globalThis);
