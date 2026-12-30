# Steam Highlights · AeroPreview 0.4.11

## Biblioteca y recorte

El historial completo se filtra y desplaza debajo de la última sesión. El enlace al pie abre Exportados. En la revisión, el banderín señala el evento elegido. Haz clic en la franja superior para elegir un punto manual.

La barra inferior muestra hasta 60 segundos continuos de la grabación. Arrastra cualquiera de los dos extremos o escribe segundos enteros. El tramo celeste es el que se reproduce y se exporta. En los bordes se respeta la fracción de segundo disponible. Las secuencias de 60 segundos o más se recortan a partir del primer evento.

## Acciones de los clips

Abre **…** en el pie de una tarjeta para compartir, mostrar su ubicación o mover el MP4 a la papelera con confirmación. Al marcar varios clips, usa la barra de selección. El Explorador se abre una vez por carpeta. Puedes marcar hasta 100 clips por operación. Desactiva **Desplazamiento infinito** para cargar manualmente más tarjetas.

**Compartir** permite elegir LAN o una red social. Para YouTube, TikTok, Instagram, Facebook y X se abren el sitio y las carpetas correspondientes. Adjunta los MP4 y completa la publicación desde tu cuenta. El enlace LAN se mantiene privado.

## Compartir MP4 por red local

En **Exportados**, selecciona de 1 a 100 clips y pulsa **Compartir** y luego **Compartir por LAN**. Si aparecen varias conexiones, elige la IPv4 de la red privada que comparte el PC con el celular. El PC puede estar conectado por cable.

1. Escanea el QR con el celular o usa **Copiar enlace** y abre la dirección completa en su navegador. El puerto y el enlace cambian con cada sesión.
2. Pulsa **Solicitar acceso**. Compara los seis dígitos en ambos equipos y pulsa **Permitir** en el PC solo si coinciden. Si no reconoces el dispositivo, pulsa **Rechazar**.
3. Reproduce los clips o usa **Descargar MP4** en cada uno. La reproducción depende del códec que admita el navegador. La descarga conserva el archivo original.
4. Mantén abierto el diálogo hasta que termine la descarga. **Dejar de compartir**, cerrar el diálogo o cerrar la aplicación corta las transferencias. El enlace caduca tras 10 minutos de inactividad.

Usa una red de confianza. El tráfico HTTP viaja sin cifrar. El servidor escucha únicamente en la interfaz elegida y acepta un navegador autorizado de la misma subred. El QR se genera localmente. Solo se ofrecen los MP4 seleccionados, incluidos sus nombres de archivo.

Si el enlace no abre, comprueba que el PC y el celular estén en la misma subred, que el Wi-Fi no aísle a los dispositivos y que Windows permita la conexión de Electron en la red privada. Evita redes de invitados y adaptadores VPN. No necesitas redirigir puertos del router.

## Ejecutar en Windows

Cierra Electron y abre PowerShell en la raíz del repositorio. Las pruebas y la CLI requieren FFmpeg y FFprobe en PATH. La interfaz en Windows x64 ofrece descargarlos si faltan. Consulta la [guía de Windows](../../docs/windows-portable.md).

    npm.cmd ci
    npm.cmd run build
    if (!(Test-Path '.\dist\services\BatchExportService.js')) { throw 'Falta compilar el backend de lotes de develop.' }
    Get-Command ffmpeg, ffprobe
    node --test "AeroPreview/aero/*.test.*"
    npm.cmd run ui

Vuelve a compilar con `npm.cmd run build` tras actualizar esta rama. Electron utiliza los servicios de `dist` y `src/proto/gamerecording.proto`.

## Caché de miniaturas

La portada principal conserva la imagen original. Las tarjetas próximas al área visible piden miniaturas de hasta 480 px de ancho. Los avatares se reducen a un máximo de 128 px de ancho. Se mantiene la proporción de cada imagen.

Para los MP4 exportados, el backend usa FFprobe y FFmpeg para extraer el fotograma central a un máximo de 480 px de ancho. Si la extracción falla se mantiene la ilustración del juego. Los recortes del editor siguen leyendo los fragmentos DASH.

`ThumbnailCacheService` guarda los derivados en `%LOCALAPPDATA%\steam_highlight_extractor\cache\thumbnails\v1`. La primera carga genera los archivos necesarios. Las siguientes reutilizan las entradas válidas. Los PNG están incluidos en archivos binarios con información de versión e integridad. Si se elimina un MP4, su miniatura puede permanecer en disco. Para vaciar la caché de miniaturas, cierra la app y elimina solo esa carpeta de derivados. La biblioteca la reconstruye cuando se necesita.

## Comparar el consumo de las portadas

Después de compilar, ejecuta uno de estos comandos en la raíz del repositorio. En Linux usa `npm` en lugar de `npm.cmd`.

- `npm.cmd run ui:steam` usa el arte local del catálogo de Steam. Si falta una portada se muestra la ilustración de respaldo. El reproductor, las vistas previas de eventos y las miniaturas de clips siguen activos.
- `npm.cmd run ui` abre la interfaz con portadas dinámicas por defecto. Si definiste `STEAM_HIGHLIGHTS_COVER` en la consola, respeta su valor. Usa `fixed` para un único fotograma por portada o `steam` para el arte del catálogo.

El comando `ui:steam` tiene prioridad sobre esa variable y solo afecta a esa ejecución. Ambos comandos abren Electron. El comando `npm.cmd run dev` sigue ejecutando la CLI del proyecto.

Para comparar los modos, cierra la aplicación entre pruebas y repite la misma secuencia de juegos, actualizaciones y reproducción.

## Exportación en segundo plano

1. Abre una sesión. Pulsa una fila para revisar su recorte. Sin casillas marcadas, Exportar este clip usa el evento visible o el punto manual elegido en la línea de tiempo.
2. Marca casillas para elegir los clips. Con una marca se exporta ese clip aunque estés revisando otra fila. Con dos o más, Exportar todos los clips genera un archivo por selección.
3. El icono de cámara tachada junto al título muestra los eventos sin grabación. Sus casillas están deshabilitadas. El filtro de tipo conserva la selección. El contador incluye las filas ocultas. Deseleccionar todos también las desmarca.
4. Comprueba los intervalos y la duración en la confirmación. La cabecera muestra el clip en curso y el total. La parte fija de la barra indica cuántos clips se han procesado. El brillo señala actividad incluso al exportar un único archivo. Puedes navegar y revisar otras sesiones durante el guardado. Si alguno falla, queda marcado para reintentar cuando sigues en el mismo editor sin modificar la selección. Al salir o actualizar la biblioteca se limpia la selección.
5. Los lotes de eventos de Steam usan nombres estables por evento. Para guardar unos márgenes nuevos cuando ya existe ese MP4, exporta solo ese clip. La exportación individual escribe una copia con nombre único.

En aero/library.mjs, saveMany valida los recortes y envía la sesión confirmada a un hilo de trabajo temporal. Allí se vuelven a comprobar los fragmentos y se convierten los identificadores internos a los originales. El hilo agrupa los eventos por sus ajustes Antes y Después y llama a BatchExportService.exportBatch en serie. Las rachas, multikills, entradas con identificadores ambiguos o no numéricos y archivos con BOM que requieren el lector alternativo pasan por exportHighlight, también en serie y con nombres únicos. Estos recortes pueden generar copias si se exportan nuevamente. Los puntos manuales se exportan individualmente.

La ruta de salida sigue siendo Vídeos / Steam Highlights / cuenta / juego. La vista previa DASH se mantiene independiente de la exportación. Puedes ejecutar las pruebas con el comando de instalación anterior. Usan una carpeta temporal y medios sintéticos.

## Cambios en la versión 0.4.5

- La portada muestra automáticamente hasta cuatro fotogramas de la última sesión grabada. Cambia cada nueve segundos si hay más de uno. Si el sistema pide reducir el movimiento, se conserva el primero. Se mantienen Revisar sesión y Detalles.
- La imagen se obtiene hasta 1920 píxeles de ancho, limitada por la fuente. Los clips visibles muestran su punto medio. En el editor se espera 240 ms tras elegir un evento para evitar leer todos los puntos al desplazarse. Si el video falla queda la imagen del juego o la ilustración integrada.
- En el historial abre el embudo para combinar estados, orden y fecha local. El intervalo incluye ambos días. Restablecer recupera los valores iniciales. Aplica los cambios para confirmarlos.
- La pestaña Usuarios conserva una entrada por cuenta. Los alias proceden de config/loginusers.vdf o de userdata/<cuenta>/config/localconfig.vdf. Los avatares se buscan en config/avatarcache. Si Steam no tiene estos datos locales, se usa Jugador A, B, etc. y el icono predeterminado. Cuando la ventana recupera el foco se actualizan los perfiles. También puedes usar Actualizar biblioteca. No se consulta ningún servicio remoto.
- En Windows puedes arrastrar la aplicación desde el espacio libre del encabezado. Los tres botones superiores minimizan, maximizan o restauran y cierran la ventana. Se conserva la protección de las exportaciones en curso.
- Para volver a la versión anterior, cierra Electron y recupera la carpeta AeroPreview que respaldaste.

## Vista previa DASH local

En 0.4.3, Play llamaba a renderPreview y exportHighlight para crear evento.mp4. El backend usaba libx264 y AAC para obtener el corte exacto. Al ajustar los márgenes, se repetía la conversión. Ahora FFmpeg y FFprobe quedan para la exportación y las pruebas que fabrican medios.

- aero/library.mjs reutiliza RecordingCatalogService, la sincronización y buildClipWindow. El editor y la exportación comparten la decisión del intervalo. Al exportar se revisa otra vez el catálogo.
- aero/dash.mjs convierte la ventana del medio en una lista de archivos autorizados. En cada pista el primer número se calcula como startNumber + floor(offsetInPeriodMs / segmentDurationMs). El último es exclusivo antes de redondear. Una purga o un hueco puede obligar a actualizar la biblioteca.
- aero/main.cjs y aero/preload.cjs transportan el plan y fragmentos binarios por IPC con un token. El cliente pide pista e índice. El índice 0 lee la inicialización. No se abre un servidor HTTP.
- ui/dash.js alimenta los SourceBuffer de Media Source Extensions. Precarga unos seis segundos y retira tramos antiguos. Los límites dependen de los segmentos y de los fotogramas clave. Al saltar vuelve a leer si es necesario.
- ui/review.js mantiene el tiempo del recorte y el de la sesión por separado. La barra inferior es la referencia para el recorte. Los controles nativos de Chromium pueden incluir parte del primer segmento en su contador. El editor presenta la carátula mientras se prepara un fotograma.
- ui/previews.js obtiene la portada de la galería con una pista de video, sin crear un archivo. Si falla, conserva la imagen del juego.

### Prueba de rendimiento en Windows

1. Abre la aplicación en modo de diagnóstico como se indica abajo. En Deadlock elige un evento con unos 30 segundos disponibles. Para Persona 3 Reload puedes usar un punto manual del tramo turquesa.
2. Pulsa Reproducir recorte. En la consola de DevTools ejecuta `diagnosticarDASH()`. Revisa pistas, inicio y fin del medio, lecturas, MiB y fotogramas descartados. La terminal muestra [DASH vista previa]. La portada se identifica por [DASH portada].
3. Mientras el video avanza, ejecuta `await medirDASH()`. Durante ocho segundos evita saltar, pausar o cambiar el evento. La media y el máximo por intervalo son porcentajes aproximados de la capacidad total de CPU usados por procesos de Electron, incluidas sus DevTools. Se estiman con diferencias de tiempo acumulado por proceso. Si falta el contador, se avisa. La medición no incluye otros programas, el arranque anterior al comando ni procesos externos de FFmpeg.
4. Durante Play comprueba en el Administrador de tareas si aparece un proceso ffmpeg.exe ligado a la aplicación. Debería aparecer solo al exportar o al ejecutar las pruebas. En Rendimiento → GPU cambia un gráfico a Video Decode. Para verificar el decodificador efectivo abre DevTools → Más herramientas → Media y revisa las propiedades del reproductor activo. El estado global de aceleración solo indica disponibilidad general.
5. Prueba cambiar Antes/Después, saltar con la barra y volver a Biblioteca. Compara en ambas versiones el mismo evento, duración y resolución. Para medir el pico inicial observa los procesos desde antes de pulsar Play. Los mensajes [Recorte] cuentan cálculos del intervalo, no procesos FFmpeg.

### Alcance y compatibilidad

Esta implementación admite las grabaciones locales del formato que entiende el backend, con un Period, SegmentTemplate de duración fija, un audio y un video y fragmentos fMP4 de Steam. Requiere el reloj del medio en los fragmentos como en la muestra de Deadlock. No intenta reproducir cualquier manifiesto DASH ni hacer adaptación de bitrate. Una muestra con inicio de período en 660 s y primer número 221 debe empezar en el fragmento 221. Sumar otros 660 s sería incorrecto.

Si Chromium rechaza el códec del manifiesto o el decodificador falla, se muestra el error en el editor. Puedes exportar el recorte a MP4 y reproducirlo en Exportados. No se inicia una conversión automática. Para comprobar el soporte declarado del HEVC de la muestra usa `MediaSource.isTypeSupported('video/mp4; codecs="hev1.2.4.L123.B0"')`. Un resultado positivo no garantiza aceleración física ni reproducción correcta.

### Verificación realizada

Pasaron diez pruebas del adaptador y nueve del backend disponible. Se probaron en Chromium la portada, la carga de imágenes, la actualización del alias, la selección de estados, fechas y orden, la reproducción H.264/AAC y las miniaturas de MP4 generados por el backend. Se simularon los canales de ventana de Electron. Quedan por validar en Windows los controles nativos, el arrastre, el efecto de cristal, el HEVC y el consumo en el equipo real.

## Diagnóstico guiado

1. Para investigar una sesión, cierra Electron y ejecuta en PowerShell

        $env:STEAM_HIGHLIGHTS_DEBUG = '1'
        & .\node_modules\.bin\electron.cmd .\AeroPreview\aero

2. Abre el juego y selecciona Revisar sesión. En Console de las herramientas de desarrollador, ejecuta diagnosticarSesion(). Verás los intervalos válidos en milisegundos, con fin exclusivo, y los motivos de descarte de los eventos. Si tienes intervalos y ningún evento seleccionable, puedes elegir un punto manual sobre el tramo turquesa.
3. La terminal muestra [Catálogo] al solicitar una lectura de todas las cuentas, [Sesión] al consultar medios y [Recorte] al calcular los márgenes. La generación de un fotograma también puede inspeccionar la sesión. En Console expande [UI] origen de la lectura para ver quién llamó a reload. Compara una apertura sin tocar nada, una actualización manual y una exportación. Si se repite el contador sin intervención, revisa el origen en la traza y cuántas ventanas tienes abiertas.
4. Si la exportación falla, revisa la salida de FFmpeg en la terminal. Steam puede haber eliminado fragmentos. Actualiza la biblioteca y confirma que el punto elegido sigue disponible. No extraigas el archivo ZIP de una timeline encima de las partidas actuales.
5. Al terminar cierra Electron y ejecuta

        Remove-Item Env:STEAM_HIGHLIGHTS_DEBUG -ErrorAction SilentlyContinue

El portable omite trazas de desarrollo. Los comandos, el historial de la terminal y las herramientas externas pueden incluir rutas e identificadores. Para solicitar ayuda abre Configuración → Datos de Steam → Diagnóstico de lectura y pulsa Copiar resumen sin rutas. El resumen incluye como máximo 20 filas por cuenta e identifica el juego mediante su App ID. El comparador ComprobarSteam.cjs sigue disponible para comprobar la ubicación de Deadlock.

## Dónde se implementa cada cambio

| Función | Archivos |
| --- | --- |
| Perfiles, alias y avatares | aero/profiles.mjs, aero/library.mjs, ui/app.js |
| Portada automática, miniaturas y precarga | ui/previews.js, ui/dash.js, ui/review.js, src/services/ThumbnailCacheService.ts |
| Filtros de sesiones | ui/browser.js, ui/review.css |
| Iconos, botones, títulos y barra de ventana | ui/app.js, ui/index.html, ui/review.css |
| Integración con Windows y datos del backend | aero/main.cjs, aero/preload.cjs, aero/library.mjs |
| Pruebas | aero/library.test.mjs |

## Criterios de la biblioteca y del editor

- Solo aparecen cuentas y juegos reconocidos con algún intervalo común de audio y video. Si el juego sí tiene grabaciones, se conservan sus sesiones antiguas en el historial de esa misma cuenta. Los clips de Vídeos\Steam Highlights\<cuenta>\<juego> siguen disponibles por separado en Exportados. La aplicación no explora el resto de tu carpeta Vídeos.
- La tarjeta destaca la grabación más reciente de esa cuenta. Debajo se muestran todas las sesiones que coinciden con los filtros, incluida la destacada si corresponde. La fecha de los filtros es local y el orden se calcula con la marca UTC.
- La ayuda general aparece cuando no hay ninguna grabación reconocida. No tiene columna de usuarios ni enlace al historial. Se eliminó la selección manual de carpetas. Si existe una ruta guardada en 0.4.2, se respeta. En Diagnóstico de lectura puedes regresar a la detección automática.
- Cada punto se sincroniza con la cuenta, el índice, el período y el medio correspondiente. El recorte nunca une dos grabaciones ni cruza huecos. Los controles parten de 15 segundos antes y después. Sus valores se guardan por recorte durante la sesión de la app. Un punto manual no escribe un evento en Steam.
- La franja muestra la disponibilidad calculada por índice, manifiesto y fragmentos. La decodificación efectiva se comprueba al leer el fotograma o reproducir el recorte. Si varias marcas coinciden, selecciona la fila exacta en la lista.
- En la lista de juegos, sigue girando la rueda después del extremo para volver al otro lado. También puedes usar las flechas arriba y abajo con un juego enfocado.

