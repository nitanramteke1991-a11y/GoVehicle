import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';

class RouteServiceException implements Exception {
  const RouteServiceException(this.message);
  final String message;

  @override
  String toString() => message;
}

class RouteResult {
  const RouteResult({
    required this.distanceKm,
    required this.durationMinutes,
    required this.geometry,
  });

  final double distanceKm;
  final double durationMinutes;
  final List<LatLng> geometry;
}

class MapRoutingService {
  MapRoutingService({
    http.Client? client,
    this.timeout = const Duration(seconds: 12),
    this.geocodingBaseUrl = 'https://nominatim.openstreetmap.org/search',
    this.routingBaseUrl = 'https://router.project-osrm.org/route/v1/driving',
  }) : _client = client ?? http.Client();

  final http.Client _client;
  final Duration timeout;
  final String geocodingBaseUrl;
  final String routingBaseUrl;

  Future<LatLng> geocode(String place) async {
    final query = place.trim();
    if (query.isEmpty) {
      throw const RouteServiceException('ठिकाणाचे नाव भरा.');
    }
    try {
      final uri = Uri.parse(geocodingBaseUrl).replace(queryParameters: {
        'q': query,
        'format': 'jsonv2',
        'limit': '1',
        'countrycodes': 'in',
      });
      final response = await _client.get(uri, headers: {
        'User-Agent': 'GoVehicle/2.0 (route search)',
        'Accept': 'application/json',
      }).timeout(timeout);
      if (response.statusCode != 200) {
        throw const RouteServiceException('ठिकाण शोध सेवा सध्या उपलब्ध नाही.');
      }
      final decoded = jsonDecode(response.body);
      if (decoded is! List || decoded.isEmpty || decoded.first is! Map) {
        throw const RouteServiceException('हे ठिकाण सापडले नाही. नाव तपासा.');
      }
      final first = decoded.first as Map;
      final lat = double.tryParse(first['lat'].toString());
      final lon = double.tryParse(first['lon'].toString());
      if (lat == null || lon == null || !lat.isFinite || !lon.isFinite ||
          lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        throw const RouteServiceException('ठिकाणाचे coordinates योग्य नाहीत.');
      }
      return LatLng(lat, lon);
    } on TimeoutException {
      throw const RouteServiceException('ठिकाण शोधण्यास वेळ लागला. पुन्हा प्रयत्न करा.');
    } on FormatException {
      throw const RouteServiceException('ठिकाण शोध सेवेकडून चुकीचा प्रतिसाद मिळाला.');
    }
  }

  Future<RouteResult> getDrivingRoute({
    required LatLng pickup,
    required LatLng drop,
  }) async {
    try {
      final uri = Uri.parse(
        '$routingBaseUrl/${pickup.longitude},${pickup.latitude};${drop.longitude},${drop.latitude}',
      ).replace(queryParameters: {'overview': 'full', 'geometries': 'geojson'});
      final response = await _client.get(uri, headers: {
        'User-Agent': 'GoVehicle/2.0 (route preview)',
        'Accept': 'application/json',
      }).timeout(timeout);
      if (response.statusCode != 200) {
        throw const RouteServiceException('रस्त्याचा मार्ग शोधता आला नाही.');
      }
      final decoded = jsonDecode(response.body);
      if (decoded is! Map || decoded['code'] != 'Ok' ||
          decoded['routes'] is! List || (decoded['routes'] as List).isEmpty) {
        throw const RouteServiceException('या दोन ठिकाणांदरम्यान रस्ता उपलब्ध नाही.');
      }
      final route = (decoded['routes'] as List).first;
      if (route is! Map || route['distance'] is! num || route['duration'] is! num) {
        throw const RouteServiceException('मार्गाचा तपशील अपूर्ण आहे.');
      }
      final meters = (route['distance'] as num).toDouble();
      final seconds = (route['duration'] as num).toDouble();
      final geometry = route['geometry'];
      final coordinates = geometry is Map ? geometry['coordinates'] : null;
      if (!meters.isFinite || meters <= 0 || !seconds.isFinite || seconds <= 0 ||
          geometry is! Map || geometry['type'] != 'LineString' ||
          coordinates is! List || coordinates.length < 2) {
        throw const RouteServiceException('वैध रस्त्याचा मार्ग मिळाला नाही.');
      }
      final points = <LatLng>[];
      for (final coordinate in coordinates) {
        if (coordinate is! List || coordinate.length < 2 ||
            coordinate[0] is! num || coordinate[1] is! num) {
          throw const RouteServiceException('मार्गातील coordinates चुकीचे आहेत.');
        }
        final lon = (coordinate[0] as num).toDouble();
        final lat = (coordinate[1] as num).toDouble();
        if (!lat.isFinite || !lon.isFinite || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          throw const RouteServiceException('मार्गातील coordinates मर्यादेबाहेर आहेत.');
        }
        points.add(LatLng(lat, lon));
      }
      return RouteResult(
        distanceKm: meters / 1000,
        durationMinutes: seconds / 60,
        geometry: List.unmodifiable(points),
      );
    } on TimeoutException {
      throw const RouteServiceException('मार्ग शोधण्यास वेळ लागला. अंतर स्वतः भरू शकता.');
    } on FormatException {
      throw const RouteServiceException('मार्ग सेवा चुकीचा प्रतिसाद देत आहे.');
    }
  }

  void dispose() => _client.close();
}
