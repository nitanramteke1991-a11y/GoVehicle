import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

bool canReviewBooking(Map<String, dynamic> booking) {
  final driverId = booking['assignedDriverId']?.toString().trim() ?? '';
  return booking['status'] == 'completed' &&
      booking['paymentStatus'] == 'paid' &&
      driverId.isNotEmpty;
}

class DriverReviewRepository {
  DriverReviewRepository({FirebaseFirestore? firestore})
      : _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore _firestore;

  Stream<DocumentSnapshot<Map<String, dynamic>>> watchBookingReview(String bookingId) =>
      _firestore.collection('bookingReviews').doc(bookingId).snapshots();

  Stream<QuerySnapshot<Map<String, dynamic>>> watchDriverReviews(String driverId) =>
      _firestore.collection('bookingReviews').where('driverId', isEqualTo: driverId).snapshots();

  Stream<QuerySnapshot<Map<String, dynamic>>> watchAllReviews() =>
      _firestore.collection('bookingReviews').orderBy('createdAt', descending: true).limit(100).snapshots();

  Future<void> submitReview({
    required String bookingId,
    required String customerId,
    required String driverId,
    required int rating,
    required String comment,
  }) async {
    final normalizedComment = comment.trim();
    if (rating < 1 || rating > 5) throw ArgumentError('Rating 1 ते 5 दरम्यान असावे.');
    if (normalizedComment.length > 500) throw ArgumentError('Review 500 अक्षरांपेक्षा मोठा असू शकत नाही.');
    if (FirebaseAuth.instance.currentUser?.uid != customerId) {
      throw StateError('या बुकिंगचा ग्राहक म्हणून Login करा.');
    }
    final booking = await _firestore.collection('bookings').doc(bookingId).get();
    final data = booking.data();
    if (!booking.exists ||
        data?['customerId'] != customerId ||
        data?['assignedDriverId'] != driverId ||
        data?['status'] != 'completed' ||
        data?['paymentStatus'] != 'paid') {
      throw StateError('फक्त पूर्ण झालेल्या आणि पैसे भरलेल्या ट्रिपसाठी Review देता येईल.');
    }
    await _firestore.collection('bookingReviews').doc(bookingId).set({
      'bookingId': bookingId,
      'customerId': customerId,
      'driverId': driverId,
      'rating': rating,
      'comment': normalizedComment,
      'createdAt': FieldValue.serverTimestamp(),
    });
  }
}

class CustomerBookingReviewAction extends StatelessWidget {
  const CustomerBookingReviewAction({
    super.key,
    required this.bookingId,
    required this.booking,
    required this.customerId,
  });

  final String bookingId;
  final Map<String, dynamic> booking;
  final String customerId;

  @override
  Widget build(BuildContext context) {
    final driverId = booking['assignedDriverId']?.toString().trim() ?? '';
    if (!canReviewBooking(booking)) {
      return const SizedBox.shrink();
    }
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: DriverReviewRepository().watchBookingReview(bookingId),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const Text('Review स्थिती तपासता आली नाही.');
        }
        if (!snapshot.hasData) {
          return const LinearProgressIndicator();
        }
        if (snapshot.data!.exists) {
          final rating = snapshot.data!.data()?['rating'] ?? 0;
          return Row(children: [
            const Icon(Icons.check_circle, color: Colors.green, size: 18),
            const SizedBox(width: 6),
            Text('तुमचे Review: $rating/5'),
          ]);
        }
        return Align(
          alignment: Alignment.centerRight,
          child: OutlinedButton.icon(
            icon: const Icon(Icons.star_outline_rounded),
            label: const Text('Driver ला Rating द्या'),
            onPressed: () => _writeReview(context, driverId),
          ),
        );
      },
    );
  }

  Future<void> _writeReview(BuildContext context, String driverId) async {
    final draft = await showDialog<_ReviewDraft>(
      context: context,
      builder: (_) => const _ReviewDialog(),
    );
    if (draft == null) return;
    try {
      await DriverReviewRepository().submitReview(
        bookingId: bookingId,
        customerId: customerId,
        driverId: driverId,
        rating: draft.rating,
        comment: draft.comment,
      );
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('तुमचे Rating आणि Review नोंदवले आहे.')),
        );
      }
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Review जतन झाले नाही: $error')),
        );
      }
    }
  }
}

class _ReviewDraft {
  const _ReviewDraft(this.rating, this.comment);
  final int rating;
  final String comment;
}

class _ReviewDialog extends StatefulWidget {
  const _ReviewDialog();

  @override
  State<_ReviewDialog> createState() => _ReviewDialogState();
}

class _ReviewDialogState extends State<_ReviewDialog> {
  final comment = TextEditingController();
  int rating = 0;

  @override
  void dispose() {
    comment.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Driver बद्दल तुमचे मत'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('सेवेच्या अनुभवाला 1 ते 5 Stars द्या.'),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(5, (index) => IconButton(
                tooltip: '${index + 1} Stars',
                onPressed: () => setState(() => rating = index + 1),
                icon: Icon(
                  index < rating ? Icons.star_rounded : Icons.star_outline_rounded,
                  color: Colors.amber.shade700,
                  size: 32,
                ),
              )),
            ),
            TextField(
              controller: comment,
              maxLength: 500,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Review (ऐच्छिक)',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('रद्द करा'),
          ),
          FilledButton(
            onPressed: rating == 0
                ? null
                : () => Navigator.pop(context, _ReviewDraft(rating, comment.text)),
            child: const Text('Submit Review'),
          ),
        ],
      );
}

class DriverReviewsScreen extends StatelessWidget {
  const DriverReviewsScreen({super.key, required this.user});
  final User user;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('माझे Ratings आणि Reviews')),
        body: _ReviewsList(stream: DriverReviewRepository().watchDriverReviews(user.uid)),
      );
}

class AdminReviewsTab extends StatelessWidget {
  const AdminReviewsTab({super.key});

  @override
  Widget build(BuildContext context) => _ReviewsList(
        stream: DriverReviewRepository().watchAllReviews(),
        showDriver: true,
      );
}

class _ReviewsList extends StatelessWidget {
  const _ReviewsList({required this.stream, this.showDriver = false});
  final Stream<QuerySnapshot<Map<String, dynamic>>> stream;
  final bool showDriver;

  @override
  Widget build(BuildContext context) => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: stream,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Center(child: Text('Reviews लोड झाले नाहीत: ${snapshot.error}'));
          }
          if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
          final docs = [...snapshot.data!.docs];
          docs.sort((a, b) {
            final av = a.data()['createdAt'];
            final bv = b.data()['createdAt'];
            final at = av is Timestamp ? av.millisecondsSinceEpoch : 0;
            final bt = bv is Timestamp ? bv.millisecondsSinceEpoch : 0;
            return bt.compareTo(at);
          });
          if (docs.isEmpty) {
            return const Center(child: Text('अजून कोणतेही Reviews आलेले नाहीत.'));
          }
          final total = docs.fold<int>(0, (sum, doc) => sum + ((doc.data()['rating'] as num?)?.toInt() ?? 0));
          final average = total / docs.length;
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(
                    children: [
                      const Icon(Icons.star_rounded, color: Colors.amber, size: 34),
                      const SizedBox(width: 10),
                      Text(average.toStringAsFixed(1), style: Theme.of(context).textTheme.headlineMedium),
                      const SizedBox(width: 8),
                      Expanded(child: Text('${docs.length} Reviews')),
                    ],
                  ),
                ),
              ),
              for (final doc in docs)
                Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    leading: CircleAvatar(
                      child: Text('${doc.data()['rating'] ?? 0}'),
                    ),
                    title: Text(showDriver
                        ? 'Driver: ${doc.data()['driverId'] ?? '—'}'
                        : 'Booking: ${doc.data()['bookingId'] ?? doc.id}'),
                    subtitle: Text((doc.data()['comment'] ?? '').toString().isEmpty
                        ? 'Comment दिलेला नाही.'
                        : doc.data()['comment'].toString()),
                    trailing: const Icon(Icons.star_rounded, color: Colors.amber),
                  ),
                ),
            ],
          );
        },
      );
}
