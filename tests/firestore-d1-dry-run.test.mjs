import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDryRunReport } from '../scripts/import-d1-dry-run.mjs';

const fixture = {
  format: 'govehicle-firestore-export-v1',
  projectId: 'demo-govehicle',
  exportedAt: '2026-12-18T00:00:00.000Z',
  collections: {
    users: [{ id: 'u1', data: { email: 'u1@example.test', name: 'Test User', role: 'customer' } }],
    bookings: [{ id: 'b1', data: { customerUid: 'u1', status: 'pending', pickup: 'A', drop: 'B' } }],
    fareSettings: [{ id: 'default', data: { baseFare: 50 } }],
    driverApplications: [{ id: 'a1', data: { ownerUid: 'u2', status: 'pending' } }]
  }
};

test('dry-run maps supported Firestore collections without writing to D1', () => {
  const report = buildDryRunReport(fixture);
  assert.equal(report.mode, 'DRY_RUN_NO_DATABASE_WRITES');
  assert.equal(report.collections.users.ready, 1);
  assert.equal(report.collections.bookings.ready, 1);
  assert.equal(report.collections.fareSettings.ready, 1);
  assert.equal(report.collections.driverApplications.ready, 1);
  assert.equal(report.totalReady, 4);
  assert.equal(report.totalBlocked, 0);
});

test('dry-run blocks records missing required ownership or identity fields', () => {
  const broken = structuredClone(fixture);
  broken.collections.bookings[0].data.customerUid = '';
  broken.collections.users[0].data.email = '';
  const report = buildDryRunReport(broken);
  assert.equal(report.collections.bookings.blocked, 1);
  assert.equal(report.collections.users.blocked, 1);
  assert.equal(report.totalBlocked, 2);
});

test('dry-run reports duplicate document IDs in the same target collection', () => {
  const duplicate = structuredClone(fixture);
  duplicate.collections.users.push({ id: 'u1', data: { email: 'other@example.test' } });
  const report = buildDryRunReport(duplicate);
  assert.equal(report.collections.users.blocked, 2);
  assert.ok(report.issues.some(issue => issue.code === 'DUPLICATE_DOCUMENT_ID'));
});

test('dry-run refuses unknown collection names and malformed export envelopes', () => {
  const unknown = structuredClone(fixture);
  unknown.collections.unreviewedCollection = [{ id: 'x1', data: {} }];
  assert.throws(() => buildDryRunReport(unknown), /Unsupported collection/);
  assert.throws(() => buildDryRunReport({ collections: {} }), /export format/);
});
