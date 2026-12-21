import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { View, ActivityIndicator, StyleSheet, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { DataProvider } from "@/contexts/DataContext";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ThemeProvider, useTheme } from "@/contexts/ThemeContext";
import ErrorBoundary from "@/components/ErrorBoundary";
import LoginScreen from "@/app/login";
import ResetPasswordScreen from "@/components/ResetPasswordScreen";
import WebAlertHost from "@/components/WebAlertHost";
import ToastHost from "@/components/Toast";
import Button from "@/components/Button";
import WebGlobalStyles from "@/components/WebGlobalStyles";
import { pilaOptions } from "@/constants/navigation";
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from "@react-navigation/native";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30_000,
    },
    mutations: {
      retry: 1,
    },
  },
});

function AuthGate() {
  const { isAuthenticated, authLoading, codigoPendiente, passwordRecovery, profileError, profileChecking, retryProfile, logout } = useAuth();
  const { colors } = useTheme();

  if (authLoading) {
    return (
      <View style={[authStyles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[authStyles.loadingText, { color: colors.textSecondary }]}>Cargando…</Text>
      </View>
    );
  }

  // Primero el código del móvil, también al llegar desde el correo de «contraseña olvidada»: sin él no se puede cambiar
  if (codigoPendiente) {
    return <LoginScreen />;
  }

  if (passwordRecovery) {
    return <ResetPasswordScreen />;
  }

  // No se pudo leer la cuenta (sin conexión): la sesión sigue abierta y se puede reintentar
  if (profileError) {
    return (
      <View style={[authStyles.loading, { backgroundColor: colors.background, padding: 24 }]} testID="profile-error">
        <Text style={[authStyles.loadingText, { color: colors.text, fontWeight: "700", fontSize: 17 }]}>No se pudo comprobar tu cuenta</Text>
        <Text style={[authStyles.loadingText, { color: colors.textSecondary, textAlign: "center", maxWidth: 380 }]}>
          Comprueba la conexión a internet e inténtalo de nuevo. Tu sesión sigue abierta.
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginTop: 12 }}>
          <Button label={profileChecking ? "Comprobando…" : "Reintentar"} variant="primary" busy={profileChecking} onPress={retryProfile} testID="profile-retry" />
          <Button label="Cerrar sesión" onPress={() => void logout()} />
        </View>
      </View>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return <RootLayoutNav />;
}

function RootLayoutNav() {
  const { colors, isDark } = useTheme();
  // Tema de la navegación con los colores de la app (el de por defecto pinta un gris claro fijo detrás de las pantallas)
  const navTheme = React.useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: colors.background, card: colors.headerBackground, text: colors.text, border: colors.divider, primary: colors.primary },
    };
  }, [colors, isDark]);

  return (
    <NavThemeProvider value={navTheme}>
      <Stack screenOptions={pilaOptions(colors)}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" />
      </Stack>
    </NavThemeProvider>
  );
}

const authStyles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '500' as const,
  },
});

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <ErrorBoundary fallbackTitle="Error en la aplicación">
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <ThemeProvider>
            <AuthProvider>
              <DataProvider>
                <ErrorBoundary fallbackTitle="Error de contenido">
                  <AuthGate />
                </ErrorBoundary>
                <ToastHost />
                <WebAlertHost />
                <WebGlobalStyles />
              </DataProvider>
            </AuthProvider>
          </ThemeProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
