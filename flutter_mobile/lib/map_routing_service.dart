import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';

class MapServiceException implements Exception {
  const MapServiceException(this.message);
  final String message;
  @override
  String toString() => message;
}

class RouteResult {
  const RouteResult({required this.distanceKm, required this.durationMinutes, required this.points});
  final double distanceKm;
  final int durationMinutes;
  final List<LatLng> points;
}

class MapRoutingService {
  MapRoutingService({
    http.Client? client,
    this.nominatimEndpoint = 'https://nominatim.openstreetmap.org/search',
    this.routingEndpoint = 'https://router.project-osrm.org/route/v1/driving',
    this.userAgent = 'GoVehicle/2.0 (+https://govehicle.netlify.app)',
  }) : _client = client ?? http.Client();

  final http.Client _client;
  final String nominatimEndpoint;
  final String routingEndpoint;
  final String userAgent;
  DateTime? _lastNominatimRequestAt;

  Future<void> _respectNominatimRateLimit() async {
    final last = _lastNominatimRequestAt;
    if (last != null) {
      final elapsed = DateTime.now().difference(last);
      if (elapsed < const Duration(seconds: 1)) {
        await Future<void>.delayed(const Duration(seconds: 1) - elapsed);
      }
    }
    _lastNominatimRequestAt = DateTime.now();
  }

  Future<LatLng> geocodePlace(String place) async {
    final query = place.trim();
    if (query.isEmpty) throw const MapServiceException('ठिकाणाचे नाव भरा.');
    await _respectNominatimRateLimit();
    final uri = Uri.parse(nominatimEndpoint).replace(queryParameters: {
      'q': query, 'format': 'jsonv2', 'limit': '1', 'countrycodes': 'in',
    });
    final response = await _client.get(uri, headers: {'User-Agent': userAgent, 'Accept': 'application/json'});
    if (response.statusCode != 200) {
      throw const MapServiceException('ठिकाण शोध सेवा सध्या उपलब्ध नाही.');
    }
    final decoded = jsonDecode(response.body);
    if (decoded is! List || decoded.isEmpty || decoded.first is! Map) {
      throw MapServiceException('नकाशावर ठिकाण सापडले नाही: $query');
    }
    final first = decoded.first as Map;
    final latitude = double.tryParse('${first['lat']}');
    final longitude = double.tryParse('${first['lon']}');
    if (latitude == null || longitude == null || !latitude.isFinite || !longitude.isFinite ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw const MapServiceException('नकाशाकडून चुकीचे लोकेशन मिळाले.');
    }
    return LatLng(latitude, longitude);
  }

  Future<RouteResult> getDrivingRoute({required LatLng pickup, required LatLng drop, List<LatLng> stops = const []}) async {
    final waypoints = [pickup, ...stops, drop];
    final coordinates = waypoints.map((point) => '${point.longitude},${point.latitude}').join(';');
    final uri = Uri.parse('$routingEndpoint/$coordinates').replace(queryParameters: {
      'overview': 'full', 'geometries': 'geojson',
    });
    final response = await _client.get(uri, headers: {'User-Agent': userAgent, 'Accept': 'application/json'});
    if (response.statusCode != 200) {
      throw const MapServiceException('रस्त्याचा मार्ग सध्या उपलब्ध नाही.');
    }
    final decoded = jsonDecode(response.body);
    if (decoded is! Map || decoded['code'] != 'Ok' ||
        decoded['routes'] is! List || (decoded['routes'] as List).isEmpty) {
      throw const MapServiceException('या दोन ठिकाणांदरम्यान रस्ता सापडला नाही.');
    }
    final route = (decoded['routes'] as List).first;
    if (route is! Map || route['distance'] is! num || route['duration'] is! num) {
      throw const MapServiceException('रूट सेवेकडून अपूर्ण माहिती मिळाली.');
    }
    final distanceMeters = (route['distance'] as num).toDouble();
    final durationSeconds = (route['duration'] as num).toDouble();
    final geometry = route['geometry'];
    final coordinatesList = geometry is Map ? geometry['coordinates'] : null;
    if (!distanceMeters.isFinite || distanceMeters <= 0 || !durationSeconds.isFinite ||
        durationSeconds < 0 || coordinatesList is! List || coordinatesList.length < 2) {
      throw const MapServiceException('रूट सेवेकडून चुकीचा मार्ग मिळाला.');
    }
    final points = <LatLng>[];
    for (final coordinate in coordinatesList) {
      if (coordinate is! List || coordinate.length < 2 ||
          coordinate[0] is! num || coordinate[1] is! num) {
        throw const MapServiceException('रूटमध्ये चुकीचे नकाशा निर्देशांक आहेत.');
      }
      final longitude = (coordinate[0] as num).toDouble();
      final latitude = (coordinate[1] as num).toDouble();
      if (!longitude.isFinite || !latitude.isFinite || longitude < -180 ||
          longitude > 180 || latitude < -90 || latitude > 90) {
        throw const MapServiceException('रूटमध्ये चुकीचे नकाशा निर्देशांक आहेत.');
      }
      points.add(LatLng(latitude, longitude));
    }
    return RouteResult(
      distanceKm: double.parse((distanceMeters / 1000).toStringAsFixed(2)),
      durationMinutes: (durationSeconds / 60).ceil(),
      points: List.unmodifiable(points),
    );
  }

  void close() => _client.close();
}
