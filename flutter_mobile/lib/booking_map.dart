import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

class BookingMap extends StatelessWidget {
  const BookingMap({
    super.key,
    required this.pickup,
    required this.drop,
    this.routePoints = const [],
    this.showTiles = true,
  });

  final LatLng pickup;
  final LatLng drop;
  final List<LatLng> routePoints;
  final bool showTiles;

  @override
  Widget build(BuildContext context) {
    final center = LatLng(
      (pickup.latitude + drop.latitude) / 2,
      (pickup.longitude + drop.longitude) / 2,
    );
    return Stack(children: [
      FlutterMap(
        options: MapOptions(initialCenter: center, initialZoom: 11),
        children: [
          if (showTiles)
            TileLayer(
              urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              userAgentPackageName: 'in.govehicle.customer',
            ),
          if (routePoints.length > 1)
            PolylineLayer(polylines: [
              Polyline(points: routePoints, strokeWidth: 4, color: Theme.of(context).colorScheme.primary),
            ]),
          MarkerLayer(markers: [
            Marker(point: pickup, width: 36, height: 36,
              child: const Icon(Icons.trip_origin, color: Colors.green, size: 30)),
            Marker(point: drop, width: 36, height: 36,
              child: const Icon(Icons.location_on, color: Colors.red, size: 34)),
          ]),
        ],
      ),
      const Positioned(
        right: 6, bottom: 6,
        child: DecoratedBox(
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.all(Radius.circular(4))),
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: 6, vertical: 3),
            child: Text('© OpenStreetMap contributors', style: TextStyle(fontSize: 10, color: Colors.black87)),
          ),
        ),
      ),
    ]);
  }
}
