import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:govehicle_mobile/map_routing_service.dart';
import 'package:latlong2/latlong.dart';

void main() {
  test('geocodes an Indian place into validated latitude and longitude', () async {
    late Uri requested;
    final service = MapRoutingService(client: MockClient((request) async {
      requested = request.url;
      return http.Response(jsonEncode([
        {'lat': '19.6615', 'lon': '79.7292', 'display_name': 'Gondpipari, Maharashtra'}
      ]), 200);
    }));
    final point = await service.geocodePlace('Gondpipari, Maharashtra');
    expect(point, const LatLng(19.6615, 79.7292));
    expect(requested.queryParameters['countrycodes'], 'in');
    expect(requested.queryParameters['format'], 'jsonv2');
  });

  test('rejects an unresolved place instead of inventing coordinates', () async {
    final service = MapRoutingService(client: MockClient((_) async => http.Response('[]', 200)));
    await expectLater(service.geocodePlace('Unknown place'), throwsA(isA<MapServiceException>()));
  });

  test('parses OSRM road distance, ETA and route geometry', () async {
    final service = MapRoutingService(client: MockClient((request) async {
      expect(request.url.path, contains('79.7292,19.6615;79.8,19.7'));
      return http.Response(jsonEncode({
        'code': 'Ok',
        'routes': [{
          'distance': 12345.6, 'duration': 1200,
          'geometry': {'type': 'LineString', 'coordinates': [[79.7292, 19.6615], [79.8, 19.7]]}
        }]
      }), 200);
    }));
    final route = await service.getDrivingRoute(
      pickup: const LatLng(19.6615, 79.7292), drop: const LatLng(19.7, 79.8),
    );
    expect(route.distanceKm, 12.35);
    expect(route.durationMinutes, 20);
    expect(route.points, [const LatLng(19.6615, 79.7292), const LatLng(19.7, 79.8)]);
  });

  test('rejects an empty OSRM route', () async {
    final service = MapRoutingService(client: MockClient((_) async => http.Response(
      jsonEncode({'code': 'NoRoute', 'routes': []}), 200,
    )));
    await expectLater(
      service.getDrivingRoute(pickup: const LatLng(19, 79), drop: const LatLng(20, 80)),
      throwsA(isA<MapServiceException>()),
    );
  });
  test('requests a road route through every supplied multi-city stop', () async {
    late Uri requested;
    final service = MapRoutingService(client: MockClient((request) async {
      requested = request.url;
      return http.Response(jsonEncode({
        'code': 'Ok',
        'routes': [{
          'distance': 24000, 'duration': 2400,
          'geometry': {'type': 'LineString', 'coordinates': [
            [79.7, 19.6], [79.8, 19.7], [79.9, 19.8]
          ]}
        }]
      }), 200);
    }));
    await service.getDrivingRoute(
      pickup: const LatLng(19.6, 79.7),
      stops: const [LatLng(19.7, 79.8)],
      drop: const LatLng(19.8, 79.9),
    );
    expect(requested.path, contains('79.7,19.6;79.8,19.7;79.9,19.8'));
  });

}
