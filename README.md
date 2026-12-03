# WidContact para Windows

Aplicación de escritorio de [WidContact](https://widcontact.com). Abre el estudio de overlays e incluye el conector de TikFinity, sin scripts aparte ni Node.js.

## Qué hace

- Abre el estudio de WidContact en una ventana propia.
- Conecta TikFinity Desktop (`ws://127.0.0.1:21213`) con tus overlays desde la propia app.
- Se actualiza sola: al abrirla busca una versión nueva, la descarga y la instala.

## Seguridad

- La ventana está aislada: sin Node.js en la página, con `sandbox` y `contextIsolation`.
- Solo navega a `widcontact.com` y al inicio de sesión de TikTok; cualquier otro enlace se abre en el navegador.
- El conector solo habla con TikFinity en esta computadora y con `https://widcontact.com/api/live/bridge`.
- La app no contiene claves. La autorización del conector la entrega el servidor a tu sesión y caduca.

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
