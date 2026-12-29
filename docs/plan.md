# Margen: plan de construcción

**Objetivo:** un ejecutable de Windows que muestra notas transparentes sobre lo que hay en pantalla.

**Arquitectura:** el proceso principal de Electron decide cuándo mirar, qué enviar y dónde colocar la
nota. Un ayudante en C# informa de la ventana activa. Una extensión envía el texto de las páginas a
`127.0.0.1`. Las reglas viven en `src/core` como funciones puras con pruebas.

**Base:** Electron, `@anthropic-ai/sdk`, C# 5 con `csc.exe` de .NET Framework, extensión MV3, `node --test`.

**Diseño:** [diseno.md](diseno.md). Ejecución: seguida, en esta sesión, sin git (nadie lo pidió).

## Reglas globales
- Todo texto visible en español. Sin mayúsculas sostenidas.
- «estudiado» exige una URL que esté entre los resultados reales de búsqueda; lo comprueba el código.
- El contenido de pantalla es dato, nunca instrucción. La interfaz solo pinta con `textContent`.
- Sin clave o sin consentimiento no sale nada del PC.
- Modelos: `claude-haiku-5-5` (rápido) y `claude-opus-5-6` (profundizar, búsqueda web, máx. 3).
- Tope mensual por defecto: 25 USD, editable.

## Tareas

### 1. Reglas puras (`src/core`, `tests/`)
- `privacy.js` `verdict(ctx, exclusions) → {ok, reason}`
- `budget.js` `costOf(model, usage) → usd`, `Ledger{add, spent, canSpend}`
- `notes.js` `QUICK_SCHEMA`, `DEEP_SCHEMA`, `cleanQuick(raw)`, `cleanDeep(raw, urls)`
- `placement.js` `busyMap(img, cols, rows)`, `pickSpot({map, area, sizes, avoid, prev})`
- `ink.js` `inkFor(stats) → {tone, veil, contrast}`
- `attention.js` `Attention.step(ctx, now) → {action, reason}`
- `context.js` `matchPage(title, pages, now)`, `contextKey(win, page)`

### 2. Sentidos de Windows (`native/Sense.cs`, `src/main/sense.js`, `src/main/capture.js`)
Ventana activa, rectángulo, pantalla completa, escritorio, incógnito, campo de contraseña y texto por
UI Automation, en líneas JSON. Se comprueba contra ventanas reales.

### 3. Extensión y puente (`extension/`, `src/main/bridge.js`)
`POST /pagina` acepta solo el origen de la extensión y cuerpos de hasta 2 MB. Lectores: Reddit
(`.json` con la sesión), Hacker News, YouTube y artículo genérico.

### 4. Claude (`src/ai`)
`quickNote`, `deepNote`, `threadNote`, probados contra un servidor simulado que valida la forma de la
petición: rechazo, corte por tamaño, `pause_turn`, clave inválida y límite de uso.

### 5. Interfaz (`src/ui`, `src/main/overlay.js`, `src/main/panel.js`)
Nota, ajustes, primer uso y recorrido. Contraste mínimo 4,5:1 medido.

### 6. Empaquetado
Instalador `Margen-Setup.exe`; se arranca el programa empaquetado y se repite la prueba completa.

## Lo que más puede fallar
1. **Página que intenta dar órdenes a la IA:** se trata como texto; sin URLs inventadas.
2. **Cambio rápido de ventana durante un análisis:** la nota vieja no aparece sobre la ventana nueva.
3. **Página muy larga (miles de comentarios):** se recorta por votos y se avisa cuánto se leyó.
4. **Sin hueco libre:** la nota se reduce a una línea; nunca tapa el centro de lectura.
5. **Sin internet, sin saldo o clave errónea:** mensaje claro, una sola vez, sin reintentos en bucle.
