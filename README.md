# PokéWorms

Básicamente se me ocurrió hacer un Worms pero con Pokémon y dije, ¿por qué no? Me mola la idea de coger la forma de jugar de Worms y llevarla a otro estilo, sin tener que hacer otro juego de combates Pokémon al uso.

## ¿Qué quiero hacer con el juego?

La idea es hacer una webapp de artillería 2D por turnos, rollo Worms pero con skins de Pokémon. Quiero que cada turno tenga esa gracia de calcular el tiro, la fuerza, el ángulo y ver si aciertas o acabas liándola tú solo. Todo desde el navegador.

## ¿En qué punto está?

El código ya está subido aquí. Hay un motor de juego propio con física, turnos, terreno destructible, IA, armas, equipos, HUD, controles táctiles y una parte online con salas y servidor. Lo estoy desarrollando y todavía hay cosas que revisar; no he comprobado aquí una partida completa ni el funcionamiento del online.

## Cómo arrancarlo

Necesitas Node.js 22.13 o superior. Desde la carpeta del proyecto:

```bash
npm ci
npm run dev
```

Para levantar también el servidor online en local:

```bash
npm run dev:online
```

Para compilar y hacer comprobaciones:

```bash
npm run build
npm run test
npm run lint
npm run typecheck:server
```

Está hecho con React, TypeScript, Vite y un motor 2D con Canvas. Para el online utiliza Colyseus y un servidor Node.js.

Como el resto de mis proyectos, está hecho con vibecoding. La idea es ver hasta dónde puedo llegar con algo que me apetece hacer y que luego pueda jugar.

Proyecto personal y no oficial, sin afiliación con Nintendo, The Pokémon Company o Team17.
