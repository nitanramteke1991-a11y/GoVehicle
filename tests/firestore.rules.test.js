'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');
const {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
  runTransaction,
} = require('firebase/firestore');

const projectId = 'demo-govehicle';
let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'),
    },
  });
});

test.beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'driver-online'), {
      uid: 'driver-online', email: 'online@example.com', role: 'driver', driverApproved: true, isOnline: true,
    });
    await setDoc(doc(db, 'driverKyc', 'driver-online'), {
      ownerUid: 'driver-online', status: 'approved',
      documents: {
        licenseFront: 'driver-kyc/driver-online/license-front/front.jpg',
        licenseBack: 'driver-kyc/driver-online/license-back/back.jpg',
        vehicleRc: 'driver-kyc/driver-online/vehicle-rc/rc.pdf',
      },
      submittedAt: Timestamp.now(), reviewedBy: 'admin-1', reviewedAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'users', 'driver-offline'), {
      uid: 'driver-offline', email: 'offline@example.com', role: 'driver', driverApproved: true, isOnline: false,
    });
    for (const id of ['pending-1', 'pending-2']) {
      await setDoc(doc(db, 'bookings', id), {
        customerId: 'customer-1',
        customerEmail: 'customer@example.com',
        status: 'pending',
        assignedDriverId: null,
        pickup: 'Gondpipari',
        drop: 'Chandrapur',
      });
    }
    await setDoc(doc(db, 'bookings', 'active-unapproved'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'unapproved-driver',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
    await setDoc(doc(db, 'goodsVehicles', 'approved-online'), goodsVehicleRecord());
    await setDoc(doc(db, 'goodsVehicles', 'pending-vehicle'), goodsVehicleRecord({
      approvalStatus: 'pending',
    }));
    await setDoc(doc(db, 'goodsVehicles', 'review-vehicle'), goodsVehicleRecord({
      approvalStatus: 'pending',
    }));
    await setDoc(doc(db, 'goodsVehicles', 'goods-vehicle-1'), goodsVehicleRecord());
    await setDoc(doc(db, 'goodsVehicles', 'small-vehicle'), goodsVehicleRecord({ capacityKg: 999 }));
    await setDoc(doc(db, 'goodsVehicles', 'offline-vehicle'), goodsVehicleRecord({ availability: 'offline' }));
    await setDoc(doc(db, 'bookings', 'goods-owner-booking'), goodsBookingRecord());
  });
});

test.after(async () => {
  if (env) await env.cleanup();
});

test('Admin device tokens are server-write-only and cannot be accessed directly', async () => {
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  const tokenRef = doc(admin, 'adminDeviceTokens', 'admin-1-device');
  const token = {
    ownerUid: 'admin-1',
    token: 'fcm-token-example',
    active: true,
    platform: 'android',
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(tokenRef, token));
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'adminDeviceTokens', 'admin-1-device'), {
      ...token, updatedAt: Timestamp.now(),
    });
  });
  await assertFails(getDoc(tokenRef));
  await assertFails(updateDoc(tokenRef, { active: false, updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(tokenRef));
});

test('push device tokens are server-write-only and private to their owner', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'userDeviceTokens', 'customer-push-1-device'), {
      ownerUid: 'customer-push-1',
      role: 'customer',
      token: 'customer-fcm-token',
      active: true,
      platform: 'android',
      updatedAt: Timestamp.now(),
    });
  });
  const customer = env.authenticatedContext('customer-push-1', { email: 'customer@example.com' }).firestore();
  const other = env.authenticatedContext('customer-push-2', { email: 'other@example.com' }).firestore();
  const ref = doc(customer, 'userDeviceTokens', 'customer-push-1-device');
  await assertSucceeds(getDoc(ref));
  await assertFails(getDoc(doc(other, 'userDeviceTokens', 'customer-push-1-device')));
  await assertFails(setDoc(doc(customer, 'userDeviceTokens', 'forged-device'), {
    ownerUid: 'customer-push-1',
    role: 'customer',
    token: 'forged-token',
    active: true,
    platform: 'android',
    updatedAt: Timestamp.now(),
  }));
  await assertFails(updateDoc(ref, { active: false }));
  await assertFails(deleteDoc(ref));
});


test('refund records are visible only to Admin and remain server-write-only', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookingRefunds', 'booking-refund-1'), {
      bookingId: 'booking-refund-1',
      paymentId: 'pay_123',
      requestedBy: 'admin-1',
      status: 'refunded',
      razorpayRefundId: 'rfnd_123',
      createdAt: Timestamp.now(),
    });
  });
  const admin = env.authenticatedContext('admin-1', { admin: true }).firestore();
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const refundRef = doc(admin, 'bookingRefunds', 'booking-refund-1');
  await assertSucceeds(getDoc(refundRef));
  await assertFails(getDoc(doc(customer, 'bookingRefunds', 'booking-refund-1')));
  await assertFails(setDoc(doc(admin, 'bookingRefunds', 'forged-refund'), { status: 'refunded' }));
  await assertFails(updateDoc(refundRef, { status: 'refunded' }));
  await assertFails(deleteDoc(refundRef));
});

test('customer may cancel only their own pending unpaid unassigned booking', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'bookings', 'cancel-pending'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'pending', assignedDriverId: null,
      paymentRequired: true, paymentStatus: 'unpaid',
    });
    await setDoc(doc(db, 'bookings', 'cancel-paid'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'pending', assignedDriverId: null,
      paymentRequired: true, paymentStatus: 'paid',
    });
    await setDoc(doc(db, 'bookings', 'cancel-accepted'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      paymentRequired: true, paymentStatus: 'paid',
    });
    await setDoc(doc(db, 'bookings', 'cancel-started'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'started', assignedDriverId: 'driver-online',
      paymentRequired: true, paymentStatus: 'paid',
    });
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const other = env.authenticatedContext('other-customer', { email: 'other@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(customer, 'bookings', 'cancel-pending'), {
    status: 'cancelled', cancelledBy: 'customer-1', cancelledAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(customer, 'bookings', 'cancel-paid'), {
    status: 'cancelled', cancelledBy: 'customer-1', cancelledAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(customer, 'bookings', 'cancel-accepted'), {
    status: 'cancelled', cancelledBy: 'customer-1', cancelledAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(customer, 'bookings', 'cancel-started'), {
    status: 'cancelled', cancelledBy: 'customer-1', cancelledAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(other, 'bookings', 'cancel-pending'), {
    status: 'cancelled', cancelledBy: 'other-customer', cancelledAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(customer, 'bookings', 'cancel-pending'), {
    status: 'cancelled', cancelledBy: 'customer-1', cancelledAt: serverTimestamp(),
    paymentStatus: 'paid',
  }));
});

test('customer can create a booking only for their own account', async () => {
  const db = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(db, 'bookings', 'customer-booking'), {
    customerId: 'customer-1',
    customerEmail: 'customer@example.com',
    status: 'pending',
    assignedDriverId: null,
    pickup: 'Gondpipari',
    drop: 'Chandrapur',
  }));
});

test('customer can create a complete unpaid passenger booking using the mobile app schema', async () => {
  const db = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(db, 'bookings', 'mobile-passenger-booking'), {
    customerId: 'customer-1',
    customerEmail: 'customer@example.com',
    status: 'pending',
    assignedDriverId: null,
    service: 'ride',
    serviceType: 'ride',
    tripType: 'local',
    bookingMode: 'now',
    scheduleAt: null,
    tripPlan: 'one_way',
    returnAt: null,
    stops: [],
    goodsDetails: null,
    paymentRequired: true,
    paymentStatus: 'unpaid',
    distanceKm: 100,
    pickup: 'Gondpipari',
    drop: 'Chandrapur',
    vehicle: 'Sedan',
    date: '2026-12-19',
    time: '14:05',
    createdAt: serverTimestamp(),
  }));
});

test('customer cannot bypass payment on new service bookings or forge payment records', async () => {
  const db = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(db, 'bookings', 'goods-unpaid'), goodsBookingRecord({
    paymentRequired: true,
    paymentStatus: 'unpaid',
  })));
  await assertFails(setDoc(doc(db, 'bookings', 'goods-forged-paid'), goodsBookingRecord({
    paymentRequired: true,
    paymentStatus: 'paid',
  })));
  await assertFails(setDoc(doc(db, 'bookings', 'goods-payment-disabled'), goodsBookingRecord({
    paymentRequired: false,
    paymentStatus: 'unpaid',
  })));
  await assertFails(setDoc(doc(db, 'bookings', 'goods-forged-order'), goodsBookingRecord({
    paymentRequired: true,
    paymentStatus: 'unpaid',
    razorpayOrderId: 'order_forged',
  })));
});

test('customer cannot forge driver-owned fields in a new booking', async () => {
  const db = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertFails(setDoc(doc(db, 'bookings', 'forged-booking'), {
    customerId: 'customer-1',
    customerEmail: 'customer@example.com',
    status: 'pending',
    assignedDriverId: null,
    driverEmail: 'attacker@example.com',
    pickup: 'Gondpipari',
    drop: 'Chandrapur',
  }));
});

test('only online drivers can read unassigned pending bookings', async () => {
  const onlineDb = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const offlineDb = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  await assertSucceeds(getDoc(doc(onlineDb, 'bookings', 'pending-1')));
  await assertFails(getDoc(doc(offlineDb, 'bookings', 'pending-1')));
});

test('only an online driver can accept an unassigned pending booking', async () => {
  const onlineDb = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const offlineDb = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(onlineDb, 'bookings', 'pending-1'), {
    status: 'accepted',
    assignedDriverId: 'driver-online',
    driverEmail: 'online@example.com',
    acceptedAt: Timestamp.now(),
  }));
  await assertFails(updateDoc(doc(offlineDb, 'bookings', 'pending-2'), {
    status: 'accepted',
    assignedDriverId: 'driver-offline',
    driverEmail: 'offline@example.com',
    acceptedAt: serverTimestamp(),
  }));
});


test('new user profiles can only be created as customers', async () => {
  const db = env.authenticatedContext('new-customer', { email: 'new@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(db, 'users', 'new-customer'), {
    uid: 'new-customer', email: 'new@example.com', role: 'customer',
  }));
  const driverDb = env.authenticatedContext('self-driver', { email: 'new@example.com' }).firestore();
  await assertFails(setDoc(doc(driverDb, 'users', 'self-driver'), {
    uid: 'self-driver', email: 'new@example.com', role: 'driver', driverApproved: true,
  }));
});

test('approved driver can switch online and offline, but only with approved KYC', async () => {
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(driver, 'users', 'driver-online'), {
    isOnline: false, updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(driver, 'users', 'driver-online'), {
    isOnline: true, updatedAt: serverTimestamp(),
  }));
});

test('driver cannot switch online before Admin approval or KYC approval', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'pending-kyc-driver'), {
      uid: 'pending-kyc-driver', email: 'pending@example.com',
      role: 'driver', driverApproved: true, isOnline: false,
    });
    await setDoc(doc(db, 'driverKyc', 'pending-kyc-driver'), {
      ownerUid: 'pending-kyc-driver', status: 'pending',
    });
    await setDoc(doc(db, 'users', 'not-approved-driver'), {
      uid: 'not-approved-driver', email: 'not-approved@example.com',
      role: 'driver', driverApproved: false, isOnline: false,
    });
    await setDoc(doc(db, 'users', 'not-approved-online-driver'), {
      uid: 'not-approved-online-driver', email: 'not-approved-online@example.com',
      role: 'driver', driverApproved: false, isOnline: true,
    });
  });
  const pendingKyc = env.authenticatedContext('pending-kyc-driver', { email: 'pending@example.com' }).firestore();
  const notApproved = env.authenticatedContext('not-approved-driver', { email: 'not-approved@example.com' }).firestore();
  const notApprovedOnline = env.authenticatedContext('not-approved-online-driver', { email: 'not-approved-online@example.com' }).firestore();
  await assertFails(updateDoc(doc(pendingKyc, 'users', 'pending-kyc-driver'), {
    isOnline: true, updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(notApproved, 'users', 'not-approved-driver'), {
    isOnline: true, updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(notApprovedOnline, 'users', 'not-approved-online-driver'), {
    isOnline: false, updatedAt: serverTimestamp(),
  }));
});

test('customer cannot promote their own profile to approved driver', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'customer-1'), {
      uid: 'customer-1', email: 'customer@example.com', role: 'customer',
    });
  });
  const db = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertFails(updateDoc(doc(db, 'users', 'customer-1'), {
    role: 'driver', driverApproved: true,
  }));
});

test('applicant may submit and read only their own pending driver application', async () => {
  const db = env.authenticatedContext('applicant-1', { email: 'applicant@example.com' }).firestore();
  const application = doc(db, 'driverApplications', 'applicant-1');
  await assertSucceeds(setDoc(application, {
    ownerUid: 'applicant-1', applicantEmail: 'applicant@example.com',
    name: 'Applicant', phone: '9876543210', registration: 'MH34AB1234',
    vehicleType: 'Sedan', capacity: '4 seats', status: 'pending', createdAt: serverTimestamp(),
  }));
  await assertSucceeds(getDoc(application));
  const other = env.authenticatedContext('other-user', { email: 'other@example.com' }).firestore();
  await assertFails(getDoc(doc(other, 'driverApplications', 'applicant-1')));
  await assertFails(updateDoc(application, { status: 'approved' }));
  const completeApplication = {
    applicantEmail: 'applicant@example.com', name: 'Applicant', phone: '9876543210',
    registration: 'MH34AB1234', vehicleType: 'Sedan', capacity: '4 seats',
    status: 'pending', createdAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(db, 'driverApplications', 'forged'), {
    ...completeApplication, ownerUid: 'someone-else',
  }));
  await assertFails(setDoc(doc(db, 'driverApplications', 'approved-at-create'), {
    ...completeApplication, ownerUid: 'applicant-1', status: 'approved',
  }));
});

test('only approved online drivers may access pending bookings', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'unapproved-driver'), {
      uid: 'unapproved-driver', email: 'unapproved@example.com',
      role: 'driver', driverApproved: false, isOnline: true,
    });
  });
  const db = env.authenticatedContext('unapproved-driver', { email: 'unapproved@example.com' }).firestore();
  await assertFails(getDoc(doc(db, 'bookings', 'pending-1')));
  await assertFails(updateDoc(doc(db, 'bookings', 'pending-1'), {
    status: 'accepted', assignedDriverId: 'unapproved-driver',
    driverEmail: 'unapproved@example.com', acceptedAt: Timestamp.now(),
  }));
});

test('only an Admin may review applications and promote the applicant profile', async () => {
  const applicant = env.authenticatedContext('applicant-1', { email: 'applicant@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(applicant, 'driverApplications', 'application-1'), {
    ownerUid: 'applicant-1', applicantEmail: 'applicant@example.com', name: 'Applicant', phone: '9876543210', registration: 'MH34AB1234', vehicleType: 'Sedan', capacity: '4 seats', status: 'pending', createdAt: serverTimestamp(),
  }));
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'applicant-1'), {
      uid: 'applicant-1', email: 'applicant@example.com', role: 'customer', isOnline: false,
    });
  });
  const ordinary = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertFails(updateDoc(doc(ordinary, 'driverApplications', 'application-1'), { status: 'approved' }));
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertSucceeds(updateDoc(doc(admin, 'driverApplications', 'application-1'), {
    status: 'approved', reviewedBy: 'admin-1', reviewedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(admin, 'users', 'applicant-1'), {
    role: 'driver', driverApproved: true, isOnline: false,
  }));
});


test('unapproved legacy driver cannot update trip GPS or status', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'unapproved-driver'), {
      uid: 'unapproved-driver', email: 'unapproved@example.com',
      role: 'driver', isOnline: false,
    });
  });
  const db = env.authenticatedContext('unapproved-driver', { email: 'unapproved@example.com' }).firestore();
  await assertFails(getDoc(doc(db, 'bookings', 'active-unapproved')));
  await assertFails(updateDoc(doc(db, 'bookings', 'active-unapproved'), {
    driverLocation: { lat: 19.9, lng: 79.3 }, driverLocationUpdatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(db, 'bookings', 'active-unapproved'), {
    status: 'started', updatedAt: serverTimestamp(),
  }));
});

test('only Admin can read customer and driver profile details for booking review', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'customer-private'), {
      uid: 'customer-private', email: 'private-customer@example.com', role: 'customer',
      name: 'Private Customer', phone: '9876543210',
    });
    await setDoc(doc(db, 'users', 'driver-private'), {
      uid: 'driver-private', email: 'private-driver@example.com', role: 'driver',
      driverApproved: true, name: 'Private Driver', phone: '9123456780',
    });
    await setDoc(doc(db, 'bookings', 'private-booking'), {
      customerId: 'customer-private', assignedDriverId: 'driver-private',
      customerEmail: 'private-customer@example.com', status: 'started',
    });
  });
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(getDoc(doc(admin, 'bookings', 'private-booking')));
  await assertSucceeds(getDoc(doc(admin, 'users', 'customer-private')));
  await assertSucceeds(getDoc(doc(admin, 'users', 'driver-private')));
  await assertFails(getDoc(doc(customer, 'users', 'driver-private')));
  await assertFails(getDoc(doc(driver, 'users', 'customer-private')));
});


test('seat booking and inventory decrement must happen atomically', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'rideOffers', 'offer-1'), {
      driverId: 'driver-online', status: 'open', totalSeats: 4, availableSeats: 4,
      reservedSeats: 0, farePerSeat: 120, route: ['A', 'B', 'C'],
    });
  });
  const db = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const offerRef = doc(db, 'rideOffers', 'offer-1');
  const bookingRef = doc(db, 'seatBookings', 'seat-1');
  await assertSucceeds(runTransaction(db, async tx => {
    const offer = await tx.get(offerRef);
    tx.update(offerRef, { availableSeats: offer.data().availableSeats - 2, reservedSeats: 2,
      status: 'open', lastSeatBookingId: 'seat-1', updatedAt: serverTimestamp() });
    tx.set(bookingRef, { offerId: 'offer-1', customerId: 'customer-1', driverId: 'driver-online',
      seatCount: 2, pickup: 'A', drop: 'C', status: 'pending', totalFare: 240,
      createdAt: serverTimestamp() });
  }));
  await assertFails(setDoc(doc(db, 'seatBookings', 'forged-seat'), {
    offerId: 'offer-1', customerId: 'customer-1', driverId: 'driver-online',
    seatCount: 1, pickup: 'A', drop: 'C', status: 'pending',
  }));
});


test('only the assigned driver may accept a pending seat booking', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'seatBookings', 'pending-seat'), {
      offerId: 'offer-1', customerId: 'customer-1', driverId: 'driver-online',
      seatCount: 2, pickup: 'A', drop: 'C', status: 'pending',
    });
  });
  const assigned = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const other = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(assigned, 'seatBookings', 'pending-seat'), {
    status: 'accepted', acceptedAt: Timestamp.now(),
  }));
  await assertFails(updateDoc(doc(other, 'seatBookings', 'pending-seat'), {
    status: 'accepted', acceptedAt: Timestamp.now(),
  }));
});

test('signed-in users may read fare settings but only Admin may change them', async () => {
  const settings = { currency: 'INR', version: 1, rates: { ride: { Sedan: { baseFare: 70, perKm: 16, minimumFare: 100 } } } };
  const customerDb = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(getDoc(doc(customerDb, 'fareSettings', 'default')));
  await assertFails(setDoc(doc(customerDb, 'fareSettings', 'default'), settings));
  const adminDb = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertSucceeds(setDoc(doc(adminDb, 'fareSettings', 'default'), settings));
  await assertSucceeds(getDoc(doc(customerDb, 'fareSettings', 'default')));
});


test('only a started trip may publish driver GPS, and completed trips cannot keep publishing', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'bookings', 'assigned-accepted'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      pickup: 'Bhangaram Talodhi', drop: 'Chandrapur',
    });
    await setDoc(doc(db, 'bookings', 'assigned-started'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'started', assignedDriverId: 'driver-online',
      pickup: 'Bhangaram Talodhi', drop: 'Chandrapur',
    });
    await setDoc(doc(db, 'bookings', 'assigned-completed'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'completed', assignedDriverId: 'driver-online',
      pickup: 'Bhangaram Talodhi', drop: 'Chandrapur',
    });
  });
  const driverDb = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const locationUpdate = { lat: 19.66226, lng: 79.73087, updatedAt: serverTimestamp() };
  await assertFails(setDoc(doc(driverDb, 'bookingLocations', 'assigned-accepted'), locationUpdate));
  await assertSucceeds(setDoc(doc(driverDb, 'bookingLocations', 'assigned-started'), locationUpdate));
  await assertFails(setDoc(doc(driverDb, 'bookingLocations', 'assigned-completed'), locationUpdate));
  await assertSucceeds(setDoc(doc(driverDb, 'bookingLocations', 'assigned-started'), {
    lat: 19.66226, lng: 79.73087, accuracy: 12, updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(driverDb, 'bookingLocations', 'assigned-started'), {
    lat: 19.66226, lng: 79.73087, accuracy: 150, updatedAt: serverTimestamp(),
  }));
});


test('assigned approved driver may create a unique customer start request', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'assigned-accepted'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(driver, 'bookings', 'assigned-accepted'), {
    startRequestId: 'a'.repeat(32),
    startRequestAt: serverTimestamp(),
    startRequestBy: 'driver-online',
    customerStartDecision: 'pending',
  }));
});

test('only the booking customer may confirm or decline the current pending request', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const id of ['confirm-start', 'decline-start']) {
      await setDoc(doc(db, 'bookings', id), {
        customerId: 'customer-1', customerEmail: 'customer@example.com',
        status: 'accepted', assignedDriverId: 'driver-online',
        startRequestId: id === 'confirm-start' ? 'b'.repeat(32) : 'c'.repeat(32),
        startRequestAt: Timestamp.now(), startRequestBy: 'driver-online',
        customerStartDecision: 'pending',
      });
    }
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const other = env.authenticatedContext('other-customer', { email: 'other@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(customer, 'bookings', 'confirm-start'), {
    customerStartDecision: 'confirmed', customerStartRespondedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(customer, 'bookings', 'decline-start'), {
    customerStartDecision: 'declined', customerStartRespondedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(other, 'bookings', 'confirm-start'), {
    customerStartDecision: 'confirmed', customerStartRespondedAt: serverTimestamp(),
  }));
});

test('driver cannot self-confirm or start a trip without customer confirmation', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'assigned-accepted'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertFails(updateDoc(doc(driver, 'bookings', 'assigned-accepted'), {
    status: 'started', updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(driver, 'bookings', 'assigned-accepted'), {
    startRequestId: 'd'.repeat(32), startRequestAt: serverTimestamp(),
    startRequestBy: 'driver-online', customerStartDecision: 'confirmed',
  }));
});

test('only the assigned driver may start after a matching customer confirmation', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'confirmed-start'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      startRequestId: 'e'.repeat(32), startRequestAt: Timestamp.now(),
      startRequestBy: 'driver-online', customerStartDecision: 'confirmed',
      customerStartRespondedAt: Timestamp.now(),
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(driver, 'bookings', 'confirmed-start'), {
    status: 'started', startedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
});

test('stale, declined, cancelled, or reassigned start requests cannot authorize a trip', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const common = {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      assignedDriverId: 'driver-online', startRequestId: 'f'.repeat(32),
      startRequestAt: Timestamp.now(), startRequestBy: 'driver-online',
      customerStartDecision: 'confirmed', customerStartRespondedAt: Timestamp.now(),
      pickup: 'Gondpipari', drop: 'Chandrapur',
    };
    await setDoc(doc(db, 'bookings', 'declined-start'), { ...common, status: 'accepted', customerStartDecision: 'declined' });
    await setDoc(doc(db, 'bookings', 'cancelled-start'), { ...common, status: 'cancelled' });
    await setDoc(doc(db, 'bookings', 'reassigned-start'), { ...common, status: 'accepted', assignedDriverId: 'driver-offline' });
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  for (const id of ['declined-start', 'cancelled-start', 'reassigned-start']) {
    await assertFails(updateDoc(doc(driver, 'bookings', id), {
      status: 'started', startedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  }
});



test('customer can create only their own valid SOS alert', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'customerProfiles', 'customer-1'), {
      uid: 'customer-1', email: 'customer@example.com', preferredLanguage: 'mr',
    });
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(customer, 'sosAlerts', 'customer-sos'), {
    ownerUid: 'customer-1', userRole: 'customer', contactName: 'Family',
    contactPhone: '9876543210', status: 'open', createdAt: Timestamp.now(),
  }));
  await assertFails(setDoc(doc(customer, 'sosAlerts', 'spoofed-sos'), {
    ownerUid: 'another-user', userRole: 'customer', contactName: 'Family',
    contactPhone: '9876543210', status: 'open', createdAt: Timestamp.now(),
  }));
  await assertFails(setDoc(doc(customer, 'sosAlerts', 'invalid-phone'), {
    ownerUid: 'customer-1', userRole: 'customer', contactName: 'Family',
    contactPhone: '123', status: 'open', createdAt: Timestamp.now(),
  }));
  await assertFails(setDoc(doc(customer, 'sosAlerts', 'extra-fields'), {
    ownerUid: 'customer-1', userRole: 'customer', contactName: 'Family',
    contactPhone: '9876543210', status: 'open', createdAt: Timestamp.now(), admin: true,
  }));
});

test('customer without their own profile cannot create an SOS alert', async () => {
  const customer = env.authenticatedContext('customer-no-profile', { email: 'noprofile@example.com' }).firestore();
  await assertFails(setDoc(doc(customer, 'sosAlerts', 'no-profile'), {
    ownerUid: 'customer-no-profile', userRole: 'customer', contactName: 'Family',
    contactPhone: '9876543210', status: 'open', createdAt: Timestamp.now(),
  }));
});

test('only Admin can read SOS alerts', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'sosAlerts', 'sos-private'), {
      ownerUid: 'customer-1', userRole: 'customer', contactName: 'Emergency Contact',
      contactPhone: '9876543210', status: 'open', createdAt: Timestamp.now(),
    });
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertFails(getDoc(doc(customer, 'sosAlerts', 'sos-private')));
  await assertFails(getDoc(doc(driver, 'sosAlerts', 'sos-private')));
  await assertSucceeds(getDoc(doc(admin, 'sosAlerts', 'sos-private')));
});

test('users cannot change another account emergency contact profile fields', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'customer-1'), {
      uid: 'customer-1', email: 'customer@example.com', role: 'customer',
      emergencyContactName: 'Family', emergencyContactPhone: '9876543210',
    });
  });
  const other = env.authenticatedContext('other-user', { email: 'other@example.com' }).firestore();
  await assertFails(updateDoc(doc(other, 'users', 'customer-1'), {
    emergencyContactName: 'Changed', emergencyContactPhone: '9123456780',
  }));
});


test('another or unapproved driver cannot create a start request for an assigned booking', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'bookings', 'assigned-accepted'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
    await setDoc(doc(db, 'users', 'unapproved-driver'), {
      uid: 'unapproved-driver', email: 'unapproved@example.com',
      role: 'driver', driverApproved: false, isOnline: true,
    });
  });
  const otherApproved = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  const unapproved = env.authenticatedContext('unapproved-driver', { email: 'unapproved@example.com' }).firestore();
  const request = {
    startRequestId: '1'.repeat(32), startRequestAt: serverTimestamp(),
    startRequestBy: 'driver-offline', customerStartDecision: 'pending',
    customerStartRespondedAt: null,
  };
  await assertFails(updateDoc(doc(otherApproved, 'bookings', 'assigned-accepted'), request));
  await assertFails(updateDoc(doc(unapproved, 'bookings', 'assigned-accepted'), {
    ...request, startRequestBy: 'unapproved-driver',
  }));
});

test('customer and Admin cannot bypass the approved trip-start transition', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'accepted-no-start'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  const directStart = { status: 'started', startedAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await assertFails(updateDoc(doc(customer, 'bookings', 'accepted-no-start'), directStart));
  await assertFails(updateDoc(doc(admin, 'bookings', 'accepted-no-start'), directStart));
});

test('customer approval cannot change booking route or start the trip directly', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'customer-confirm-only'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      startRequestId: '2'.repeat(32), startRequestAt: Timestamp.now(),
      startRequestBy: 'driver-online', customerStartDecision: 'pending',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertFails(updateDoc(doc(customer, 'bookings', 'customer-confirm-only'), {
    customerStartDecision: 'confirmed', customerStartRespondedAt: serverTimestamp(),
    status: 'started', pickup: 'Other place',
  }));
});


test('Admin cannot forge customer approval or create a trip start request', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'admin-cannot-approve'), {
      customerId: 'customer-1', customerEmail: 'customer@example.com',
      status: 'accepted', assignedDriverId: 'driver-online',
      startRequestId: '3'.repeat(32), startRequestAt: Timestamp.now(),
      startRequestBy: 'driver-online', customerStartDecision: 'pending',
      pickup: 'Gondpipari', drop: 'Chandrapur',
    });
  });
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertFails(updateDoc(doc(admin, 'bookings', 'admin-cannot-approve'), {
    customerStartDecision: 'confirmed', customerStartRespondedAt: serverTimestamp(),
  }));
});


test('completed booking customer can submit one immutable driver review', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'bookings', 'review-booking'), {
      customerId: 'customer-1',
      status: 'completed',
      assignedDriverId: 'driver-online',
      paymentStatus: 'paid',
    });
  });

  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  // Customers must be able to check whether a review exists before creating one.
  await assertSucceeds(getDoc(doc(customer, 'bookingReviews', 'review-booking')));
  const review = {
    bookingId: 'review-booking',
    customerId: 'customer-1',
    driverId: 'driver-online',
    rating: 5,
    comment: 'On time and professional.',
    createdAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(doc(customer, 'bookingReviews', 'review-booking'), review));
  await assertSucceeds(getDoc(doc(customer, 'bookingReviews', 'review-booking')));
  await assertFails(updateDoc(doc(customer, 'bookingReviews', 'review-booking'), { rating: 1 }));
  await assertFails(deleteDoc(doc(customer, 'bookingReviews', 'review-booking')));
});

test('only the booking customer may create a valid review for a completed paid trip', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'bookings', 'review-booking'), {
      customerId: 'customer-1', status: 'completed',
      assignedDriverId: 'driver-online', paymentStatus: 'paid',
    });
    await setDoc(doc(db, 'bookings', 'unfinished-booking'), {
      customerId: 'customer-1', status: 'started',
      assignedDriverId: 'driver-online', paymentStatus: 'paid',
    });
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const other = env.authenticatedContext('customer-2', { email: 'other@example.com' }).firestore();
  const review = {
    bookingId: 'review-booking', customerId: 'customer-1',
    driverId: 'driver-online', rating: 4, comment: '',
    createdAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(other, 'bookingReviews', 'forged'), review));
  await assertFails(setDoc(doc(customer, 'bookingReviews', 'unfinished-booking'), {
    ...review, bookingId: 'unfinished-booking',
  }));
  await assertFails(setDoc(doc(customer, 'bookingReviews', 'bad-rating'), {
    ...review, rating: 6,
  }));
  await assertFails(setDoc(doc(customer, 'bookingReviews', 'wrong-driver'), {
    ...review, driverId: 'driver-offline',
  }));
});

test('driver can read own reviews; unrelated users cannot read or create duplicates', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'bookings', 'review-booking'), {
      customerId: 'customer-1', status: 'completed',
      assignedDriverId: 'driver-online', paymentStatus: 'paid',
    });
    await setDoc(doc(db, 'bookingReviews', 'review-booking'), {
      bookingId: 'review-booking', customerId: 'customer-1',
      driverId: 'driver-online', rating: 5, comment: '',
      createdAt: Timestamp.now(),
    });
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const other = env.authenticatedContext('customer-2', { email: 'other@example.com' }).firestore();
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(getDoc(doc(driver, 'bookingReviews', 'review-booking')));
  await assertSucceeds(getDoc(doc(admin, 'bookingReviews', 'review-booking')));
  await assertFails(getDoc(doc(other, 'bookingReviews', 'review-booking')));
  await assertFails(setDoc(doc(customer, 'bookingReviews', 'review-booking'), {
    bookingId: 'review-booking', customerId: 'customer-1',
    driverId: 'driver-online', rating: 3, comment: '',
    createdAt: serverTimestamp(),
  }));
});


function goodsVehicleRecord(overrides = {}) {
  return {
    ownerUid: 'driver-online',
    vehicleType: 'Pickup',
    capacityKg: 1000,
    registration: 'MH34AB1234',
    approvalStatus: 'approved',
    availability: 'online',
    createdAt: Timestamp.now(),
    ...overrides,
  };
}

function goodsBookingRecord(overrides = {}) {
  return {
    customerId: 'customer-1',
    customerEmail: 'customer@example.com',
    status: 'pending',
    assignedDriverId: null,
    serviceType: 'goods',
    service: 'goods',
    tripType: 'local',
    bookingMode: 'now',
    scheduleAt: null,
    tripPlan: 'one_way',
    returnAt: null,
    stops: [],
    distanceKm: 100,
    pickup: 'Gondpipari',
    drop: 'Chandrapur',
    goodsVehicleId: 'goods-vehicle-1',
    goodsVehicleOwnerUid: 'driver-online',
    goodsDetails: {
      category: 'सामान',
      weight: '1000',
      weightKg: 1000,
      loadingHelp: false,
      unloadingHelp: false,
    },
    ...overrides,
  };
}

test('goods vehicle owner can create a pending vehicle; another account cannot impersonate owner', async () => {
  const owner = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(owner, 'goodsVehicles', 'owner-vehicle'), goodsVehicleRecord({
    approvalStatus: 'pending',
  })));
  const other = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const unapproved = env.authenticatedContext('unapproved-driver', { email: 'new-driver@example.com' }).firestore();
  await assertFails(setDoc(doc(other, 'goodsVehicles', 'forged-vehicle'), goodsVehicleRecord({
    ownerUid: 'driver-online', approvalStatus: 'pending',
  })));
  await assertFails(setDoc(doc(unapproved, 'goodsVehicles', 'unapproved-owner'), goodsVehicleRecord({
    ownerUid: 'unapproved-driver', approvalStatus: 'pending',
  })));
  await assertFails(setDoc(doc(owner, 'goodsVehicles', 'self-approved'), goodsVehicleRecord()));
});

test('goods vehicle visibility is limited to owner, Admin, or approved online fleet', async () => {
  const owner = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertSucceeds(getDoc(doc(owner, 'goodsVehicles', 'pending-vehicle')));
  await assertFails(getDoc(doc(customer, 'goodsVehicles', 'pending-vehicle')));
  await assertSucceeds(getDoc(doc(customer, 'goodsVehicles', 'approved-online')));
  await assertSucceeds(getDoc(doc(admin, 'goodsVehicles', 'pending-vehicle')));
});

test('goods vehicle owner cannot change capacity or approval state; Admin can review pending record', async () => {
  const owner = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertSucceeds(updateDoc(doc(owner, 'goodsVehicles', 'approved-online'), { availability: 'offline' }));
  await assertFails(updateDoc(doc(owner, 'goodsVehicles', 'review-vehicle'), { capacityKg: 5000 }));
  await assertFails(updateDoc(doc(owner, 'goodsVehicles', 'review-vehicle'), { approvalStatus: 'approved' }));
  await assertFails(updateDoc(doc(admin, 'goodsVehicles', 'review-vehicle'), { capacityKg: 5000 }));
  await assertSucceeds(updateDoc(doc(admin, 'goodsVehicles', 'review-vehicle'), {
    approvalStatus: 'approved', reviewedBy: 'admin-1', reviewedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(admin, 'goodsVehicles', 'review-vehicle'), { capacityKg: 6000 }));
});

test('goods booking requires a selected approved online vehicle with sufficient capacity', async () => {
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  // New service bookings must carry the secure initial payment state so this
  // test isolates the goods-vehicle eligibility checks.
  const unpaidPayment = { paymentRequired: true, paymentStatus: 'unpaid' };
  await assertSucceeds(setDoc(doc(customer, 'bookings', 'goods-exact-fit'), goodsBookingRecord(unpaidPayment)));
  await assertFails(setDoc(doc(customer, 'bookings', 'goods-no-vehicle'), goodsBookingRecord({
    ...unpaidPayment, goodsVehicleId: null,
  })));
  await assertFails(setDoc(doc(customer, 'bookings', 'goods-forged-owner'), goodsBookingRecord({
    ...unpaidPayment, goodsVehicleOwnerUid: 'attacker',
  })));
  await assertFails(setDoc(doc(customer, 'bookings', 'goods-over-capacity'), goodsBookingRecord({
    ...unpaidPayment,
    goodsDetails: { category: 'सामान', weight: '1001', weightKg: 1001, loadingHelp: false, unloadingHelp: false },
  })));
  await assertFails(setDoc(doc(customer, 'bookings', 'goods-small'), goodsBookingRecord({
    ...unpaidPayment, goodsVehicleId: 'small-vehicle',
  })));
  await assertFails(setDoc(doc(customer, 'bookings', 'goods-offline'), goodsBookingRecord({
    ...unpaidPayment, goodsVehicleId: 'offline-vehicle',
  })));
  await assertFails(setDoc(doc(customer, 'bookings', 'goods-pending'), goodsBookingRecord({
    ...unpaidPayment, goodsVehicleId: 'pending-vehicle',
  })));
});

test('only the approved goods vehicle owner can read and accept its pending goods booking', async () => {
  const owner = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const other = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  await assertSucceeds(getDoc(doc(owner, 'bookings', 'goods-owner-booking')));
  await assertFails(getDoc(doc(other, 'bookings', 'goods-owner-booking')));
  await assertSucceeds(updateDoc(doc(owner, 'bookings', 'goods-owner-booking'), {
    status: 'accepted', assignedDriverId: 'driver-online',
    driverEmail: 'online@example.com', acceptedAt: serverTimestamp(),
  }));
});


test('only the assigned goods driver may mark delivery awaiting customer confirmation', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'bookings', 'goods-delivery-driver'), goodsBookingRecord({
      status: 'started', assignedDriverId: 'driver-online', deliveryStatus: 'not_started',
    }));
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const other = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  const update = {
    deliveryStatus: 'awaiting_customer_confirmation',
    deliveryMarkedBy: 'driver-online',
    deliveryMarkedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertSucceeds(updateDoc(doc(driver, 'bookings', 'goods-delivery-driver'), update));
  await assertFails(updateDoc(doc(other, 'bookings', 'goods-delivery-driver'), update));
});

test('goods driver cannot directly complete a delivery without customer confirmation', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'bookings', 'goods-driver-cannot-complete'), goodsBookingRecord({
      status: 'started', assignedDriverId: 'driver-online',
    }));
  });
  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertFails(updateDoc(doc(driver, 'bookings', 'goods-driver-cannot-complete'), {
    status: 'completed', updatedAt: serverTimestamp(),
  }));
});

test('only the booking customer may confirm a goods delivery and complete the booking', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'bookings', 'goods-customer-confirm'), goodsBookingRecord({
      status: 'started', assignedDriverId: 'driver-online',
      deliveryStatus: 'awaiting_customer_confirmation',
      deliveryMarkedBy: 'driver-online', deliveryMarkedAt: Timestamp.now(),
    }));
  });
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  const other = env.authenticatedContext('customer-2', { email: 'other@example.com' }).firestore();
  const update = {
    deliveryStatus: 'confirmed', deliveryConfirmedBy: 'customer-1',
    deliveryConfirmedAt: serverTimestamp(), status: 'completed', updatedAt: serverTimestamp(),
  };
  await assertSucceeds(updateDoc(doc(customer, 'bookings', 'goods-customer-confirm'), update));
  await assertFails(updateDoc(doc(other, 'bookings', 'goods-customer-confirm'), update));
});


test('customer profile is independent from an existing approved driver profile', async () => {
  const dualRoleUser = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(dualRoleUser, 'customerProfiles', 'driver-online'), {
    uid: 'driver-online',
    email: 'online@example.com',
    preferredLanguage: 'mr',
    createdAt: serverTimestamp(),
  }));
  await assertSucceeds(getDoc(doc(dualRoleUser, 'users', 'driver-online')));
  const driverProfile = await getDoc(doc(dualRoleUser, 'users', 'driver-online'));
  if (driverProfile.data().role !== 'driver' || driverProfile.data().driverApproved !== true) {
    throw new Error('Customer profile creation changed the approved driver profile.');
  }
});

test('customer profile cannot be created for another account or contain privileged fields', async () => {
  const user = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertFails(setDoc(doc(user, 'customerProfiles', 'driver-online'), {
    uid: 'driver-online', email: 'online@example.com',
  }));
  await assertFails(setDoc(doc(user, 'customerProfiles', 'customer-1'), {
    uid: 'customer-1', email: 'customer@example.com', role: 'admin', driverApproved: true,
  }));
});

test('customer can update only their own language preference', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'customerProfiles', 'customer-1'), {
      uid: 'customer-1', email: 'customer@example.com', preferredLanguage: 'mr',
    });
  });
  const user = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();
  await assertSucceeds(updateDoc(doc(user, 'customerProfiles', 'customer-1'), {
    preferredLanguage: 'hi',
  }));
  await assertFails(updateDoc(doc(user, 'customerProfiles', 'customer-1'), {
    role: 'admin',
  }));
});


test('approved driver account can also create a customer booking without changing its driver role', async () => {
  const db = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(db, 'customerProfiles', 'driver-online'), {
    uid: 'driver-online',
    email: 'online@example.com',
    preferredLanguage: 'mr',
    createdAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(db, 'bookings', 'same-account-customer-booking'), {
    customerId: 'driver-online',
    customerEmail: 'online@example.com',
    status: 'pending',
    assignedDriverId: null,
    service: 'ride',
    serviceType: 'ride',
    tripType: 'local',
    bookingMode: 'now',
    scheduleAt: null,
    tripPlan: 'one_way',
    returnAt: null,
    stops: [],
    goodsDetails: null,
    paymentRequired: true,
    paymentStatus: 'unpaid',
    distanceKm: 25,
    pickup: 'Gondpipari',
    drop: 'Chandrapur',
    vehicle: 'Sedan',
    date: '2026-12-21',
    time: '14:05',
    createdAt: serverTimestamp(),
  }));
  const driverProfile = await getDoc(doc(db, 'users', 'driver-online'));
  if (driverProfile.data().role !== 'driver' || driverProfile.data().driverApproved !== true) {
    throw new Error('Customer booking must not overwrite the approved driver profile.');
  }
});


test('only the assigned driver may publish GPS coordinates while the booking is started', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'bookings', 'gps-active'), {
      customerId: 'customer-1',
      customerEmail: 'customer@example.com',
      status: 'started',
      assignedDriverId: 'driver-online',
      pickup: 'Gondpipari',
      drop: 'Chandrapur',
    });
  });

  const locationUpdate = { lat: 19.9, lng: 79.1, accuracy: 5, updatedAt: serverTimestamp() };
  const assignedDriver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const otherDriver = env.authenticatedContext('driver-offline', { email: 'offline@example.com' }).firestore();
  const customer = env.authenticatedContext('customer-1', { email: 'customer@example.com' }).firestore();

  await assertSucceeds(setDoc(doc(assignedDriver, 'bookingLocations', 'gps-active'), locationUpdate));
  await assertFails(setDoc(doc(otherDriver, 'bookingLocations', 'gps-active'), locationUpdate));
  await assertFails(setDoc(doc(customer, 'bookingLocations', 'gps-active'), locationUpdate));
  await assertSucceeds(getDoc(doc(customer, 'bookingLocations', 'gps-active')));
  await assertFails(getDoc(doc(otherDriver, 'bookingLocations', 'gps-active')));

  // Once the trip ends, participants must no longer be able to read retained GPS.
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'bookings', 'gps-active'), { status: 'completed' });
  });
  await assertFails(getDoc(doc(customer, 'bookingLocations', 'gps-active')));
  await assertFails(getDoc(doc(assignedDriver, 'bookingLocations', 'gps-active')));
  const admin = env.authenticatedContext('admin-1', { email: 'admin@example.com', admin: true }).firestore();
  await assertSucceeds(getDoc(doc(admin, 'bookingLocations', 'gps-active')));
});

test('GPS publishing is denied for pending, accepted, completed and unassigned bookings', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [id, status, assignedDriverId] of [
      ['gps-pending', 'pending', null],
      ['gps-accepted', 'accepted', 'driver-online'],
      ['gps-completed', 'completed', 'driver-online'],
      ['gps-unassigned', 'started', null],
    ]) {
      await setDoc(doc(db, 'bookings', id), {
        customerId: 'customer-1',
        customerEmail: 'customer@example.com',
        status,
        assignedDriverId,
        pickup: 'Gondpipari',
        drop: 'Chandrapur',
      });
    }
  });

  const driver = env.authenticatedContext('driver-online', { email: 'online@example.com' }).firestore();
  const update = { lat: 19.9, lng: 79.1, updatedAt: serverTimestamp() };
  for (const id of ['gps-pending', 'gps-accepted', 'gps-completed', 'gps-unassigned']) {
    await assertFails(setDoc(doc(driver, 'bookingLocations', id), update));
  }
});
