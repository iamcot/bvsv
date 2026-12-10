import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { c, font } from '../theme';
import { Btn, PhotoPlaceholder } from './kit';

/** Chụp ảnh kèm khi chấm. `uri` rỗng = chưa chụp. Không có camera/quyền thì cho dùng ảnh giả lập (chỉ bản dùng thử). */
export function PhotoCapture({
  uri,
  onChange,
  label = 'Chụp ảnh kèm',
  facing = 'back',
}: {
  uri: string | null;
  onChange: (uri: string | null) => void;
  label?: string;
  facing?: 'front' | 'back';
}) {
  const [perm, ask] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [noCam, setNoCam] = useState(false);
  const ref = useRef<CameraView>(null);

  if (uri) {
    return (
      <View style={{ gap: 8 }}>
        {uri !== 'simulated' ? (
          <Image
            source={{ uri }}
            style={{ height: 180, borderRadius: 4, borderWidth: 1, borderColor: c.ok }}
            resizeMode="cover"
          />
        ) : (
          <PhotoPlaceholder taken onToggle={() => onChange(null)} label={label} />
        )}
        <Btn
          variant="ghost"
          label="Chụp lại"
          onPress={() => {
            onChange(null);
            setOpen(true);
          }}
        />
      </View>
    );
  }

  if (open && perm?.granted) {
    return (
      <View style={{ gap: 8 }}>
        <CameraView ref={ref} facing={facing} style={{ height: 260, borderRadius: 4, overflow: 'hidden' }} />
        {err ? <Text style={{ color: c.bad, fontSize: 12 }}>{err}</Text> : null}
        <Btn
          label={busy ? 'Đang chụp…' : 'Chụp'}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            setErr('');
            try {
              const pic = await ref.current?.takePictureAsync({ quality: 0.5 });
              if (pic?.uri) {
                onChange(pic.uri);
                setOpen(false);
              } else setErr('Không chụp được, thử lại.');
            } catch {
              setErr('Không chụp được, thử lại.');
            } finally {
              setBusy(false);
            }
          }}
        />
        <Btn variant="ghost" label="Hủy" onPress={() => setOpen(false)} />
      </View>
    );
  }

  const denied = noCam || (perm && !perm.granted && !perm.canAskAgain);
  return (
    <View style={{ gap: 8 }}>
      <PhotoPlaceholder
        taken={false}
        label={label}
        onToggle={async () => {
          try {
            if (!perm?.granted) {
              const r = await ask();
              if (!r.granted) return setNoCam(true);
            }
            setOpen(true);
          } catch {
            setNoCam(true);
          }
        }}
      />
      {denied ? (
        <>
          <Text style={{ color: c.warn, fontFamily: font.mono, fontSize: 11 }}>
            Chưa cấp quyền camera. Vào Cài đặt để bật, hoặc dùng ảnh giả lập khi thử.
          </Text>
          <Btn variant="ghost" label="Dùng ảnh giả lập" onPress={() => onChange('simulated')} />
        </>
      ) : null}
    </View>
  );
}
