# Auditoría de seguridad nº 5 · PokéWorms · tema: usuarios

Fecha: 2026-12-07 · Código auditado: commit `d44b6ea` («mega-upgrade»), incluido lo nuevo: espectadores, torneos, `/api/auth/refresh`, telemetría, Docker, pm2, systemd, script de restauración y CI.
Evidencia: 🧪 = reproducido contra dos servidores locales aislados (BD en memoria, datos en una carpeta temporal fuera del proyecto; uno con `TRUST_PROXY=true`, otro con `NODE_ENV=production`) · 📖 = comprobado leyendo el código.

## Cómo cuento

Pediste 30 graves, 30 medios y 30 leves. Con tus últimos arreglos **solo quedan 2 graves reales**. No subo la gravedad de otros fallos para llegar a 30. El reparto es **2 graves · 30 medios · 58 leves = 90 hallazgos distintos**.

## Lo que arreglaste y comprobé

| Antes (auditoría 4) | Ahora | Prueba |
|---|---|---|
| Conexión viva tras ban / cerrar sesiones / cambio de clave | ✅ El ban cerró el socket del jugador (salvo espectadores: M5) | 🧪 |
| Límite saltable con variantes del usuario | ✅ `victimv!`, `victimv@`… → 5×401 y luego 429 | 🧪 |
| Bloquear el login de otra persona | ✅ La víctima entró desde otra IP con 200 | 🧪 |
| Oráculo de ban antes de la contraseña | ✅ Con contraseña mala da 401 como cualquier otra | 🧪 |
| IP baneada usando la API con token | ✅ 403 en `/auth/me` y `/hub-summary` | 🧪 |
| Usuario de login en la lista de amigos | ✅ `username: ""` | 🧪 |
| Nombre visible por defecto = usuario | ✅ Ahora `Entrenador_XXXX` (ver L56) | 📖 |
| Rotar invitados para saltar búsquedas | ✅ 40×404 y luego 40×429 | 🧪 |
| `/api/admin` sin límite, sin log y publicado | ✅ 5 fallos → 429, `ADMIN_ACTION` registrado, Caddy lo bloquea (ver M1) | 🧪 |
| Desbaneo sin registro | ✅ | 🧪 |
| `Moderador Juan`, `Soporte tecnico`, `PokeWorms Team` | ✅ Rechazados (ver M7) | 🧪 |
| Token enviado a un servidor personalizado | ✅ `isTrustedAuthOrigin` | 📖 |
| Puerto 2567 expuesto con `TRUST_PROXY` | ✅ Escucha en `127.0.0.1` por defecto (ver M14 con Docker) | 📖 |
| Copia que bloquea el juego | ✅ Ahora en un *worker*, con `chmod 600` | 📖 |
| Token de invitado eterno | ✅ Caduca a los 7 días y se puede revocar (ver M3) | 📖 |

---

## 🔴 Graves (2)

**G1 🧪 No hay límite por cuenta: fuerza bruta distribuida sin freno, y se aceptan contraseñas fáciles de adivinar.**
Al arreglar el bloqueo ajeno, el límite pasó a ser por pareja (IP, usuario) más 20/min por IP. Ya no existe ningún tope por cuenta. Prueba: **200 contraseñas contra una sola cuenta desde 40 IPs → 200×401, ningún 429**. Con una botnet o con bloques IPv6 distintos no hay techo.
Además se aceptan `Pikachu2024`, `Madrid2024`, `Futbol123`, `Pokemon2025`, `Charmander1`, `Teamo1234`, `Barcelona1`, `Contraseña1` y `Juan1234` (para el usuario `juan`). Son de las primeras que prueba cualquier diccionario.
Arreglo: un límite **por cuenta** que frene (retraso creciente) sin bloquear al titular en un dispositivo conocido; y una lista grande de contraseñas filtradas (HIBP por k-anonimato o top-100k).

**G2 🧪 Un espectador anónimo ocupa una plaza de jugador y nadie puede echarlo.**
Los espectadores cuentan para `maxClients` de Colyseus. Prueba: anfitrión + 1 espectador en un 1v1 → el rival recibe **`room is locked`**. `kick_player` solo busca en `players`, así que el anfitrión no puede expulsarlo. `/api/rooms` publica el `roomId` de todas las salas públicas: con pocas conexiones se bloquean todas.
Arreglo: subir `maxClients` a plazas + 12 y controlar las plazas de jugador a mano; permitir expulsar espectadores; o exigir cuenta para espectar.

---

## 🟠 Medios (30)

**M1 🧪 `/api/health` es un oráculo de la clave admin sin límite.** Con una clave buena devuelve campos extra (`uptimeSeconds`, `memoryMb`…); con una mala, no. 150 claves erróneas → 150×200, sin 429 ni log. Caddy bloquea `/api/admin/*` pero no `/api/health`.
**M2 🧪 `/api/auth/refresh` alarga la sesión para siempre.** Cinco renovaciones seguidas funcionaron y el token original quedó en 401. Quien robe un token lo renueva sin fin y además deja fuera al dueño. No hay vida máxima absoluta.
**M3 📖🧪 Banear o revocar a un invitado no sirve.** Si el `guestToken` no es válido (revocado), `resolveRoomAuth` emite **otro invitado nuevo** en silencio (`roomSecurity.ts:110-114`). La expulsión solo bloquea esa IP 5 minutos en esa sala: desde otra IP volvió a entrar (🧪).
**M4 🧪 Cerrar una sola sesión no cierra la sala.** Tras `/api/auth/logout`, la conexión siguió abierta y su chat llegó a la sala. Solo `logout-all` expulsa.
**M5 🧪 El ban no echa a los espectadores.** La misma cuenta baneada: su socket de jugador se cerró, el de espectador en otra sala **siguió abierto**. `kickPlayerById` solo mira jugadores.
**M6 📖 Espectar salta la regla de las salas emparejadas.** En `onAuth`, `spectate: true` devuelve antes de comprobar `expectedAssignments` y la fase: si queda plaza libre, cualquiera con el código entra a mirar una partida ranked ajena (el código lo ven los amigos en la presencia).
**M7 🧪 La suplantación de personal sigue con homoglifos no mapeados.** Aceptados: `ɑdmin` (alfa latina), `Ѕtaff` (S cirílica), `Ꭺdmin` (cheroqui), `ᗰoderador`, `Sүstem`. Se ven iguales que los reservados.
**M8 🧪 Nombres invisibles** *(persiste)*: `ㅤㅤㅤ` (U+3164), `­­­` y `⠀⠀` aceptados.
**M9 🧪 Nombres duplicados** *(persiste)*: dos cuentas `ElMejor`; en una sala, la cuenta `WSL` y un invitado `WSL` a la vez.
**M10 🧪 El ranking incluye cuentas baneadas y cuentas sin partidas** *(persiste)*. La cuenta baneada `BV` sale en el ranking, igual que todas las cuentas con 0 partidas.
**M11 🧪 Reportes con identidades desechables, guardados para siempre.** 10 invitados × 5 = 50 reportes contra un `acc_inventado`, todos guardados en la tabla `reports` (con IP), sin validar el objetivo, sin límite global ni purga.
**M12 🧪 Solicitudes de amistad sin tope ni bloqueo** *(persiste)*: 14 de 14 acumuladas. También se envían con el **usuario de login** de la víctima (llegó la solicitud).
**M13 🧪 Renombrado ilimitado** *(persiste)*: 300 `PATCH /api/auth/profile` en 58 ms, todos 200, y cada uno invalida la caché del ranking.
**M14 📖 Docker empuja a una configuración insegura.** `docker-compose.yml` publica `2567` en todas las interfaces y no define `TRUST_PROXY`. Si lo pones a `true`, el servidor escucha en `127.0.0.1` **dentro del contenedor** y deja de ser accesible. Las salidas fáciles son `TRUST_PROXY=false` (tras Caddy, todos comparten IP: M18) o `BIND_HOST=0.0.0.0` (el puerto publicado acepta `X-Forwarded-For` falso).
**M15 📖 La guía de restauración apunta a archivos que no existen.** `BACKUP_RESTORE.md` habla de `pokeworms.db` y `pokeworms-YYYY-MM-DD.db`, pero el código usa `pokeworms.sqlite` y `pokeworms-<fecha ISO>.sqlite`. Siguiéndola, «restauras» un archivo que el servidor no lee. Dice además «backups diarios, 7 días» y en realidad son cada 6 h (como mucho 42 h).
**M16 📖 `restore-db.sh` puede dejar el servidor sin BD.** Si se ejecuta con `sudo`, deja el archivo restaurado como `root` con `chmod 600`, y el servicio (`User=pokeworms`) no puede abrirlo. Tampoco comprueba la integridad (`PRAGMA integrity_check`), y la copia previa se crea con permisos por defecto (con hashes dentro).
**M17 🧪 La cabecera `X-Protocol-Version` rompe el login si la API está en otro origen.** El cliente la envía en todas las peticiones, pero la respuesta CORS de Colyseus solo permite `Origin, X-Requested-With, Content-Type, Accept, Authorization`. En desarrollo (5173 → 2567) o con la API en otro dominio, el navegador bloquea login, registro y amigos.
**M18 📖 Sin `TRUST_PROXY` detrás de un proxy, todos comparten IP** *(persiste)*: 5 registros/hora y 30 invitados/hora para toda la web. El servidor no avisa.
**M19 🧪 Respuestas con token sin `Cache-Control: no-store`.** `change-password` (devuelve token nuevo: sin cabecera), `refresh`, `/auth/me` y `/friends`.
**M20 🧪 Un usuario inexistente se guarda tal cual en el log** *(persiste)*: `mipassword-secreto-123`.
**M21 📖 Sin recuperación de contraseña, correo ni 2FA** *(persiste)*.
**M22 📖 RGPD** *(persiste y crece)*: sin borrado ni exportación de cuenta; ahora además se guardan IPs en `reports` y en la telemetría de errores, sin plazo.
**M23 📖 Registro sin edad mínima, términos ni aviso de privacidad** *(persiste)*.
**M24 📖 Logins correctos, registros, renovaciones de token y cambios de perfil no dejan rastro de IP** *(persiste; `TOKEN_ROTATED` no guarda IP)*.
**M25 📖 Granja de ELO con varias cuentas** *(persiste)*: el tope de 3 partidas/día es por pareja.
**M26 📖 El cliente vuelve a fijar la potencia del disparo.** `reconcileLagCompensatedPower` acepta el `firePower` del cliente dentro de ±0,24 de la carga medida. Un bot manda la potencia exacta y elimina el error de red: tiro perfecto en ranked. Los clientes normales ya envían su `chargeRatio` (`App.tsx:527`).
**M27 📖 Copias cortas y archivos abiertos.** Como mucho 42 h de historial, en el mismo disco y sin cifrar. La BD principal y `security.log` se crean con permisos por defecto (solo las copias van a 600).
**M28 📖 Redes compartidas sin hub.** `/api/hub-summary` y `/api/auth/me` limitan a 90/min por IP, y cada cliente consulta cada 10 s: a partir de ~15 jugadores tras una IP (colegio, CGNAT móvil) empiezan los 429.
**M29 🧪 El filtro de insultos se evade fácil.** Sin cambios: `m i e r d a`, `p u t a`, `mierdaaaa`, `gilipollassss`, `subnormall`.
**M30 🧪 La telemetría de balance se envenena sin autenticar.** 15 envíos falsos (cada uno de una IP) dejaron la bazuca en 3000 tiros y 150 000 de daño en `/api/admin/telemetry`. Con IPs rotando no hay techo, y son datos que usarás para equilibrar el juego.

---

## 🟡 Leves (58)

**Contraseñas y login**
- **L1 🧪** El nombre visible se corta a 18 unidades UTF-16 y rompe emojis (`a😀…` → `�`).
- **L2 🧪** El usuario se normaliza sin avisar: `Peña.Ñu` se guardó como `pea.u`.
- **L3 🧪** `juan.perez`, `juan_perez` y `juan-perez` coexisten.
- **L4 🧪** Se puede «cambiar» la contraseña por la misma.
- **L5 🧪** La contraseña puede contener el usuario (`Juan1234` para `juan`).
- **L6 📖** Las contraseñas no se normalizan (NFKC).
- **L7 📖** scrypt con parámetros por defecto y sin guardar versión del algoritmo.
- **L8 📖** `unconsumeOne` quita la **última** entrada del cubo (límite por IP del login y del admin), que puede ser de otra petición.
- **L9 📖** `AUTH_LOGIN_FAILED` no tiene throttle en el log.
- **L10 📖** Sin retraso progresivo ni aviso al titular tras muchos fallos.

**Sesiones y tokens**
- **L11 📖** Sin caducidad por inactividad (y con `refresh`, sin vida máxima: M2).
- **L12 📖** No hay lista de dispositivos ni cierre de una sola sesión ajena.
- **L13 📖** El 6.º login expulsa la sesión más antigua sin avisar.
- **L14 📖** El token se guarda en `localStorage` y `sessionStorage` durante 30 días.
- **L15 📖** La interfaz muestra `Usuario: @…` y, en solicitudes, un `@` vacío (`OnlineSocialPanels.tsx:258`).
- **L16 📖** Los campos de contraseña no llevan `autoComplete`.
- **L17 📖** JSON mal formado o cuerpo demasiado grande devuelven 500 (el manejador ignora `err.status`).
- **L18 📖** `/api/auth/refresh` no lo usa el cliente: superficie de ataque sin beneficio.
- **L19 📖** Cambiar la contraseña te expulsa también de tu propia partida en curso.
- **L20 📖** La lista de invitados revocados vive en memoria (4000 entradas) y se pierde al reiniciar.

**Baneos y moderación**
- **L21 🧪** Se acepta banear un id que no existe (`acc_noexiste_typo` → 201).
- **L22 📖** Banear una IPv6 banea todo su /64; en IPv4 con CGNAT, a cientos de personas.
- **L23 📖** Sin `durationMinutes`, el ban es permanente.
- **L24 📖** El motivo del ban no llega al usuario y no hay canal de apelación.
- **L25 📖** `listActiveBans` corta en 200 sin paginar.
- **L26 📖** El límite de 5 fallos/15 min de admin es por IP: tras un NAT compartido, fallos ajenos bloquean al admin real.
- **L27 📖** Restaurar una copia resucita sesiones revocadas, desbaneos y contraseñas antiguas.
- **L28 📖** Silenciar es solo del cliente (`localStorage`, 100 ids): no se sincroniza entre dispositivos y el servidor sigue enviando los mensajes.
- **L29 📖** `/api/friends/respond`, `DELETE /friends/:id` y `dismiss` no tienen límite de frecuencia.

**Nombres y texto**
- **L30 🧪** Falsos positivos del filtro de reservados: `Badminton`, `Oficialista`, `Staffordshire`, `Gm Pepe`, `Dev Ana` rechazados.
- **L31 📖** Un nombre reservado da un mensaje distinto del genérico: permite sondear la lista.
- **L32 📖** El nombre por defecto `Entrenador_XXXX` publica 4 de los 6 caracteres del código de amigo (quedan 1024 combinaciones).
- **L33 📖** Los empates del ranking se resuelven por nombre ascendente.
- **L34 📖** El grupo distingue cuenta/invitado por prefijo `acc_` y la sala por `isAccount`.

**Amigos, presencia y privacidad**
- **L35 📖** Un amigo puede llenar tus 10 invitaciones y desplazar las legítimas.
- **L36 📖** Sin límite de amigos; `/api/friends` devuelve la lista entera.
- **L37 📖** Rechazar no silencia: el otro puede reenviar al instante.
- **L38 📖** La presencia no se puede ocultar (los amigos ven sala y código).
- **L39 📖** No hay opción de salir del ranking público.
- **L40 📖** Los `acc_…` se envían a toda la sala y en el chat.
- **L41 📖** Abrir la cuenta en otra pestaña expulsa a la original a mitad de partida sin confirmar.
- **L42 📖** Los espectadores reciben el estado completo al instante, sin retardo contra *stream sniping*.
- **L43 📖** `/api/rooms` lista sin autenticar el nombre del anfitrión y el `roomId` de cada sala pública (la puerta de G2).

**Torneos, ranking y telemetría**
- **L44 📖** Los cruces del torneo salen del orden de entrada: el anfitrión decide quién pasa por BYE.
- **L45 📖** El resultado del torneo vive solo en memoria y no se puede verificar después.
- **L46 📖** `applySeasonSoftReset` y `applyInactivityDecay` tienen test pero nadie las llama: no hay reinicio de temporada ni decaimiento real.
- **L47 📖** `/api/telemetry/client-error`: el cliente envía `context`, `stack` y `ua`; el servidor lee `kind` y `source`. Todo llega como «error» sin contexto, pero con la IP.
- **L48 📖** `last_seen_at` se escribe y nadie lo usa: no se purgan cuentas inactivas.
- **L49 📖** `match_history`, `pair_daily_matches` y `reports` no se purgan nunca.

**Plataforma y despliegue**
- **L50 🧪** Colyseus responde a los preflight de `/api` reflejando **cualquier** `Origin` con `Allow-Credentials: true`. Express lo rechaza después con 403, pero la cabecera reflejada sigue ahí.
- **L51 📖** La CSP de `index.html` admite cualquier `https:`/`wss:` y `style-src 'unsafe-inline'`.
- **L52 📖** `SQLite synchronous=NORMAL`: un corte de luz puede perder el último ban o cambio de clave.
- **L53 📖** Sin versionado de esquema ni migraciones.
- **L54 📖** Todo el estado de límites, expulsiones y presencia vive en memoria: un reinicio lo pone a cero y no escala a más de un proceso.
- **L55 📖** Los cubos del limitador usan claves elegidas por el atacante y solo se podan cada hora.
- **L56 📖** systemd: no documenta permisos para `/etc/pokeworms/server.env` (contiene `ADMIN_API_KEY`) ni usa `PrivateTmp`/`ProtectHome`.
- **L57 📖** CI sin `npm audit` ni escaneo de secretos, y Node 22 en CI/Docker frente a Node 26 en desarrollo (`node:sqlite` es experimental).
- **L58 📖** El test de espectadores usa una sala con plazas libres: no detecta G2. Tampoco hay tests de `refresh`, del oráculo de `/api/health` ni de la fuerza bruta distribuida.

---

## Orden recomendado

1. **G2** (espectadores que ocupan plazas) y **G1** (límite por cuenta y lista grande de contraseñas).
2. **M1** (oráculo en `/api/health`), **M2** (vida máxima del token o quitar `refresh`) y **M3** (no reemitir invitados revocados).
3. **M14–M17**: Docker, guía y script de restauración, y la cabecera CORS (afectan a poder entrar y a recuperar cuentas).
4. **M4–M13** y **M26**.
5. Lo demás.

## Cómo se probó

Dos servidores locales aislados en los puertos 2599 y 2598, con BD en memoria y datos en una carpeta temporal fuera del proyecto. Los scripts están en esa carpeta temporal, no en el repositorio. Paré los servidores al terminar; `git status` sigue limpio salvo este informe.
