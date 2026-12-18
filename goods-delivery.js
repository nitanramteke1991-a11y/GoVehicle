(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GoVehicleGoodsDelivery = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function buildDriverDeliveryUpdate(booking, driverUid) {
    if (!booking || booking.serviceType !== 'goods') throw new Error('ही मालवाहतूक बुकिंग नाही.');
    if (booking.status !== 'started') throw new Error('माल पोहोचल्याची नोंद फक्त प्रवास सुरू झाल्यावर करता येते.');
    if (!driverUid || booking.assignedDriverId !== driverUid) throw new Error('फक्त नेमलेला चालकच डिलिव्हरी नोंदवू शकतो.');
    if (booking.deliveryStatus === 'awaiting_customer_confirmation' || booking.deliveryStatus === 'confirmed') throw new Error('डिलिव्हरीची नोंद आधीच झाली आहे.');
    return { deliveryStatus: 'awaiting_customer_confirmation', deliveryMarkedBy: driverUid };
  }
  function buildCustomerDeliveryConfirmation(booking, customerUid) {
    if (!booking || booking.serviceType !== 'goods') throw new Error('ही मालवाहतूक बुकिंग नाही.');
    if (booking.status !== 'started') throw new Error('ही बुकिंग सध्या सुरू स्थितीत नाही.');
    if (!customerUid || booking.customerId !== customerUid) throw new Error('फक्त बुकिंग करणारा ग्राहकच पुष्टी करू शकतो.');
    if (booking.deliveryStatus !== 'awaiting_customer_confirmation') throw new Error('ग्राहक पुष्टीसाठी डिलिव्हरी प्रलंबित नाही.');
    return { deliveryStatus: 'confirmed', deliveryConfirmedBy: customerUid, status: 'completed' };
  }
  function getGoodsBookings(bookings) {
    return (Array.isArray(bookings) ? bookings : []).filter(b => b && (b.serviceType === 'goods' || b.service === 'goods'));
  }
  function buildGoodsReport(bookings) {
    return getGoodsBookings(bookings).reduce((r, b) => {
      r.total += 1;
      if (b.deliveryStatus === 'confirmed' || b.status === 'completed') r.confirmed += 1;
      if (b.deliveryStatus === 'awaiting_customer_confirmation') r.awaitingConfirmation += 1;
      const weight = Number(b.goodsDetails && (b.goodsDetails.weightKg ?? b.goodsDetails.weight));
      if (Number.isFinite(weight) && weight > 0) r.totalWeightKg += weight;
      const fare = Number(b.estimatedFare);
      if (Number.isFinite(fare) && fare > 0) r.estimatedBookingValue += fare;
      return r;
    }, { total: 0, confirmed: 0, awaitingConfirmation: 0, totalWeightKg: 0, estimatedBookingValue: 0 });
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function renderGoodsReportMarkup(bookings) {
    const goods = getGoodsBookings(bookings);
    if (!goods.length) return '<p class="muted">अद्याप मालवाहतूक बुकिंग उपलब्ध नाही.</p>';
    return goods.slice().sort((a,b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0)).map(b => {
      const state = b.deliveryStatus === 'confirmed' || b.status === 'completed' ? 'ग्राहकाने माल मिळाल्याची पुष्टी केली' : b.deliveryStatus === 'awaiting_customer_confirmation' ? 'ग्राहक पुष्टी प्रलंबित' : b.status === 'started' ? 'मालवाहतूक सुरू' : b.status;
      const kg = Number(b.goodsDetails && (b.goodsDetails.weightKg ?? b.goodsDetails.weight));
      const weight = Number.isFinite(kg) && kg > 0 ? kg.toLocaleString('en-IN') + ' kg' : escapeHtml(b.goodsDetails && b.goodsDetails.weight || '—');
      const fare = Number(b.estimatedFare);
      return '<article class="item"><h3>' + escapeHtml(b.pickup || '—') + ' → ' + escapeHtml(b.drop || '—') + '</h3><p>' + escapeHtml(b.customerEmail || 'ग्राहक') + ' · ' + escapeHtml(b.goodsDetails && b.goodsDetails.category || 'माल') + ' · ' + weight + '</p><p>वाहन: ' + escapeHtml(b.vehicle || 'मालवाहू वाहन') + ' · स्थिती: ' + escapeHtml(state) + '</p><p>अंदाजित भाडे: ₹' + (Number.isFinite(fare) && fare > 0 ? escapeHtml(fare.toLocaleString('en-IN')) : '—') + '</p></article>';
    }).join('');
  }
  return { buildDriverDeliveryUpdate, buildCustomerDeliveryConfirmation, getGoodsBookings, buildGoodsReport, renderGoodsReportMarkup };
});
