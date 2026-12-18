(function (root) {
  "use strict";
  function validDate(value) {
    if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  function getReportRange(period, selectedDate, customFrom, customTo) {
    if (period === "all_time") return null;
    if (period === "custom") {
      if (!validDate(customFrom) || !validDate(customTo) || customFrom > customTo) {
        throw new Error("रिपोर्टसाठी तारीख योग्य निवडा.");
      }
      return { from: customFrom, to: customTo };
    }
    if (!validDate(selectedDate)) throw new Error("रिपोर्टची तारीख योग्य निवडा.");
    if (period === "day") return { from: selectedDate, to: selectedDate };
    if (period === "month") {
      const [year, month] = selectedDate.split("-").map(Number);
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return { from: year + "-" + String(month).padStart(2, "0") + "-01",
        to: year + "-" + String(month).padStart(2, "0") + "-" + String(last).padStart(2, "0") };
    }
    if (period === "year") return { from: selectedDate.slice(0, 4) + "-01-01", to: selectedDate.slice(0, 4) + "-12-31" };
    throw new Error("रिपोर्टचा कालावधी योग्य निवडा.");
  }
  function csvCell(value) {
    const text = String(value == null ? "" : value);
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function buildReportCsv(summary, range) {
    const s = summary || {};
    const n = key => Number.isFinite(Number(s[key])) ? Number(s[key]) : 0;
    const money = key => (n(key) / 100).toFixed(2);
    const rows = [
      ["कालावधी", range ? range.from + " ते " + range.to : "सर्वकालीन"],
      ["एकूण बुकिंग", n("totalBookings")],
      ["प्रलंबित बुकिंग", n("pendingBookings")],
      ["स्वीकारलेल्या बुकिंग", n("acceptedBookings")],
      ["सुरू ट्रिप्स", n("startedBookings")],
      ["पूर्ण ट्रिप्स", n("completedBookings")],
      ["रद्द बुकिंग", n("cancelledBookings")],
      ["प्रत्यक्ष जमा पेमेंट (₹)", money("paidAmountPaise")],
      ["प्लॅटफॉर्म कमिशन (₹)", money("commissionPaise")],
      ["वाहनमालक देय अंदाज (₹)", money("ownerPayablePaise")],
      ["मालवाहतूक बुकिंग", n("goodsBookings")],
      ["पूर्ण मालवाहतूक", n("goodsCompleted")],
      ["मालाचे वजन (kg)", n("goodsWeightKg")],
      ["मंजूर वाहनमालक", n("approvedDrivers")],
      ["सध्या Online वाहनमालक", n("onlineDrivers")]
    ];
    return "\\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  }
  const api = Object.freeze({ getReportRange, buildReportCsv });
  root.GoVehicleAdminReporting = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
