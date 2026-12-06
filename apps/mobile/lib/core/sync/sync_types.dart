import 'dart:typed_data';

typedef SyncJson = Map<String, dynamic>;

abstract interface class SyncApiClient {
  Future<SyncJson> registerDevice(String accessToken, String installationId);
  Future<SyncJson> pull(String accessToken, String? cursor);
  Future<SyncJson> push(String accessToken, List<SyncJson> operations);
  Future<SyncJson> uploadMovementAttachment({
    required String accessToken,
    required String movementId,
    required String attachmentId,
    required String mime,
    required Uint8List bytes,
  });
}
