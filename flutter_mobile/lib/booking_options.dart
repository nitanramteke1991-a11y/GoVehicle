import 'package:flutter/material.dart';
import 'app_strings.dart';

enum TripType { local, outstation }
enum BookingMode { now, scheduled }
enum TripPlan { oneWay, roundTrip, multiCity }

class BookingOptions {
  const BookingOptions({
    this.tripType = TripType.local,
    this.bookingMode = BookingMode.now,
    this.scheduleAt,
    this.tripPlan = TripPlan.oneWay,
    this.returnAt,
    this.stops = const [],
  });

  factory BookingOptions.localNow() => const BookingOptions();

  final TripType tripType;
  final BookingMode bookingMode;
  final DateTime? scheduleAt;
  final TripPlan tripPlan;
  final DateTime? returnAt;
  final List<String> stops;

  String? validationError({required DateTime now}) {
    if (tripType == TripType.local && tripPlan != TripPlan.oneWay) {
      return 'Local booking साठी One way निवडा.';
    }
    if (bookingMode == BookingMode.scheduled) {
      if (scheduleAt == null || !scheduleAt!.isAfter(now)) {
        return 'Scheduled booking साठी भविष्यातील तारीख आणि वेळ निवडा.';
      }
    } else if (scheduleAt != null) {
      return 'आता बुकिंगसाठी Scheduled वेळ काढून टाका.';
    }
    if (tripPlan == TripPlan.roundTrip) {
      final start = bookingMode == BookingMode.scheduled ? scheduleAt! : now;
      if (returnAt == null || !returnAt!.isAfter(start)) {
        return 'परतीची वेळ प्रवास सुरू होण्याच्या वेळेनंतर असावी.';
      }
    } else if (returnAt != null) {
      return 'परतीची वेळ फक्त Round trip साठी निवडा.';
    }
    if (tripPlan == TripPlan.multiCity && stops.isEmpty) {
      return 'Multi-city प्रवासासाठी किमान एक मधले ठिकाण भरा.';
    }
    if (tripPlan != TripPlan.multiCity && stops.isNotEmpty) {
      return 'मधली ठिकाणे फक्त Multi-city साठी लागू आहेत.';
    }
    return null;
  }

  Map<String, dynamic> toFirestoreFields() => {
        'tripType': tripType == TripType.outstation ? 'outstation' : 'local',
        'bookingMode': bookingMode == BookingMode.scheduled ? 'scheduled' : 'now',
        'scheduleAt': scheduleAt,
        'tripPlan': switch (tripPlan) {
          TripPlan.oneWay => 'one_way',
          TripPlan.roundTrip => 'round_trip',
          TripPlan.multiCity => 'multi_city',
        },
        'returnAt': returnAt,
        'stops': List<String>.from(stops),
      };
}

class BookingOptionsPanel extends StatefulWidget {
  const BookingOptionsPanel({super.key, required this.onChanged});

  final ValueChanged<BookingOptions> onChanged;

  @override
  State<BookingOptionsPanel> createState() => _BookingOptionsPanelState();
}

class _BookingOptionsPanelState extends State<BookingOptionsPanel> {
  TripType _tripType = TripType.local;
  BookingMode _bookingMode = BookingMode.now;
  TripPlan _tripPlan = TripPlan.oneWay;
  DateTime? _scheduleAt;
  DateTime? _returnAt;
  final TextEditingController _stops = TextEditingController();

  @override
  void dispose() {
    _stops.dispose();
    super.dispose();
  }

  void _emit() {
    widget.onChanged(BookingOptions(
      tripType: _tripType,
      bookingMode: _bookingMode,
      scheduleAt: _bookingMode == BookingMode.scheduled ? _scheduleAt : null,
      tripPlan: _tripType == TripType.local ? TripPlan.oneWay : _tripPlan,
      returnAt: _tripType == TripType.outstation && _tripPlan == TripPlan.roundTrip ? _returnAt : null,
      stops: _tripType == TripType.outstation && _tripPlan == TripPlan.multiCity
          ? _stops.text.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList()
          : const [],
    ));
  }

  Future<DateTime?> _pickDateTime({DateTime? current, DateTime? notBefore}) async {
    final now = DateTime.now();
    final base = current ?? notBefore ?? now.add(const Duration(days: 1));
    final today = DateTime(now.year, now.month, now.day);
    final minimum = notBefore == null
        ? today
        : DateTime(notBefore.year, notBefore.month, notBefore.day);
    final date = await showDatePicker(
      context: context,
      initialDate: base.isBefore(minimum) ? minimum : base,
      firstDate: minimum,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return null;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(current ?? base),
    );
    if (time == null) return null;
    return DateTime(date.year, date.month, date.day, time.hour, time.minute);
  }

  String _format(DateTime? value) {
    if (value == null) return GoVehicleStrings(Localizations.localeOf(context).languageCode).text('date_time_select');
    final d = value;
    return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}  ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('trip_options'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 10),
          DropdownButtonFormField<TripType>(
            value: _tripType,
            decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('trip_type'), border: const OutlineInputBorder()),
            items: const [
              DropdownMenuItem(value: TripType.local, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('local_trip'))),
              DropdownMenuItem(value: TripType.outstation, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('outstation_trip'))),
            ],
            onChanged: (value) {
              if (value == null) return;
              setState(() {
                _tripType = value;
                if (value == TripType.local) {
                  _tripPlan = TripPlan.oneWay;
                  _returnAt = null;
                  _stops.clear();
                }
              });
              _emit();
            },
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<BookingMode>(
            value: _bookingMode,
            decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('booking_when'), border: const OutlineInputBorder()),
            items: const [
              DropdownMenuItem(value: BookingMode.now, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('book_now'))),
              DropdownMenuItem(value: BookingMode.scheduled, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('schedule'))),
            ],
            onChanged: (value) {
              if (value == null) return;
              setState(() {
                _bookingMode = value;
                if (value == BookingMode.now) _scheduleAt = null;
              });
              _emit();
            },
          ),
          if (_bookingMode == BookingMode.scheduled) ...[
            const SizedBox(height: 8),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.calendar_month_rounded),
              title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('pickup_datetime')),
              subtitle: Text(_format(_scheduleAt)),
              onTap: () async {
                final value = await _pickDateTime(current: _scheduleAt);
                if (value == null) return;
                setState(() => _scheduleAt = value);
                _emit();
              },
            ),
          ],
          if (_tripType == TripType.outstation) ...[
            const SizedBox(height: 8),
            DropdownButtonFormField<TripPlan>(
              value: _tripPlan,
              decoration: InputDecoration(labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('trip_plan'), border: const OutlineInputBorder()),
              items: const [
                DropdownMenuItem(value: TripPlan.oneWay, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('one_way'))),
                DropdownMenuItem(value: TripPlan.roundTrip, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('round_trip'))),
                DropdownMenuItem(value: TripPlan.multiCity, child: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('multi_city'))),
              ],
              onChanged: (value) {
                if (value == null) return;
                setState(() {
                  _tripPlan = value;
                  if (value != TripPlan.roundTrip) _returnAt = null;
                  if (value != TripPlan.multiCity) _stops.clear();
                });
                _emit();
              },
            ),
            if (_tripPlan == TripPlan.roundTrip)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.event_repeat_rounded),
                title: Text(GoVehicleStrings(Localizations.localeOf(context).languageCode).text('return_datetime')),
                subtitle: Text(_format(_returnAt)),
                onTap: () async {
                  final start = _bookingMode == BookingMode.scheduled ? _scheduleAt : DateTime.now();
                  final value = await _pickDateTime(current: _returnAt, notBefore: start);
                  if (value == null) return;
                  setState(() => _returnAt = value);
                  _emit();
                },
              ),
            if (_tripPlan == TripPlan.multiCity) ...[
              const SizedBox(height: 8),
              TextField(
                controller: _stops,
                decoration: const InputDecoration(
                  labelText: GoVehicleStrings(Localizations.localeOf(context).languageCode).text('stops'),
                  hintText: 'उदा. Wardha, Nagpur',
                  border: OutlineInputBorder(),
                ),
                onChanged: (_) => _emit(),
              ),
            ],
          ],
        ]),
      ),
    );
  }
}
