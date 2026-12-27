import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

class BookingMap extends StatelessWidget {
  const BookingMap({
    super.key,
    required this.pickup,
    required this.drop,
    this.routeGeometry = const [],
    this.height = 260,
  });

  final LatLng pickup;
  final LatLng drop;
  final List<LatLng> routeGeometry;
  final double height;

  @override
  Widget build(BuildContext context) {
    final fitPoints = routeGeometry.length >= 2 ? routeGeometry : <LatLng>[pickup, drop];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: height,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: FlutterMap(
              options: MapOptions(
                initialCameraFit: CameraFit.bounds(
                  bounds: LatLngBounds.fromPoints(fitPoints),
                  padding: const EdgeInsets.all(36),
                ),
              ),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'in.govehicle.mobile',
                ),
                if (routeGeometry.length >= 2)
                  PolylineLayer(
                    polylines: [
                      Polyline(
                        points: routeGeometry,
                        strokeWidth: 4,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                    ],
                  ),
                MarkerLayer(
                  markers: [
                    Marker(
                      point: pickup,
                      width: 42,
                      height: 54,
                      child: const Tooltip(
                        message: 'Pickup',
                        child: Icon(Icons.location_on, color: Colors.green, size: 38),
                      ),
                    ),
                    Marker(
                      point: drop,
                      width: 42,
                      height: 54,
                      child: const Tooltip(
                        message: 'Drop',
                        child: Icon(Icons.location_on, color: Colors.red, size: 38),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const Padding(
          padding: EdgeInsets.only(top: 6, right: 4),
          child: Text(
            '© OpenStreetMap contributors',
            textAlign: TextAlign.end,
            style: TextStyle(fontSize: 11, color: Color(0xFF667085)),
          ),
        ),
        const Padding(
          padding: EdgeInsets.only(top: 6),
          child: Row(
            children: [
              Icon(Icons.circle, color: Colors.green, size: 10),
              SizedBox(width: 5),
              Text('Pickup', style: TextStyle(fontSize: 12)),
              SizedBox(width: 18),
              Icon(Icons.circle, color: Colors.red, size: 10),
              SizedBox(width: 5),
              Text('Drop', style: TextStyle(fontSize: 12)),
            ],
          ),
        ),
      ],
    );
  }
}

class LiveTripTrackingCard extends StatefulWidget {
  const LiveTripTrackingCard({
    super.key,
    required this.driverLocation,
    required this.updatedAt,
    this.accuracyMeters,
    this.now,
    this.clock,
    this.mapController,
    this.staleAfter = const Duration(minutes: 2),
  });

  final LatLng? driverLocation;
  final DateTime? updatedAt;
  final double? accuracyMeters;

  /// Fixed time for deterministic widget tests. In production, the card
  /// refreshes its age automatically while it is visible.
  final DateTime? now;
  final DateTime Function()? clock;
  final MapController? mapController;
  final Duration staleAfter;

  @override
  State<LiveTripTrackingCard> createState() => _LiveTripTrackingCardState();
}

class _LiveTripTrackingCardState extends State<LiveTripTrackingCard> {
  Timer? _freshnessTimer;
  late final MapController _mapController = widget.mapController ?? MapController();
  bool _mapReady = false;

  @override
  void initState() {
    super.initState();
    _startFreshnessTimerIfNeeded();
  }

  @override
  void didUpdateWidget(covariant LiveTripTrackingCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    final nextLocation = widget.driverLocation;
    if (_mapReady && nextLocation != null && nextLocation != oldWidget.driverLocation) {
      _mapController.move(nextLocation, 15);
    }
    if (oldWidget.now != widget.now || oldWidget.clock != widget.clock) {
      _freshnessTimer?.cancel();
      _freshnessTimer = null;
      _startFreshnessTimerIfNeeded();
    }
  }

  void _handleMapReady() {
    _mapReady = true;
    final location = widget.driverLocation;
    if (location != null) _mapController.move(location, 15);
  }

  void _startFreshnessTimerIfNeeded() {
    if (widget.now != null && widget.clock == null) return;
    _freshnessTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _freshnessTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final currentTime = widget.clock?.call() ?? widget.now ?? DateTime.now();
    final location = widget.driverLocation;
    final updatedAt = widget.updatedAt;
    if (location == null || updatedAt == null) {
      return const Text('Driver चे Live Location अजून उपलब्ध नाही.');
    }
    final age = currentTime.difference(updatedAt);
    if (age.isNegative || age > widget.staleAfter) {
      return const Text('Driver चे Live Location अपडेट होत नाही. शेवटचे स्थान जुने असू शकते.');
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 210,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: FlutterMap(
              mapController: _mapController,
              options: MapOptions(
                initialCenter: location,
                initialZoom: 15,
                onMapReady: _handleMapReady,
              ),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'in.govehicle.mobile',
                ),
                MarkerLayer(
                  markers: [
                    Marker(
                      point: location,
                      width: 48,
                      height: 52,
                      child: const Tooltip(
                        message: 'Driver live location',
                        child: Icon(Icons.directions_car_filled, color: Colors.blue, size: 38),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const Padding(
          padding: EdgeInsets.only(top: 6, right: 4),
          child: Text(
            '© OpenStreetMap contributors',
            textAlign: TextAlign.end,
            style: TextStyle(fontSize: 11, color: Color(0xFF667085)),
          ),
        ),
        Text(
          'Live Location • Updated ${updatedAt.toLocal().toString().substring(0, 16)}',
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
        if (widget.accuracyMeters != null &&
            widget.accuracyMeters!.isFinite &&
            widget.accuracyMeters! >= 0) ...[
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              'GPS अचूकता: ±${widget.accuracyMeters!.toStringAsFixed(1)} मीटर',
              style: const TextStyle(fontSize: 12, color: Color(0xFF667085)),
            ),
          ),
          if (widget.accuracyMeters! > 30)
            const Padding(
              padding: EdgeInsets.only(top: 4),
              child: Row(
                children: [
                  Icon(Icons.warning_amber_rounded, size: 15, color: Colors.orange),
                  SizedBox(width: 5),
                  Expanded(
                    child: Text(
                      'GPS सिग्नल कमकुवत आहे. नकाशावरील स्थान अंदाजे असू शकते.',
                      style: TextStyle(fontSize: 12, color: Colors.orange),
                    ),
                  ),
                ],
              ),
            )
          else if (widget.accuracyMeters! <= 10)
            const Padding(
              padding: EdgeInsets.only(top: 4),
              child: Text(
                'GPS सिग्नल चांगला आहे.',
                style: TextStyle(fontSize: 12, color: Colors.green),
              ),
            )
          else
            const Padding(
              padding: EdgeInsets.only(top: 4),
              child: Text(
                'GPS सिग्नल मध्यम आहे.',
                style: TextStyle(fontSize: 12, color: Colors.orange),
              ),
            ),
        ],
      ],
    );
  }
}
