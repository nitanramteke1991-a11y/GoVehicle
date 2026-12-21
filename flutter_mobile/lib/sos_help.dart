import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

class SosHelpButton extends StatelessWidget {
  const SosHelpButton({super.key, required this.role, required this.user});

  final String role;
  final User user;

  Future<void> _open(BuildContext context) async {
    if (user.email == null) return;
    final name = TextEditingController();
    final phone = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('SOS – आपत्कालीन मदत'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('आपत्कालीन संपर्काचे नाव व मोबाईल नंबर भरा. SOS अलर्ट GoVehicle Admin कडे जाईल.'),
            TextField(controller: name, decoration: const InputDecoration(labelText: 'संपर्काचे नाव')),
            TextField(controller: phone, keyboardType: TextInputType.phone, maxLength: 10,
              decoration: const InputDecoration(labelText: 'मोबाईल नंबर (10 अंक)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('रद्द करा')),
          FilledButton(
            onPressed: () async {
              final contactName = name.text.trim();
              final contactPhone = phone.text.trim();
              if (contactName.isEmpty || contactPhone.length != 10 || int.tryParse(contactPhone) == null) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('नाव आणि योग्य 10 अंकी मोबाईल नंबर भरा.')),
                );
                return;
              }
              try {
                if (role == 'customer') {
                  final profile = FirebaseFirestore.instance.collection('customerProfiles').doc(user.uid);
                  final profileSnapshot = await profile.get();
                  if (!profileSnapshot.exists) {
                    await profile.set({
                      'uid': user.uid,
                      'email': user.email,
                      'preferredLanguage': Localizations.localeOf(context).languageCode,
                      'createdAt': FieldValue.serverTimestamp(),
                    });
                  }
                }
                await FirebaseFirestore.instance.collection('sosAlerts').add({
                  'ownerUid': user.uid,
                  'userRole': role == 'driver' ? 'driver' : 'customer',
                  'contactName': contactName,
                  'contactPhone': contactPhone,
                  'status': 'open',
                  'createdAt': FieldValue.serverTimestamp(),
                });
                if (dialogContext.mounted) Navigator.pop(dialogContext);
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('SOS अलर्ट Admin कडे पाठवला आहे.')),
                  );
                }
              } catch (error) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('SOS पाठवता आला नाही: $error')),
                  );
                }
              }
            },
            child: const Text('SOS पाठवा'),
          ),
        ],
      ),
    );
    name.dispose();
    phone.dispose();
  }

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: 'SOS / आपत्कालीन मदत',
    onPressed: () => _open(context),
    icon: const Icon(Icons.sos_rounded, color: Colors.red),
  );
}
