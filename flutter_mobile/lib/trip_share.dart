import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

/// Builds a privacy-conscious trip summary for the Android/iOS share sheet.
/// Live coordinates, payment details, phone numbers and account identifiers
/// are deliberately excluded.
String buildTripShareText({
  required String bookingId,
  required Map<String, dynamic> booking,
}) {
  final status = switch ((booking['status'] ?? 'pending').toString()) {
    'accepted' => 'Driver ने बुकिंग स्वीकारली',
    'started' => 'प्रवास सुरू',
    'completed' => 'प्रवास पूर्ण',
    'cancelled' => 'बुकिंग रद्द',
    _ => 'बुकिंग प्रलंबित',
  };
  final service = booking['serviceType'] == 'goods' ? 'मालवाहतूक' : 'प्रवासी प्रवास';
  final lines = <String>[
    'GoVehicle – ट्रिप तपशील',
    'बुकिंग क्रमांक: $bookingId',
    'सेवा: $service',
    'Pickup: ${booking['pickup'] ?? 'माहिती उपलब्ध नाही'}',
    'Drop: ${booking['drop'] ?? 'माहिती उपलब्ध नाही'}',
    if ((booking['vehicle'] ?? '').toString().isNotEmpty)
      'वाहन: ${booking['vehicle']}',
    if ((booking['date'] ?? '').toString().isNotEmpty)
      'तारीख: ${booking['date']}',
    if ((booking['time'] ?? '').toString().isNotEmpty)
      'वेळ: ${booking['time']}',
    'स्थिती: $status',
    '',
    'ही शेअर केलेली ट्रिप माहिती आहे; थेट लोकेशन ट्रॅकिंग लिंक नाही.',
  ];
  return lines.join('\n');
}

class TripShareButton extends StatelessWidget {
  const TripShareButton({
    super.key,
    required this.bookingId,
    required this.booking,
  });

  final String bookingId;
  final Map<String, dynamic> booking;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: () async {
        final text = buildTripShareText(bookingId: bookingId, booking: booking);
        await Share.share(text, subject: 'GoVehicle Trip Details');
      },
      icon: const Icon(Icons.share_rounded),
      label: const Text('ट्रिप शेअर करा'),
    );
  }
}
