import { Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../src/store';
import { c, font } from '../src/theme';

function Routes() {
  const { user, ready, mustChangePassword, access } = useStore();
  if (!ready || (user && !mustChangePassword && access === 'loading'))
    return (
      <View style={{ flex: 1, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.ink },
        headerTintColor: c.accent,
        headerTitleStyle: { color: c.text, fontFamily: font.sans, fontSize: 16 },
        contentStyle: { backgroundColor: c.ink },
        headerBackTitle: 'Quay lại',
      }}
    >
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && mustChangePassword}>
        <Stack.Screen
          name="change-password"
          options={{ title: 'Đổi mật khẩu', headerBackVisible: false, gestureEnabled: false }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!!user && !mustChangePassword && access === 'pending'}>
        <Stack.Screen name="pending" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && !mustChangePassword && access === 'ok'}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="checkin" options={{ title: 'Chấm công', presentation: 'modal' }} />
        <Stack.Screen name="scan" options={{ title: 'Quét QR thẻ', presentation: 'modal' }} />
        <Stack.Screen name="remote" options={{ title: 'Chấm hộ từ xa (chốt lẻ)' }} />
        <Stack.Screen name="dispatch" options={{ title: 'Điều động đột xuất' }} />
        <Stack.Screen name="dispatches" options={{ title: 'Lệnh điều động' }} />
        <Stack.Screen name="request" options={{ title: 'Lập đơn giải trình' }} />
        <Stack.Screen name="requests" options={{ title: 'Đơn giải trình của tôi' }} />
        <Stack.Screen name="queue" options={{ title: 'Hàng đợi offline' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="light" />
        <Routes />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
