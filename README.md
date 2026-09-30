# REC — LA ÚLTIMA CINTA

Prototipo jugable de terror found footage para navegador. Sostenés el celular como una videocámara:
el giroscopio controla la mirada, la cámara es la única forma de ver a la entidad, la batería se agota
y las cintas VHS cuentan lo que pasó en la casa.

> Lucía entró a esta casa hace nueve días. No volvió a salir.

## Ejecutar

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # genera dist/ (también verifica los tipos)
npm run preview    # sirve dist/
```

### Probar en el celular (giroscopio)

iOS y Android sólo entregan los datos del giroscopio en **HTTPS**. Con la compu y el celular en la misma red:

```bash
npm run dev:https  # abre la URL "Network" (https://192.168.x.x:5173) en el celular
```

El certificado es autofirmado: aceptá la advertencia del navegador. En iPhone, el botón **ACTIVAR CÁMARA**
pide el permiso de movimiento. Si no hay giroscopio o se deniega, el juego pasa solo a
`GYRO: FALLBACK` (arrastrar con el dedo o usar el mouse). Se recomienda jugar con auriculares.

## Controles

| | Celular | PC |
|---|---|---|
| Mirar | mover el dispositivo (arrastrar para recentrar) | mouse (se captura con un click) |
| Interactuar / caminar | tocar el objeto o la puerta | click (apunta al centro) · `E` / espacio |
| Cámara on/off | botón **REC** | `C` |
| Visión nocturna | botón **NV** | `N` |
| Zoom | botones **T/W** o pellizcar | rueda · `Z` / `X` |
| Cambiar batería | botón **BAT +** | `B` |
| Detener cinta | **■ STOP** | `S` |
| Pausa / inventario | **II** | `Esc` |

## Cómo se juega

- **A ojo** la casa parece vacía. **A través de la cámara** puede aparecer *el Inquilino*.
- **No se mueve mientras lo estás mirando** (en el centro del visor). Cuando dejás de mirarlo, cambia de lugar.
- La batería arranca en **87%**, baja con la cámara encendida y el **doble** con visión nocturna.
  Hay sólo dos packs de **+20%** en toda la casa. Con poca batería la imagen falla; en 0% se apaga.
- Si te acecha con la cámara apagada, se acerca sin que lo veas y se alimenta de la batería.
- Encontrá las cintas: cada una revela una parte de la historia (y la cámara se usa para reproducirlas).

## Tecnología y arquitectura

Vite + TypeScript + Three.js. Sin assets externos: texturas, fotos, dibujos, muebles, la entidad y
**todo el audio** se generan en tiempo de ejecución (canvas, geometría procedural, WebAudio).

```
src/
  Game.ts                 orquestador: crea sistemas, loop, pausa, calidad adaptativa
  core/                   GameState (INTRO…GAME_OVER), EventBus, Scheduler, tipos, utilidades
  input/                  GyroscopeController (DeviceOrientation + permiso iOS), InputManager (mouse/touch/pointer lock/teclado)
  systems/                CameraController, CamcorderSystem, BatterySystem, NightVisionSystem, GlitchSystem,
                          MonsterSystem, NavigationSystem, InteractionSystem, EventSystem, VHSSystem
  entities/               Monster (el Inquilino), Humanoid (esqueleto + poses), Door, Actors (Lucía, cámara, cintas…)
  scenes/                 HouseScene, rooms/ (7 ambientes), props, layout (nodos, rutas de la entidad), lighting, ModelLibrary
  components/             PostFX (VHS / visión nocturna en un solo pase), TVStaticMaterial
  audio/                  AudioSystem (buses, HRTF), sounds (recetas sintetizadas), manifest (reemplazos opcionales)
  story/                  StorySystem (guion y eventos), tapes (5 cintas), documents (textos)
  ui/                     HUD del visor, intro, pausa/inventario, visor de documentos, pantallas finales
  assets/                 texturas e imágenes procedurales
```

Rendimiento móvil: geometría estática fusionada por habitación, un pool fijo de 4 luces puntuales reasignadas
a las lámparas cercanas (sin recompilar shaders), sin sombras, render interno a resolución reducida con escala
adaptativa según FPS, y todo el post-proceso en un único shader.

### Modelos propios (Sketchfab u otros)

Los muebles se pueden reemplazar por modelos `.glb` sin tocar código: ver [`public/models/README.md`](public/models/README.md).
Los sonidos también se pueden reemplazar por grabaciones: ver [`public/audio/README.md`](public/audio/README.md).

### Parámetros de prueba

Útiles para saltar a una parte del juego durante el desarrollo:

- `?skip` — sin intro (entrada por mouse/touch).
- `?debug` — FPS, estado, entidad (ángulo, distancia, observado), draw calls.
- `?skip&node=S2&key` — empezar en un nodo (`E1 H1 H2 H3 L1 K1 B1 S1 S2 F1`).
- `?skip&camera&camon` — con la cámara en mano y encendida.
- `?skip&node=S2&tape=tape04` — reproducir una cinta (`tape01`…`tape05`).
- `?skip&battery=8` — batería inicial.
