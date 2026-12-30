# Exportar un clip local de Steam

Con FFmpeg y FFprobe disponibles en el PATH, ejecuta desde la raíz del proyecto en PowerShell.

```powershell
$mpd = Read-Host "Ruta completa de session.mpd sin comillas"
$destino = Join-Path $env:USERPROFILE "Downloads\Steam-$(Get-Date -Format yyyyMMdd-HHmmss).mp4"
npm run export -- "$mpd" "$destino" 6
if ($LASTEXITCODE -eq 0) { Invoke-Item -LiteralPath $destino }
```

El último argumento indica segundos y admite hasta tres decimales con punto. Si lo omites se usan seis segundos. La API de TypeScript recibe milisegundos.

```ts
import { exportClip } from "./services/RecordingExportService.js";

const result = await exportClip(manifestPath, outputPath, 6000);
console.log(result.format.duration);
```

El recorte comienza en el primer segmento indicado por el MPD. Por ejemplo, si el período comienza en 660 s y el primer segmento es el 221, el inicio del MP4 queda cerca de cero. La selección de un evento de la partida queda para una etapa posterior.

- Mantén juntos el MPD, los archivos de inicialización y los segmentos de ambas pistas. Se requiere permiso para crear y borrar un MPD temporal junto al original.
- El directorio de destino debe existir. El exportador comprueba las dos pistas y la duración con FFprobe antes de copiar el MP4 a un nombre libre. Un destino existente se conserva.
- Se copian el primer video y el primer audio sin recodificar. Para una grabación HEVC se necesita un reproductor compatible con HEVC. El corte se ajusta a los paquetes y admite una diferencia de hasta 100 ms para clips de al menos 200 ms.
- Si Steam elimina un fragmento durante la lectura o la grabación es demasiado corta, revisa la ruta y la duración. Para inspeccionar el inicio usa `npm run probe -- "$mpd"`.
