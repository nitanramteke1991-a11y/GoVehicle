import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'payment_api.dart';

Uri emergencyCallUri() => Uri(scheme: 'tel', path: '112');

String sosAlertStatusLabel(String status) => switch (status) {
  'open' => 'नवीन',
  'acknowledged' => 'स्वीकारले',
  'resolved' => 'निराकरण झाले',
  _ => 'अज्ञात स्थिती',
};

bool isValidEmergencyContact(String name, String phone) {
  return name.trim().isNotEmpty && RegExp(r'^[0-9]{10}$').hasMatch(phone.trim());
}

class SosHelpButton extends StatelessWidget {
  const SosHelpButton({super.key, required this.role, required this.user});

  final String role;
  final User user;

  Future<void> _open(BuildContext context) async {
    if (user.email == null) return;
    final name = TextEditingController();
    final phone = TextEditingController();
    var submitting = false;
    try {
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => StatefulBuilder(
          builder: (dialogContext, setDialogState) => AlertDialog(
            title: const Text('SOS – आपत्कालीन मदत'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'आपत्कालीन संपर्काचे नाव व मोबाईल नंबर भरा. SOS अलर्ट GoVehicle Admin कडे जाईल. तातडीच्या धोक्यात 112 वर थेट कॉल करा.',
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () async {
                    final opened = await launchUrl(
                      emergencyCallUri(),
                      mode: LaunchMode.externalApplication,
                    );
                    if (!opened && context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('फोन डायलर उघडता आला नाही. कृपया 112 स्वतः डायल करा.'),
                        ),
                      );
                    }
                  },
                  icon: const Icon(Icons.call, color: Colors.red),
                  label: const Text('112 वर कॉल करा'),
                ),
                const Text(
                  'फोन डायलर उघडेल. कॉल करण्यासाठी तुम्हाला स्वतः Call दाबावे लागेल.',
                  style: TextStyle(fontSize: 12),
                ),
                TextField(
                  controller: name,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'संपर्काचे नाव'),
                ),
                TextField(
                  controller: phone,
                  keyboardType: TextInputType.phone,
                  maxLength: 10,
                  decoration: const InputDecoration(labelText: 'मोबाईल नंबर (10 अंक)'),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: submitting ? null : () => Navigator.pop(dialogContext),
                child: const Text('रद्द करा'),
              ),
              FilledButton(
                onPressed: submitting
                    ? null
                    : () async {
                        final contactName = name.text.trim();
                        final contactPhone = phone.text.trim();
                        if (!isValidEmergencyContact(contactName, contactPhone)) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('नाव आणि योग्य 10 अंकी मोबाईल नंबर भरा.'),
                            ),
                          );
                          return;
                        }
                        setDialogState(() => submitting = true);
                        try {
                          if (role == 'customer') {
                            final profile = FirebaseFirestore.instance
                                .collection('customerProfiles')
                                .doc(user.uid);
                            final profileSnapshot = await profile.get();
                            if (!profileSnapshot.exists) {
                              await profile.set({
                                'uid': user.uid,
                                'email': user.email,
                                'preferredLanguage':
                                    Localizations.localeOf(context).languageCode,
                                'createdAt': FieldValue.serverTimestamp(),
                              });
                            }
                          }
                          final alert = await FirebaseFirestore.instance
                              .collection('sosAlerts')
                              .add({
                            'ownerUid': user.uid,
                            'userRole': role == 'driver' ? 'driver' : 'customer',
                            'contactName': contactName,
                            'contactPhone': contactPhone,
                            'status': 'open',
                            'createdAt': FieldValue.serverTimestamp(),
                          });
                          var notifiedDevices = 0;
                          try {
                            notifiedDevices = await PaymentApi().notifySosAlert(alert.id);
                          } catch (_) {
                            // The Firestore SOS record is retained even when push is unavailable.
                          }
                          if (dialogContext.mounted) Navigator.pop(dialogContext);
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text(notifiedDevices > 0
                                    ? 'SOS अलर्ट नोंदवला आणि Admin डिव्हाइसला Push सूचना पाठवली.'
                                    : 'SOS अलर्ट नोंदवला आहे; पण Admin Push सूचना पोहोचवता आली नाही. तातडीच्या मदतीसाठी 112 वर कॉल करा.'),
                              ),
                            );
                          }
                        } catch (error) {
                          setDialogState(() => submitting = false);
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('SOS पाठवता आला नाही: $error')),
                            );
                          }
                        }
                      },
                child: Text(submitting ? 'पाठवत आहे...' : 'SOS पाठवा'),
              ),
            ],
          ),
        ),
      );
    } finally {
      name.dispose();
      phone.dispose();
    }
  }

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: 'SOS / आपत्कालीन मदत',
        onPressed: () => _open(context),
        icon: const Icon(Icons.sos_rounded, color: Colors.red),
      );
}
