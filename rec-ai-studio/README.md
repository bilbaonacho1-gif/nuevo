# REC — La Última Cinta (versión AI Studio mejorada)

Terror found footage en primera persona para navegador. La familia Carvajal desapareció; el inspector
Salgado entró a buscarlos y sólo encontraron su cámara. Recuperá sus tres cintas VHS y salí por la puerta
del santuario… si la casa te deja.

## Ejecutar

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # verifica tipos y genera dist/
```

Para probar el giroscopio en el celular hace falta HTTPS: `npm run dev:https` y abrí la URL "Network"
(aceptá el certificado autofirmado). Usá auriculares.

## Reglas

- A simple vista la casa parece vacía. **La entidad sólo se ve a través de la cámara** (REC).
- **No se mueve mientras está en el centro del visor.** Cuando apartás la vista o apagás la cámara, avanza.
- La batería arranca en 87%, baja con la cámara encendida y el **doble** con visión nocturna.
  Hay dos packs de +20%. En 0% la cámara se apaga y quedás a ciegas.
- Cada cinta que encontrás la vuelve más agresiva. Si te alcanza: "SEÑAL PERDIDA" → REBOBINAR.

## Controles

| | Celular | PC |
|---|---|---|
| Mirar | mover el dispositivo (arrastrar para recentrar) | mouse (click para capturarlo) |
| Caminar | joystick de la izquierda | WASD / flechas |
| Interactuar | botón TOCAR o tocar la pantalla | E / espacio / click |
| Cámara · Visión nocturna | REC · NV | C · N |
| Zoom · Batería | T/W · BAT + | rueda o Z/X · B |
| Detener cinta · Pausa | ■ STOP · II | Q · Esc |

## Qué cambió respecto de la versión original

- **Bug crítico:** el loop de animación quedaba con el estado inicial congelado (closure de React), así que
  la batería nunca bajaba y la entidad nunca se movía. Ahora el juego corre en `src/engine/Engine.ts`,
  fuera del render de React, y la interfaz lee un store liviano (no re-renderiza 60 veces por segundo).
- `npm install` fallaba por un conflicto de `esbuild`; se quitaron dependencias sin uso (Gemini, Express,
  dotenv, motion, lucide) y Google Fonts. Ya no se pide el micrófono.
- Entidad original con esqueleto y poses (cabeza envuelta en cinta magnética) en lugar de un cilindro;
  se mueve por una red de puntos entre habitaciones (no atraviesa paredes) y se la detecta por ángulo
  del visor + línea de visión.
- Casa reconstruida sin huecos, con colisiones reales, puertas, ventanas, luces que titilan y muebles.
- Giroscopio con orientación completa del dispositivo (cuaternión), funciona en vertical y horizontal.
- Post-proceso VHS en un solo pase: ruido de sensor, scanlines, aberración cromática, glitches,
  visión nocturna real con iluminador IR, encendido/apagado de la cámara.
- Las cintas se ven dentro de la casa (renderizada desde donde se grabaron), con voz y subtítulos.
- Eventos narrativos (primera aparición, retrato que cambia, puerta que se cierra, golpes, susurros,
  interferencias, batería que cae) y un final con giro.
- Audio 100% sintetizado y espacializado.
