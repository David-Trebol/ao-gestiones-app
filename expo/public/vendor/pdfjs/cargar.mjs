// PDF.js 6.5.438 (pdfjs-dist, versión «legacy», que funciona también en navegadores algo antiguos).
// Desde la versión 4 PDF.js es un módulo: este archivo lo importa y lo deja en window.pdfjsLib,
// como hacía la 3 con un <script> normal. Lo carga utils/docread/read.web.ts (getPdfJs).
import * as pdfjsLib from './pdf.min.mjs';

window.pdfjsLib = pdfjsLib;
