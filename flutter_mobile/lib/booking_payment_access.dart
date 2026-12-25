/// A booking is visible/claimable by a driver only after required payment is verified.
/// Legacy bookings that did not require in-app payment remain eligible.
bool isDriverBookableBooking(Map<String, dynamic> booking) {
  if (booking['status'] != 'pending') return false;
  if (booking['assignedDriverId'] != null) return false;
  return booking['paymentRequired'] != true || booking['paymentStatus'] == 'paid';
}
