(function (root) {
  "use strict";

  function getPortalProfileDecision(profile, portalRole) {
    if (!profile) return { allowed: true, createRole: "customer" };
    const role = profile.role;
    if (role === "customer") return { allowed: true, createRole: null };
    if (role === "driver") {
      return profile.driverApproved === true
        ? { allowed: true, createRole: null }
        : { allowed: true, createRole: null, legacyUnapproved: true };
    }
    return { allowed: false, createRole: null, reason: "unsupported-role" };
  }

  function getDriverAccessState(profile, application) {
    const approved = !!profile && profile.role === "driver" && profile.driverApproved === true;
    return {
      approved,
      status: approved ? "approved" : (application && application.status) || "not_applied",
    };
  }

  const api = { getPortalProfileDecision, getDriverAccessState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.GoVehicleDriverApplication = api;
})(typeof window !== "undefined" ? window : globalThis);
