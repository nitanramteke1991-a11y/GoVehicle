import 'dart:typed_data';
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

const String _kycApiBaseUrl = String.fromEnvironment('PAYMENT_API_BASE_URL');

const Map<String, String> driverKycStorageFolders = {
  'licenseFront': 'license-front',
  'licenseBack': 'license-back',
  'vehicleRc': 'vehicle-rc',
  'insurance': 'insurance',
  'permit': 'permit',
};

const Map<String, String> driverKycDocumentLabels = {
  'licenseFront': 'Driving Licence – Front',
  'licenseBack': 'Driving Licence – Back',
  'vehicleRc': 'Vehicle RC',
  'insurance': 'Vehicle Insurance',
  'permit': 'Vehicle Permit',
};

class DriverKycUploadScreen extends StatefulWidget {
  const DriverKycUploadScreen({super.key, required this.user});
  final User user;

  @override
  State<DriverKycUploadScreen> createState() => _DriverKycUploadScreenState();
}

class _DriverKycUploadScreenState extends State<DriverKycUploadScreen> {
  final Map<String, String> _paths = {};
  final Set<String> _uploading = {};
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _loadExisting();
  }

  Future<void> _loadExisting() async {
    try {
      final snap = await FirebaseFirestore.instance.collection('driverKyc').doc(widget.user.uid).get();
      final docs = Map<String, dynamic>.from(snap.data()?['documents'] ?? {});
      if (!mounted) return;
      setState(() {
        for (final entry in docs.entries) {
          if (entry.value is String) _paths[entry.key] = entry.value as String;
        }
      });
    } catch (_) {
      // The upload flow remains usable when no application has been submitted yet.
    }
  }

  Future<void> _pickAndUpload(String type) async {
    if (_uploading.contains(type)) return;
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['pdf', 'jpg', 'jpeg', 'png'],
      withData: true,
    );
    if (result == null || result.files.isEmpty) return;
    final file = result.files.single;
    final Uint8List? bytes = file.bytes;
    if (bytes == null || bytes.isEmpty || bytes.length > 10 * 1024 * 1024) {
      _message('फाईल रिकामी आहे किंवा 10 MB पेक्षा मोठी आहे.');
      return;
    }
    final ext = (file.extension ?? '').toLowerCase();
    final contentType = switch (ext) {
      'pdf' => 'application/pdf',
      'jpg' || 'jpeg' => 'image/jpeg',
      'png' => 'image/png',
      _ => '',
    };
    if (contentType.isEmpty) {
      _message('फक्त PDF, JPG किंवा PNG फाईल निवडा.');
      return;
    }
    setState(() => _uploading.add(type));
    try {
      if (_kycApiBaseUrl.trim().isEmpty) {
        throw StateError('KYC API URL सेट केलेला नाही. PAYMENT_API_BASE_URL कॉन्फिगर करा.');
      }
      final token = await widget.user.getIdToken();
      if (token == null || token.isEmpty) throw StateError('Google Login पुन्हा करा.');
      final baseUrl = _kycApiBaseUrl.replaceAll(RegExp(r'/+$'), '');
      final ticketResponse = await http.post(
        Uri.parse('$baseUrl/api/kyc/upload-url'),
        headers: {'authorization': 'Bearer $token', 'content-type': 'application/json'},
        body: jsonEncode({'documentType': type, 'fileName': file.name, 'contentType': contentType, 'size': bytes.length}),
      );
      final ticket = jsonDecode(ticketResponse.body);
      if (ticketResponse.statusCode != 200 || ticket is! Map<String, dynamic> || ticket['uploadUrl'] is! String || ticket['objectKey'] is! String) {
        throw StateError(ticket is Map && ticket['error'] is String ? ticket['error'] as String : 'सुरक्षित Upload URL मिळाली नाही.');
      }
      final uploadResponse = await http.put(
        Uri.parse(ticket['uploadUrl'] as String),
        headers: {'content-type': contentType},
        body: bytes,
      );
      if (uploadResponse.statusCode < 200 || uploadResponse.statusCode >= 300) {
        throw StateError('Cloudflare R2 upload failed (HTTP ${uploadResponse.statusCode}).');
      }
      if (!mounted) return;
      setState(() => _paths[type] = ticket['objectKey'] as String);
      _message('${driverKycDocumentLabels[type]} अपलोड झाले.');
    } catch (e) {
      _message('अपलोड अयशस्वी: $e');
    } finally {
      if (mounted) setState(() => _uploading.remove(type));
    }
  }

  Future<void> _submit() async {
    const required = ['licenseFront', 'licenseBack', 'vehicleRc'];
    if (!required.every(_paths.containsKey)) {
      _message('Driving Licence च्या दोन्ही बाजू आणि Vehicle RC अपलोड करा.');
      return;
    }
    setState(() => _saving = true);
    try {
      final ref = FirebaseFirestore.instance.collection('driverKyc').doc(widget.user.uid);
      final existing = await ref.get();
      final payload = <String, dynamic>{
        'ownerUid': widget.user.uid,
        'status': 'pending',
        'documents': Map<String, String>.from(_paths),
        'submittedAt': FieldValue.serverTimestamp(),
      };
      if (existing.exists) {
        if (existing.data()?['status'] == 'approved') {
          throw StateError('KYC आधीच मंजूर आहे. बदलासाठी Admin शी संपर्क करा.');
        }
        await ref.set(payload);
      } else {
        await ref.set(payload);
      }
      _message('KYC कागदपत्रे Admin कडे पडताळणीसाठी पाठवली.');
    } catch (e) {
      _message('सबमिट करता आले नाही: $e');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _message(String value) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(value)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Driver KYC / कागदपत्रे')),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance.collection('driverKyc').doc(widget.user.uid).snapshots(),
        builder: (context, snapshot) {
          final data = snapshot.data?.data();
          final status = (data?['status'] ?? 'not_submitted').toString();
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: ListTile(
                  leading: Icon(status == 'approved' ? Icons.verified : status == 'rejected' ? Icons.error_outline : Icons.pending_actions),
                  title: const Text('KYC स्थिती'),
                  subtitle: Text(switch (status) {
                    'approved' => 'Admin कडून मंजूर',
                    'rejected' => 'नाकारले: ${data?['rejectionReason'] ?? 'Admin शी संपर्क करा'}',
                    'pending' => 'Admin पडताळणी प्रलंबित',
                    _ => 'अद्याप सबमिट केलेले नाही',
                  }),
                ),
              ),
              const SizedBox(height: 8),
              const Text('खालील कागदपत्रे स्पष्ट फोटो किंवा PDF स्वरूपात अपलोड करा. प्रत्येक फाईल 10 MB पर्यंत असावी.'),
              const SizedBox(height: 12),
              for (final entry in driverKycDocumentLabels.entries)
                Card(
                  child: ListTile(
                    leading: Icon(_paths.containsKey(entry.key) ? Icons.check_circle : Icons.upload_file),
                    title: Text(entry.value),
                    subtitle: Text(_paths.containsKey(entry.key) ? 'अपलोड तयार: ${_paths[entry.key]!.split('/').last}' : 'PDF / JPG / PNG'),
                    trailing: _uploading.contains(entry.key)
                        ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                        : IconButton(
                            tooltip: 'अपलोड करा',
                            onPressed: status == 'approved' ? null : () => _pickAndUpload(entry.key),
                            icon: const Icon(Icons.upload_rounded),
                          ),
                  ),
                ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: _saving || status == 'approved' ? null : _submit,
                icon: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send),
                label: const Text('KYC सबमिट करा'),
              ),
            ],
          );
        },
      ),
    );
  }
}

class AdminDriverKycTab extends StatelessWidget {
  const AdminDriverKycTab({super.key});

  Future<void> _review(BuildContext context, QueryDocumentSnapshot<Map<String, dynamic>> doc, bool approve) async {
    final admin = FirebaseAuth.instance.currentUser;
    if (admin == null) return;
    String? reason;
    if (!approve) {
      final controller = TextEditingController();
      reason = await showDialog<String>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('KYC नाकारण्याचे कारण'),
          content: TextField(controller: controller, maxLines: 3, decoration: const InputDecoration(hintText: 'कागदपत्रात काय त्रुटी आहे?')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('रद्द करा')),
            FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('नकार द्या')),
          ],
        ),
      );
      if (reason == null) return;
      if (reason!.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('नकाराचे कारण लिहा.')));
        return;
      }
    }
    try {
      await doc.reference.update({
        'status': approve ? 'approved' : 'rejected',
        'reviewedBy': admin.uid,
        'reviewedAt': FieldValue.serverTimestamp(),
        if (!approve) 'rejectionReason': reason,
      });
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(approve ? 'KYC मंजूर केले.' : 'KYC नाकारले.')));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('पडताळणी अयशस्वी: $e')));
    }
  }

  Future<void> _preview(BuildContext context, String objectKey, String title, String ownerUid, String documentType) async {
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null || token.isEmpty || _kycApiBaseUrl.trim().isEmpty) {
        throw StateError('Admin Login किंवा KYC API उपलब्ध नाही.');
      }
      final response = await http.post(
        Uri.parse('${_kycApiBaseUrl.replaceAll(RegExp(r'/+$'), '')}/api/kyc/download-url'),
        headers: {'authorization': 'Bearer $token', 'content-type': 'application/json'},
        body: jsonEncode({'ownerUid': ownerUid, 'documentType': documentType, 'objectKey': objectKey}),
      );
      final payload = jsonDecode(response.body);
      if (response.statusCode != 200 || payload is! Map<String, dynamic> || payload['downloadUrl'] is! String) {
        throw StateError(payload is Map && payload['error'] is String
            ? payload['error'] as String : 'Admin Preview परवानगी मिळाली नाही.');
      }
      final downloadUrl = Uri.parse(payload['downloadUrl'] as String);
      final ext = objectKey.split('.').last.toLowerCase();
      if (ext == 'jpg' || ext == 'jpeg' || ext == 'png') {
        final fileResponse = await http.get(downloadUrl);
        if (fileResponse.statusCode != 200 || fileResponse.bodyBytes.isEmpty) {
          throw StateError('खाजगी KYC फाईल डाउनलोड झाली नाही.');
        }
        if (!context.mounted) return;
        await showDialog<void>(
          context: context,
          builder: (_) => Dialog(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Padding(padding: const EdgeInsets.all(12), child: Text(title, style: const TextStyle(fontWeight: FontWeight.bold))),
              ConstrainedBox(constraints: const BoxConstraints(maxHeight: 520), child: InteractiveViewer(child: Image.memory(fileResponse.bodyBytes, fit: BoxFit.contain))),
            ]),
          ),
        );
      } else if (ext == 'pdf') {
        final opened = await launchUrl(downloadUrl, mode: LaunchMode.externalApplication);
        if (!opened && context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('PDF उघडण्यासाठी फोनमध्ये PDF Viewer उपलब्ध नाही.')),
          );
        }
      }
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('कागदपत्र उघडता आले नाही: $e')));
    }
  }

  @override
  Widget build(BuildContext context) => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: FirebaseFirestore.instance.collection('driverKyc').where('status', isEqualTo: 'pending').limit(50).snapshots(),
    builder: (context, snapshot) {
      if (snapshot.hasError) return Center(child: Text('KYC यादी लोड झाली नाही: ${snapshot.error}'));
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final docs = snapshot.data!.docs;
      if (docs.isEmpty) return const Center(child: Text('प्रलंबित KYC अर्ज नाहीत.'));
      return ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: docs.length,
        itemBuilder: (context, index) {
          final doc = docs[index];
          final data = doc.data();
          final files = Map<String, dynamic>.from(data['documents'] ?? {});
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(data['ownerUid']?.toString() ?? doc.id, style: const TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                for (final entry in files.entries)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.description_outlined),
                    title: Text(driverKycDocumentLabels[entry.key] ?? entry.key),
                    subtitle: Text(entry.value.toString().split('/').last),
                    trailing: IconButton(
                      icon: const Icon(Icons.visibility_outlined),
                      onPressed: () => _preview(context, entry.value.toString(), driverKycDocumentLabels[entry.key] ?? entry.key, doc.id, entry.key),
                    ),
                  ),
                Row(children: [
                  Expanded(child: OutlinedButton(onPressed: () => _review(context, doc, false), child: const Text('नकारा'))),
                  const SizedBox(width: 8),
                  Expanded(child: FilledButton(onPressed: () => _review(context, doc, true), child: const Text('मंजूर करा'))),
                ]),
              ]),
            ),
          );
        },
      );
    },
  );
}
), '')}/api/kyc/upload-url'),
        headers: {'authorization': 'Bearer $token', 'content-type': 'application/json'},
        body: jsonEncode({
          'documentType': type,
          'fileName': file.name,
          'contentType': contentType,
          'size': bytes.length,
        }),
      );
      final ticket = jsonDecode(ticketResponse.body);
      if (ticketResponse.statusCode != 200 || ticket is! Map<String, dynamic> ||
          ticket['uploadUrl'] is! String || ticket['objectKey'] is! String) {
        throw StateError(ticket is Map && ticket['error'] is String
            ? ticket['error'] as String : 'सुरक्षित Upload URL मिळाली नाही.');
      }
      final uploadResponse = await http.put(
        Uri.parse(ticket['uploadUrl'] as String),
        headers: {'content-type': contentType},
        body: bytes,
      );
      if (uploadResponse.statusCode < 200 || uploadResponse.statusCode >= 300) {
        throw StateError('Cloudflare R2 upload failed (HTTP ${uploadResponse.statusCode}).');
      }
      if (!mounted) return;
      setState(() => _paths[type] = ticket['objectKey'] as String);
      _message('${driverKycDocumentLabels[type]} अपलोड झाले.');
    } on FirebaseException catch (e) {
      _message('अपलोड अयशस्वी: ${e.message ?? e.code}');
    } catch (e) {
      _message('अपलोड अयशस्वी: $e');
    } finally {
      if (mounted) setState(() => _uploading.remove(type));
    }
  }

  Future<void> _submit() async {
    const required = ['licenseFront', 'licenseBack', 'vehicleRc'];
    if (!required.every(_paths.containsKey)) {
      _message('Driving Licence च्या दोन्ही बाजू आणि Vehicle RC अपलोड करा.');
      return;
    }
    setState(() => _saving = true);
    try {
      final ref = FirebaseFirestore.instance.collection('driverKyc').doc(widget.user.uid);
      final existing = await ref.get();
      final payload = <String, dynamic>{
        'ownerUid': widget.user.uid,
        'status': 'pending',
        'documents': Map<String, String>.from(_paths),
        'submittedAt': FieldValue.serverTimestamp(),
      };
      if (existing.exists) {
        if (existing.data()?['status'] == 'approved') {
          throw StateError('KYC आधीच मंजूर आहे. बदलासाठी Admin शी संपर्क करा.');
        }
        await ref.set(payload);
      } else {
        await ref.set(payload);
      }
      _message('KYC कागदपत्रे Admin कडे पडताळणीसाठी पाठवली.');
    } catch (e) {
      _message('सबमिट करता आले नाही: $e');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _message(String value) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(value)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Driver KYC / कागदपत्रे')),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance.collection('driverKyc').doc(widget.user.uid).snapshots(),
        builder: (context, snapshot) {
          final data = snapshot.data?.data();
          final status = (data?['status'] ?? 'not_submitted').toString();
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: ListTile(
                  leading: Icon(status == 'approved' ? Icons.verified : status == 'rejected' ? Icons.error_outline : Icons.pending_actions),
                  title: const Text('KYC स्थिती'),
                  subtitle: Text(switch (status) {
                    'approved' => 'Admin कडून मंजूर',
                    'rejected' => 'नाकारले: ${data?['rejectionReason'] ?? 'Admin शी संपर्क करा'}',
                    'pending' => 'Admin पडताळणी प्रलंबित',
                    _ => 'अद्याप सबमिट केलेले नाही',
                  }),
                ),
              ),
              const SizedBox(height: 8),
              const Text('खालील कागदपत्रे स्पष्ट फोटो किंवा PDF स्वरूपात अपलोड करा. प्रत्येक फाईल 10 MB पर्यंत असावी.'),
              const SizedBox(height: 12),
              for (final entry in driverKycDocumentLabels.entries)
                Card(
                  child: ListTile(
                    leading: Icon(_paths.containsKey(entry.key) ? Icons.check_circle : Icons.upload_file),
                    title: Text(entry.value),
                    subtitle: Text(_paths.containsKey(entry.key) ? 'अपलोड तयार: ${_paths[entry.key]!.split('/').last}' : 'PDF / JPG / PNG'),
                    trailing: _uploading.contains(entry.key)
                        ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                        : IconButton(
                            tooltip: 'अपलोड करा',
                            onPressed: status == 'approved' ? null : () => _pickAndUpload(entry.key),
                            icon: const Icon(Icons.upload_rounded),
                          ),
                  ),
                ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: _saving || status == 'approved' ? null : _submit,
                icon: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send),
                label: const Text('KYC सबमिट करा'),
              ),
            ],
          );
        },
      ),
    );
  }
}

class AdminDriverKycTab extends StatelessWidget {
  const AdminDriverKycTab({super.key});

  Future<void> _review(BuildContext context, QueryDocumentSnapshot<Map<String, dynamic>> doc, bool approve) async {
    final admin = FirebaseAuth.instance.currentUser;
    if (admin == null) return;
    String? reason;
    if (!approve) {
      final controller = TextEditingController();
      reason = await showDialog<String>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('KYC नाकारण्याचे कारण'),
          content: TextField(controller: controller, maxLines: 3, decoration: const InputDecoration(hintText: 'कागदपत्रात काय त्रुटी आहे?')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('रद्द करा')),
            FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('नकार द्या')),
          ],
        ),
      );
      if (reason == null) return;
      if (reason!.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('नकाराचे कारण लिहा.')));
        return;
      }
    }
    try {
      await doc.reference.update({
        'status': approve ? 'approved' : 'rejected',
        'reviewedBy': admin.uid,
        'reviewedAt': FieldValue.serverTimestamp(),
        if (!approve) 'rejectionReason': reason,
      });
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(approve ? 'KYC मंजूर केले.' : 'KYC नाकारले.')));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('पडताळणी अयशस्वी: $e')));
    }
  }

  Future<void> _preview(BuildContext context, String path, String title) async {
    try {
      final ext = path.split('.').last.toLowerCase();
      if (ext == 'jpg' || ext == 'jpeg' || ext == 'png') {
        final bytes = await FirebaseStorage.instance.ref(path).getData(10 * 1024 * 1024);
        if (bytes == null) throw StateError('फाईल उपलब्ध नाही.');
        if (!context.mounted) return;
        await showDialog<void>(
          context: context,
          builder: (_) => Dialog(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Padding(padding: const EdgeInsets.all(12), child: Text(title, style: const TextStyle(fontWeight: FontWeight.bold))),
              ConstrainedBox(constraints: const BoxConstraints(maxHeight: 520), child: InteractiveViewer(child: Image.memory(bytes, fit: BoxFit.contain))),
            ]),
          ),
        );
      } else if (ext == 'pdf') {
        // Resolve the private Storage object only after the Admin taps the document.
        // The resulting Firebase download URL is opened externally; no public URL is stored in Firestore.
        final downloadUrl = await FirebaseStorage.instance.ref(path).getDownloadURL();
        if (!context.mounted) return;
        final opened = await launchUrl(
          Uri.parse(downloadUrl),
          mode: LaunchMode.externalApplication,
        );
        if (!opened && context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('PDF उघडण्यासाठी फोनमध्ये PDF Viewer उपलब्ध नाही.')),
          );
        }
      }
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('कागदपत्र उघडता आले नाही: $e')));
    }
  }

  @override
  Widget build(BuildContext context) => StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: FirebaseFirestore.instance.collection('driverKyc').where('status', isEqualTo: 'pending').limit(50).snapshots(),
    builder: (context, snapshot) {
      if (snapshot.hasError) return Center(child: Text('KYC यादी लोड झाली नाही: ${snapshot.error}'));
      if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final docs = snapshot.data!.docs;
      if (docs.isEmpty) return const Center(child: Text('प्रलंबित KYC अर्ज नाहीत.'));
      return ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: docs.length,
        itemBuilder: (context, index) {
          final doc = docs[index];
          final data = doc.data();
          final files = Map<String, dynamic>.from(data['documents'] ?? {});
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(data['ownerUid']?.toString() ?? doc.id, style: const TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                for (final entry in files.entries)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.description_outlined),
                    title: Text(driverKycDocumentLabels[entry.key] ?? entry.key),
                    subtitle: Text(entry.value.toString().split('/').last),
                    trailing: IconButton(
                      icon: const Icon(Icons.visibility_outlined),
                      onPressed: () => _preview(context, entry.value.toString(), driverKycDocumentLabels[entry.key] ?? entry.key),
                    ),
                  ),
                Row(children: [
                  Expanded(child: OutlinedButton(onPressed: () => _review(context, doc, false), child: const Text('नकारा'))),
                  const SizedBox(width: 8),
                  Expanded(child: FilledButton(onPressed: () => _review(context, doc, true), child: const Text('मंजूर करा'))),
                ]),
              ]),
            ),
          );
        },
      );
    },
  );
}
