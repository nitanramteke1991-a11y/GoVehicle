import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:latlong2/latlong.dart';

import 'package:govehicle_mobile/map_routing_service.dart';

void main() {
  test('geocodes an Indian place into validated coordinates', () async {
    final service = MapRoutingService(
      client: MockClient((request) async {
        expect(request.url.host, 'nominatim.openstreetmap.org');
        expect(request.url.queryParameters['countrycodes'], 'in');
        return http.Response(jsonEncode([
          {'lat': '19.9876', 'lon': '79.1234', 'display_name': 'Gondpipari, Maharashtra'}
        ]), 200);
      }),
    );

    final point = await service.geocode('Gondpipari');
    expect(point.latitude, closeTo(19.9876, 0.00001));
    expect(point.longitude, closeTo(79.1234, 0.00001));
  });

  test('rejects malformed or out-of-range geocoding coordinates', () async {
    final service = MapRoutingService(
      client: MockClient((_) async => http.Response(
        jsonEncode([{'lat': '999', 'lon': '79.1'}]), 200,
      )),
    );
    await expectLater(service.geocode('Nowhere'), throwsA(isA<RouteServiceException>()));
  });

  test('parses OSRM road distance, duration and ordered route geometry', () async {
    final service = MapRoutingService(
      client: MockClient((request) async {
        expect(request.url.host, 'router.project-osrm.org');
        return http.Response(jsonEncode({
          'code': 'Ok',
          'routes': [{
            'distance': 12500,
            'duration': 1200,
            'geometry': {
              'type': 'LineString',
              'coordinates': [[79.1, 19.9], [79.2, 20.0], [79.3, 20.1]]
            }
          }]
        }), 200);
      }),
    );

    final route = await service.getDrivingRoute(
      pickup: const LatLng(19.9, 79.1),
      drop: const LatLng(20.1, 79.3),
    );
    expect(route.distanceKm, 12.5);
    expect(route.durationMinutes, 20);
    expect(route.geometry, [
      const LatLng(19.9, 79.1),
      const LatLng(20.0, 79.2),
      const LatLng(20.1, 79.3),
    ]);
  });

  test('rejects zero-length or malformed OSRM routes', () async {
    final service = MapRoutingService(
      client: MockClient((_) async => http.Response(jsonEncode({
        'code': 'Ok',
        'routes': [{
          'distance': 0,
          'duration': 0,
          'geometry': {'type': 'LineString', 'coordinates': [[79.1, 19.9]]}
        }]
      }), 200)),
    );
    await expectLater(
      service.getDrivingRoute(
        pickup: const LatLng(19.9, 79.1),
        drop: const LatLng(19.9, 79.1),
      ),
      throwsA(isA<RouteServiceException>()),
    );
  });
}
