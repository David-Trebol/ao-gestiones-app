import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONT_FAMILY } from '@/constants/theme';
import { MOTION_KEYFRAMES_CSS } from '@/constants/motion';

/**
 * Ajustes globales solo para web: fuente del sistema con suavizado,
 * color de fondo y de selección según el tema, foco visible accesible y
 * desactivación de movimiento si el usuario lo pide.
 */
export default function WebGlobalStyles() {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const id = 'ao-global-styles';
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = `
      :root { color-scheme: ${isDark ? 'dark' : 'light'}; }
      html { background-color: ${colors.background}; }
      body { background-color: transparent; }
      /* Alto = zona visible real. En Safari de iPhone, 100vh mide la pantalla SIN las barras del navegador,
         así que la barra de pestañas y los botones de abajo quedaban debajo de la barra de Safari y no se podían pulsar. */
      html, body, #root { height: 100%; height: 100dvh; }
      body { overscroll-behavior: none; }
      body, input, textarea, button, [dir] { font-family: ${FONT_FAMILY}; }
      body { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
      ::selection { background: ${colors.primarySoftAlt}; }
      input::placeholder, textarea::placeholder { color: ${colors.textTertiary}; opacity: 1; }
      input:focus, textarea:focus { outline: none; }
      input:focus-visible, textarea:focus-visible { outline: none; }
      /* Campo activo en las ventanas: borde azul, como en la entrada y en el editor (si avisa de un error, sigue en rojo) */
      [aria-modal="true"] input:focus:not([aria-invalid="true"]), [aria-modal="true"] textarea:focus:not([aria-invalid="true"]) { border-color: ${colors.primary} !important; }
      [role="button"]:focus-visible, [role="link"]:focus-visible, button:focus-visible, [tabindex]:not(input):not(textarea):focus-visible {
        outline: 2px solid ${colors.primary}; outline-offset: 2px; border-radius: 10px;
      }
      /* Zonas de toque de 44 px alrededor de los botones pequeños (zona(), en constants/theme.ts): detrás del dibujo y sin moverlo */
      [data-zy]::after { content: ''; position: absolute; z-index: -1; top: 0; right: 0; bottom: 0; left: 0; }
      ${Array.from({ length: 12 }, (_, i) => `[data-zy="${i + 1}"]::after { top: -${i + 1}px; bottom: -${i + 1}px; } [data-zx="${i + 1}"]::after { left: -${i + 1}px; right: -${i + 1}px; }`).join(' ')}
      /* Interruptores: se ven de 20 px de alto y se pulsan en 44 */
      input[role="switch"] { top: -12px !important; bottom: auto !important; left: -6px !important; right: auto !important; width: calc(100% + 12px) !important; height: calc(100% + 24px) !important; }
      ${MOTION_KEYFRAMES_CSS}
      /* Respuesta al pulsar: los botones se hunden un poco; filas y tarjetas apenas */
      [role="button"], [role="link"], [role="tab"] { transition: transform .18s cubic-bezier(.2,.8,.2,1), background-color .18s ease, box-shadow .2s ease, opacity .18s ease; }
      [role="button"]:active, [role="tab"]:active { transform: scale(0.96); }
      [role="link"]:active { transform: scale(0.992); }
      ::-webkit-scrollbar { width: 10px; height: 10px; }
      ::-webkit-scrollbar-thumb { background: ${isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)'}; border-radius: 10px; border: 2px solid transparent; background-clip: padding-box; }
      ::-webkit-scrollbar-track { background: transparent; }
      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after { animation-duration: .01ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; transition-delay: 0s !important; scroll-behavior: auto !important; }
      }
    `;
    // Inter para Windows y Android (en iPhone y Mac se usa la letra del sistema y este archivo no llega a descargarse)
    if (!document.getElementById('ao-font-inter')) {
      const pre = document.createElement('link');
      pre.rel = 'preconnect'; pre.href = 'https://fonts.gstatic.com'; pre.crossOrigin = 'anonymous';
      document.head.appendChild(pre);
      const link = document.createElement('link');
      link.id = 'ao-font-inter';
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..800&display=swap';
      document.head.appendChild(link);
    }
    // Idioma de la página (lectores de pantalla y formato de fechas del navegador)
    document.documentElement.lang = 'es';
    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (meta) meta.content = colors.background;
    else {
      const m = document.createElement('meta');
      m.name = 'theme-color';
      m.content = colors.background;
      document.head.appendChild(m);
    }
  }, [colors, isDark]);

  return null;
}
