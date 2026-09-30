# Audio opcional

Todos los sonidos se sintetizan en tiempo real con WebAudio, así que esta carpeta puede quedar vacía.
Para usar grabaciones reales, copiá el archivo acá y registralo en `src/audio/manifest.ts`:

```ts
export const AUDIO_FILES = {
  knock: 'knock.mp3',
  wind: 'wind-loop.ogg',
};
```

Los nombres válidos son los de `SOUNDS` y `LOOPS` en `src/audio/sounds.ts`
(por ejemplo `creak`, `knock`, `doorClose`, `monsterBreath`, `whisper`, `camOn`, `wind`, `drone`).
