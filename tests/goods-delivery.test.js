'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const delivery = require('../goods-delivery.js');
test('only the assigned driver can mark an in-progress goods booking delivered', () => {
  const b = { serviceType: 'goods', status: 'started', assignedDriverId: 'driver-1' };
  assert.deepEqual(delivery.buildDriverDeliveryUpdate(b, 'driver-1'), { deliveryStatus: 'awaiting_customer_confirmation', deliveryMarkedBy: 'driver-1' });
  assert.throws(() => delivery.buildDriverDeliveryUpdate(b, 'driver-2'), /चालक/);
});
test('delivery cannot be marked before trip start or on passenger bookings', () => {
  assert.throws(() => delivery.buildDriverDeliveryUpdate({ serviceType: 'goods', status: 'accepted', assignedDriverId: 'd1' }, 'd1'), /सुरू/);
  assert.throws(() => delivery.buildDriverDeliveryUpdate({ serviceType: 'ride', status: 'started', assignedDriverId: 'd1' }, 'd1'), /मालवाहतूक/);
});
test('only the booking customer can confirm a delivery awaiting confirmation', () => {
  const b = { serviceType: 'goods', status: 'started', customerId: 'customer-1', deliveryStatus: 'awaiting_customer_confirmation' };
  assert.deepEqual(delivery.buildCustomerDeliveryConfirmation(b, 'customer-1'), { deliveryStatus: 'confirmed', deliveryConfirmedBy: 'customer-1', status: 'completed' });
  assert.throws(() => delivery.buildCustomerDeliveryConfirmation(b, 'customer-2'), /ग्राहक/);
});
test('customer cannot confirm an unmarked, already completed, or non-goods booking', () => {
  assert.throws(() => delivery.buildCustomerDeliveryConfirmation({ serviceType: 'goods', status: 'started', customerId: 'c1' }, 'c1'), /प्रलंबित/);
  assert.throws(() => delivery.buildCustomerDeliveryConfirmation({ serviceType: 'goods', status: 'completed', customerId: 'c1', deliveryStatus: 'awaiting_customer_confirmation' }, 'c1'), /सुरू/);
  assert.throws(() => delivery.buildCustomerDeliveryConfirmation({ serviceType: 'ride', status: 'started', customerId: 'c1', deliveryStatus: 'awaiting_customer_confirmation' }, 'c1'), /मालवाहतूक/);
});
test('Admin goods report totals bookings, confirmed deliveries, pending deliveries, cargo weight and estimated fare', () => {
  const r = delivery.buildGoodsReport([{ serviceType: 'goods', status: 'completed', deliveryStatus: 'confirmed', goodsDetails: { weightKg: 1500 }, estimatedFare: 2400 }, { serviceType: 'goods', status: 'started', deliveryStatus: 'awaiting_customer_confirmation', goodsDetails: { weightKg: 500 }, estimatedFare: 900 }, { serviceType: 'ride', status: 'completed', estimatedFare: 5000 }]);
  assert.deepEqual(r, { total: 2, confirmed: 1, awaitingConfirmation: 1, totalWeightKg: 2000, estimatedBookingValue: 3300 });
});
test('Admin report safely renders goods booking details without injecting untrusted markup', () => {
  const html = delivery.renderGoodsReportMarkup([{ serviceType: 'goods', pickup: '<img src=x>', drop: 'Chandrapur', status: 'started', deliveryStatus: 'awaiting_customer_confirmation', goodsDetails: { category: '<script>', weightKg: 750 }, estimatedFare: 800 }]);
  assert.match(html, /&lt;img src=x&gt;/); assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<img src=x>|<script>/);
});
