# Ste-Batch Highlights para Windows x64

## Prueba privada

Extrae todo el ZIP en una carpeta local y abre **Ste-Batch Highlights.exe**. Mantén los archivos de la carpeta juntos. Este paquete de prueba está sin firmar y no instala servicios. Incluye Electron y el backend. No necesitas instalar Node.js para usarlo.

Al iniciar, la aplicación comprueba primero su copia verificada y luego busca FFmpeg y FFprobe compatibles en PATH. Si faltan, pulsa **Descargar** para obtener la versión 9.1 de GyanD desde GitHub (114 MiB). Se verifica el SHA-256 del ZIP y de cada ejecutable. La aplicación usa tar.exe de Windows y guarda ambos programas y su licencia en `%LOCALAPPDATA%\Ste-Batch\bin\ffmpeg-9.1-essentials_build`. No modifica PATH.

Con **Ahora no** puedes explorar la biblioteca. Cerrar la ventana de descarga cancela la operación. Vuelve a abrir la aplicación para reintentar. Si prefieres instalarlos manualmente, comprueba que FFmpeg admita DASH, libx264 y AAC y que PowerShell encuentre ambas herramientas.

```powershell
Get-Command ffmpeg, ffprobe
ffmpeg -version
ffprobe -version
```

## Probar la descarga con FFmpeg instalado

Cierra la aplicación y abre PowerShell en la carpeta extraída que contiene el ejecutable. Ejecuta el siguiente comando con conexión a internet.

```powershell
& ".\Ste-Batch Highlights.exe" --sh-test-media-tools
```

Esta opción omite la búsqueda de FFmpeg y FFprobe del sistema y guarda la copia de prueba en `%TEMP%\SteBatch-Test-0.4.11\bin`. Mantiene intactos PATH y LOCALAPPDATA. El resto de la aplicación usa la biblioteca y las preferencias habituales.

Pulsa **Descargar**, comprueba que aparecen tus juegos y exporta un clip. Cierra la aplicación y repite el comando sin conexión para verificar la reutilización. Al abrir el ejecutable normalmente se vuelve a usar la configuración habitual.

## Validación antes de publicar

- Abrir desde el Explorador en Windows 10 y 11 x64 con una cuenta estándar y comprobar que encuentra Steam. Probar una ruta con espacios y acentos.
- Comprobar el inicio sin grabaciones y la detección de sesiones con vídeo. Probar el modo Rendimiento y verificar que se conserve al reiniciar.
- Verificar reproducción, audio y ajuste de recorte. Exportar un MP4 y un lote. Abrir otra sesión mientras termina el lote y comprobar los resultados en Exportados.
- Revisar filtros, miniaturas, acciones de clips y permisos para compartir por LAN en una red privada. Para comprobar la papelera usar solo una copia de prueba.
- Minimizar y restaurar con y sin reproducción. Comprobar también la experiencia cuando faltan las herramientas multimedia.
- Revisar dependencias, avisos de terceros y firma de la versión definitiva antes de su distribución.

Los vídeos se guardan en la carpeta Vídeos del usuario, bajo Steam Highlights. Desactiva el inicio automático desde Configuración si lo activaste y vas a mover o retirar esta carpeta.

## Compilar desde el repositorio

Con Node.js 24 y npm, ejecutar en la raíz del proyecto.

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run build
npm.cmd test
npm.cmd run test:ui
npm.cmd run package:win
```

El ZIP se genera en build. Se puede indicar la ruta al ZIP oficial de Electron para Windows x64 con ELECTRON_WINDOWS_ZIP. La compilación verifica su SHA-256 con la versión fijada en el proyecto. Usa curl y tar en Windows o curl, unzip y zip en Linux. El proceso no firma ni publica la aplicación.

## Privacidad y licencias

Las lecturas normales de la biblioteca omiten rutas, nombres de archivos y cuentas en la consola. Los errores de la aplicación muestran mensajes predefinidos y códigos del sistema reconocidos. Revisa siempre las capturas y la salida de herramientas externas antes de compartirlas.

El código propio usa MIT. En el portable consulta LICENSE-Ste-Batch.txt. Conserva también LICENSE de Electron, LICENSES.chromium.html, THIRD_PARTY_NOTICES.md, THIRD_PARTY_LICENSES.txt y la carpeta licenses. Si descargas las herramientas opcionales de Gyan, su licencia GPLv3 queda junto a la carpeta bin de esas herramientas.
