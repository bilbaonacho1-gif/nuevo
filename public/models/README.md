# Modelos 3D opcionales (por ejemplo, de Sketchfab)

El juego funciona sin ningún archivo acá: todos los muebles se generan con geometría procedural.
Si querés reemplazar un mueble por un modelo propio:

1. Descargá el modelo en formato **glTF binario (.glb)** y copialo en esta carpeta.
2. Registralo en `manifest.json` con el nombre del mueble:

```json
{
  "sofa": { "file": "sofa.glb" },
  "fridge": { "file": "old_fridge.glb", "rotationY": 3.1416 },
  "chair": { "file": "wooden_chair.glb", "scale": 0.01, "offset": [0, 0, 0] }
}
```

- Sin `scale`, el modelo se ajusta automáticamente al tamaño del mueble procedural.
- `rotationY` (radianes) corrige hacia dónde mira el modelo (el mueble mira hacia +Z).

Nombres disponibles: `console_table`, `coat_rack`, `phone_table`, `fireplace`, `sofa`, `armchair`,
`coffee_table`, `kitchen_table`, `chair`, `counter`, `fridge`, `stove`, `bed`, `nightstand`,
`wardrobe`, `vhs_shelf`, `workbench`, `boiler`, `tripod`.

**Licencias:** revisá la licencia de cada modelo (CC-BY exige atribución; algunas prohíben uso comercial).
Para rendimiento en celulares, preferí modelos de pocos polígonos y texturas de 1K como máximo.
La entidad no es reemplazable a propósito: es un diseño original del juego.
