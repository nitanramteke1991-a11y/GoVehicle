const test = require('node:test');
const assert = require('node:assert/strict');
const { getReportRange, buildReportCsv } = require('../admin-reporting.js');

test('daily report range uses the selected local calendar date', () => {
  assert.deepEqual(getReportRange('day', '2026-12-18'), { from: '2026-12-18', to: '2026-12-18' });
});

test('monthly and yearly ranges include complete calendar periods', () => {
  assert.deepEqual(getReportRange('month', '2024-02-12'), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual(getReportRange('year', '2026-07-04'), { from: '2026-01-01', to: '2026-12-31' });
});

test('custom report range validates dates and ordering', () => {
  assert.deepEqual(getReportRange('custom', '', '2026-12-01', '2026-12-18'), { from: '2026-12-01', to: '2026-12-18' });
  assert.throws(() => getReportRange('custom', '', '2026-12-19', '2026-12-18'), /तारीख/);
  assert.throws(() => getReportRange('day', '2026-02-30'), /तारीख/);
});

test('all-time report has no date restriction', () => {
  assert.equal(getReportRange('all_time'), null);
});

test('CSV export includes UTF-8 BOM, paid totals and safely escaped cells', () => {
  const csv = buildReportCsv({
    totalBookings: 12, pendingBookings: 2, acceptedBookings: 1, startedBookings: 1,
    completedBookings: 6, cancelledBookings: 2, paidAmountPaise: 125000,
    commissionPaise: 12500, ownerPayablePaise: 112500, goodsBookings: 3,
    goodsCompleted: 2, goodsWeightKg: 750, approvedDrivers: 4, onlineDrivers: 2
  }, { from: '2026-12-01', to: '2026-12-18' });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /2026-12-01/);
  assert.match(csv, /1250\.00/);
  assert.match(csv, /125\.00/);
  assert.match(csv, /1125\.00/);
  assert.match(csv, /एकूण बुकिंग/);
});
