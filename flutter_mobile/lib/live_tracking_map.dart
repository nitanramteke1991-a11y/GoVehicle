import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

class LiveTrackingMap extends StatelessWidget {
  const LiveTrackingMap({super.key, required this.driverLocation, this.showTiles = true});

  final LatLng driverLocation;
  final bool showTiles;

  @override
  Widget build(BuildContext context) => Stack(children: [
    FlutterMap(
      options: MapOptions(initialCenter: driverLocation, initialZoom: 15),
      children: [
        if (showTiles)
          TileLayer(
            urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            userAgentPackageName: 'in.govehicle.customer',
          ),
        MarkerLayer(markers: [
          Marker(
            point: driverLocation,
            width: 48,
            height: 48,
            child: const DecoratedBox(
              decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle),
              child: Padding(
                padding: EdgeInsets.all(5),
                child: DecoratedBox(
                  decoration: BoxDecoration(color: Color(0xFF155EEF), shape: BoxShape.circle),
                  child: Icon(Icons.directions_car_rounded, color: Colors.white, size: 25),
                ),
              ),
            ),
          ),
        ]),
      ],
    ),
    const Positioned(
      right: 6,
      bottom: 6,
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
