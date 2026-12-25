# WidContact para Windows

Aplicación de escritorio de [WidContact](https://widcontact.com). Abre el estudio de overlays. La conexión con tu TikTok LIVE la hace el servidor de WidContact con tu usuario: no hace falta ningún otro programa.

## Qué hace

- Abre el estudio de WidContact en una ventana propia.
- Conecta tu LIVE desde la propia app con solo tu usuario de TikTok.
- Se actualiza sola: al abrirla busca una versión nueva, la descarga y la instala.

## Seguridad

- La ventana está aislada: sin Node.js en la página, con `sandbox` y `contextIsolation`.
- Solo navega a `widcontact.com` y al inicio de sesión de TikTok; cualquier otro enlace se abre en el navegador.
- La app no contiene claves: la conexión con el directo se hace en el servidor.

## Aviso legal

`AVISO_LEGAL.txt` se instala junto a `WidContact.exe` y va dentro de la app. Prohíbe la ingeniería inversa, también con asistentes de IA, y cita las leyes mexicanas que protegen el software. El aviso completo está en https://widcontact.com/propiedad-intelectual. Este repositorio es público solo para publicar las actualizaciones; su código no tiene licencia abierta.

## Desarrollo

```
npm install
npm test
npm start
```

## Publicar una versión

Cambia `version` en `package.json` (por ejemplo `1.0.1`) y sube el cambio a `main`.

GitHub compila el instalador y lo publica en Releases con la etiqueta `v1.0.1`. Las apps instaladas se actualizan al abrirse. Si la versión ya estaba publicada, solo se ejecutan las pruebas.

El instalador aún no está firmado, así que Windows muestra un aviso de editor desconocido la primera vez.
