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
    final route = routeGeometry.length >= 2
        ? routeGeometry
        : <LatLng>[pickup, drop];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: height,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: FlutterMap(
              options: MapOptions(
                initialCenter: pickup,
                initialZoom: 9,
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
      ],
    );
  }
}
