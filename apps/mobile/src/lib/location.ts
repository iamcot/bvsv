import * as Location from 'expo-location';

export type Fix = { lat: number; lng: number; accuracyM: number | null; mocked: boolean };

/** Vị trí hiện tại để server kiểm geofence. Trả null nếu không có quyền/không lấy được. */
export async function currentFix(timeoutMs = 8000): Promise<Fix | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
    ]);
    if (!pos) return null;
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: pos.coords.accuracy ?? null,
      mocked: (pos as { mocked?: boolean }).mocked === true,
    };
  } catch {
    return null;
  }
}
