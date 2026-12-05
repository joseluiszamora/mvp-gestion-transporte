typedef SyncJson = Map<String, dynamic>;

abstract interface class SyncApiClient {
  Future<SyncJson> registerDevice(String accessToken, String installationId);
  Future<SyncJson> pull(String accessToken, String? cursor);
  Future<SyncJson> push(String accessToken, List<SyncJson> operations);
}
