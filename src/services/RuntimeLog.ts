// Only fixed event names and known system codes cross the logging boundary.
// Never stringify exceptions, user input, command lines, filenames or IPC payloads.
const events = {
    steam: "No se pudo detectar Steam. Revisa la instalación o selecciona su carpeta.",
    index: "Se omitió una entrada del índice de Steam.",
    indexRead: "Could not read Steam index.",
    emptySelection: "No readable timelines were found for the selection.",
    before: "--before-ms expects non-negative integer milliseconds",
    after: "--after-ms expects non-negative integer milliseconds",
    timeline: "No se pudo leer una sesión.",
    video: "No se pudo leer el directorio de grabaciones.",
    period: "Se omitió un manifiesto con una cantidad de períodos incompatible.",
    manifest: "No se pudo analizar una grabación.",
    ranges: "No se pudieron calcular los intervalos disponibles.",
    metadata: "No se pudo actualizar la información de un juego.",
    artwork: "No se pudo descargar una imagen.",
    preference: "No se pudo leer la configuración de Steam.",
    frame: "No se pudo crear una miniatura.",
    desktop: "No se pudo iniciar la aplicación.",
    operation: "No se pudo completar una operación de la biblioteca.",
    catalog: "No se pudo leer el catálogo. Comprueba la carpeta de Steam.",
    events: "No se pudieron listar eventos. Revisa --steam, --account y --app.",
    probe: "No se pudo verificar la grabación. Comprueba el MPD, los segmentos y FFprobe.",
    export: "No se pudo exportar. Usa npm run export -- session.mpd clip.mp4 [segundos].",
    highlight: "Revisa --account, --app, --timeline, --output y el evento seleccionado.",
    batch: "Revisa --timeline y las opciones --events y --output del lote."
} as const;

const codes = new Set(["ENOENT", "EACCES", "EPERM", "ENOTDIR", "EEXIST", "EBUSY", "ENOSPC",
    "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "EIO", "ERR_MODULE_NOT_FOUND", "ERR_INVALID_ARG_TYPE"]);

export function report(level: "warn" | "error", event: keyof typeof events, error?: unknown): void {
    if (!Object.hasOwn(events, event)) return;
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    const suffix = typeof code === "string" && codes.has(code) ? " (" + code + ")" : "";
    const message = code === "EEXIST" ? "Output already exists." : events[event];
    console[level]("[Ste-Batch] " + message + suffix);
}
