import { Tabs } from 'expo-router';
import { Bell, ClipboardList, Search, User } from 'lucide-react-native';
import { useStore } from '../../src/store';
import { c, font } from '../../src/theme';

export default function TabsLayout() {
  const { alerts } = useStore();
  const open = alerts.filter((a) => a.status === 'open').length;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textMute,
        tabBarStyle: { backgroundColor: c.ink2, borderTopColor: c.border },
        tabBarLabelStyle: { fontFamily: font.mono, fontSize: 10, letterSpacing: 0.5 },
        sceneStyle: { backgroundColor: c.ink },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Ca', tabBarIcon: ({ color }) => <ClipboardList color={color} size={22} /> }}
      />
      <Tabs.Screen
        name="find"
        options={{ title: 'Tìm người', tabBarIcon: ({ color }) => <Search color={color} size={22} /> }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Cảnh báo',
          tabBarBadge: open > 0 ? open : undefined,
          tabBarBadgeStyle: { backgroundColor: c.bad, color: '#fff' },
          tabBarIcon: ({ color }) => <Bell color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{ title: 'Tôi', tabBarIcon: ({ color }) => <User color={color} size={22} /> }}
      />
    </Tabs>
  );
}
