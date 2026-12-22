import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, usePathname } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { applyLanguage, useT } from '@/lib/i18n';
import { startSession } from '@/lib/session';
import { loadLocal, useApp } from '@/lib/store';
import { useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
// Layout direction is controlled per language with the `direction` style below,
// so the native side never flips on its own.
I18nManager.allowRTL(false);
I18nManager.forceRTL(false);

// Show group activity as a banner even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

function openFromNotification(res: Notifications.NotificationResponse | null) {
  const { tripId, expenseId } = res?.notification.request.content.data ?? {};
  if (typeof tripId !== 'string' || !tripId) return;
  router.push(`/group/${tripId}`);
  if (typeof expenseId === 'string' && expenseId) router.push(`/group/${tripId}/e/${expenseId}`);
}

function Shell() {
  const ready = useApp((s) => s.ready);
  const { c, dark } = useTheme();
  const pathname = usePathname();
  const { rtl } = useT();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    Notifications.getLastNotificationResponseAsync()
      .then(openFromNotification)
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    return () => sub.remove();
  }, [ready]);

  const navTheme = dark
    ? { ...DarkTheme, colors: { ...DarkTheme.colors, background: c.bg, card: c.bg, primary: c.primary, text: c.text, border: c.line } }
    : { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: c.bg, card: c.bg, primary: c.primary, text: c.text, border: c.line } };

  if (!ready) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  // Onboarding is always drawn light (see welcome.tsx), so its status bar stays dark.
  const lightBar = dark && !pathname.startsWith('/welcome');
  return (
    <ThemeProvider value={navTheme}>
      <View style={{ flex: 1, backgroundColor: c.bg, direction: rtl ? 'rtl' : 'ltr' }}>
        <StatusBar style={lightBar ? 'light' : 'dark'} />
        {/* Native, gesture-driven transitions: iOS uses the system push spring and swipe-back from anywhere
            on the screen; Android gets the same slide instead of its default fade. */}
        <Stack
          screenOptions={{
            headerShown: false,
            // iOS reads the status bar per screen (view-controller based), so set it here too.
            statusBarStyle: dark ? 'light' : 'dark',
            contentStyle: { backgroundColor: c.bg },
            animation: Platform.OS === 'android' ? 'ios_from_right' : 'default',
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
            animationMatchesGesture: true,
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
          <Stack.Screen name="group/[id]/index" />
          <Stack.Screen name="new-group" options={{ presentation: 'modal' }} />
          <Stack.Screen name="join/index" options={{ presentation: 'modal' }} />
          <Stack.Screen name="join/[code]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="account" options={{ presentation: 'modal' }} />
          <Stack.Screen name="group/[id]/expense" options={{ presentation: 'modal' }} />
          <Stack.Screen name="group/[id]/receipt" options={{ presentation: 'modal', gestureEnabled: false }} />
          <Stack.Screen name="group/[id]/settle" options={{ presentation: 'modal' }} />
          <Stack.Screen name="group/[id]/invite" options={{ presentation: 'modal' }} />
          <Stack.Screen name="group/[id]/members" />
          <Stack.Screen name="group/[id]/edit" />
          <Stack.Screen name="group/[id]/e/[eid]" />
        </Stack>
      </View>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    loadLocal().then(() => {
      applyLanguage();
      setLoaded(true);
      startSession();
    });
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>{loaded ? <Shell /> : null}</SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
