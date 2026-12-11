# Trazabilidad BDR · Fase 1 (llamadas)

**IVGrowth · Mejoras Operativa BDR**
Origen: reunión *Mejoras Operativa BDR #2 (progress check)*, 11/12/2026 (Ismael Olmedo, Sarah Downing, Alex Alegría, Alessandro del Bellino).
Responsable de la construcción: Alessandro del Bellino.

---

## 1. Por qué hacemos esto

Hoy la operativa de los BDRs es una caja negra. Nadie ve de forma rápida lo que hace cada uno, y los problemas se descubren tarde y por casualidad: cuando un cliente se queja o el día de presentarle el informe final. Para saber cuánto llama cada BDR hay que exportar a mano el informe de Aircall de los lunes y pasarlo por ChatGPT.

En la reunión se acordaron tres retos:

1. **Homogeneizar las buenas prácticas** entre BDRs.
2. **Hacer visible el trabajo** de cada BDR, con transparencia total: todos ven lo que hacen todos.
3. Que esa información **sirva para la gestión y las performance reviews**, con datos y no de forma reactiva.

Aircall nos cuesta unos 12.000 € al año: lo mínimo es saber quién lo usa y cómo.

## 2. Qué es la Fase 1 y qué no

Se acordó ir por fases. **La Fase 1 es la más simple y la más rápida de sacar: actividad y output de los BDRs medidos a partir de las llamadas**, que es la acción con más peso y por la que principalmente se paga a un BDR.

| Entra en Fase 1 | Queda para después |
|---|---|
| Llamadas de Aircall por BDR y por proyecto | LinkedIn (HeyReach) y email (Instantly) |
| Reuniones agendadas (registro de Notion) como output | Dashboard por proyecto de cara al cliente («espejo» de la colaboración) |
| Interpretación de las llamadas con IA (interesado / no interesado / reunión) | Estado de campañas y de leads por proyecto, backlog del TAM |
| Estado de cada BDR frente a su KPI, con código de color | «IV Growth Brain»: un único cerebro con todos los canales conectados |
| Marcador del día, vista semanal e histórico | Cruzar cada número llamado con su contacto y empresa de Clay |
| Login con dos roles: administrador y BDR | Plan de incentivos y cultura BDR |
| | Envío de mensajes, resúmenes o alertas automáticas (fuera de alcance) |

> Sarah planteó que lo que de verdad aporta valor es tener los tres canales conectados. Lo dejamos como Fase 2. La Fase 1 se diseña ya para que añadir Instantly y HeyReach después solo sea sumar fuentes al mismo modelo de datos.

## 3. Qué tiene que hacer (funcionalidad)

### 3.1 Métricas acordadas

Pocas métricas, para no generar parálisis.

**Actividad (por BDR, por proyecto y por periodo)**

| Métrica | Definición | Fuente |
|---|---|---|
| Llamadas totales | Llamadas salientes realizadas | Aircall |
| Llamadas a números únicos | Llamadas salientes contando una sola vez cada número de destino en el periodo (si se repite el número no suma) | Aircall |
| Llamadas de más de 1 minuto | Llamadas con tiempo de conversación > 60 s | Aircall |
| Talk time total y medio por llamada | Tiempo de conversación (desde que descuelgan hasta que se cuelga), no la duración total con tono | Aircall |

**Output**

| Métrica | Definición | Fuente |
|---|---|---|
| Reuniones agendadas (*meetings booked*) | Filas del AE Meeting Tracker con Booking Date en el periodo; para llamadas, Canal = Cold o Warm Calling | Notion (AE Meeting Tracker) |
| Interesados por llamada | Llamadas en las que el contacto muestra interés aunque no haya reunión («mándame un mail») | IA sobre el transcript de la llamada |
| Llamadas con reunión según la IA | Llamadas en las que la IA detecta que se cerró una reunión | IA sobre el transcript |

El cruce de las dos últimas con Notion sirve de control: una reunión en Notion sin llamada que la respalde, o al revés, se marca para revisar.

### 3.2 Estado frente a KPI, no ranking por volumen

Cada BDR tiene un KPI distinto según su proyecto y su dedicación, así que **no se ordena a la gente por número de llamadas** (premiaría hacer 400 llamadas de 20 segundos). Se acordó:

- **Actividad mínima** por BDR y proyecto (como referencia se habló de 30 llamadas diarias por proyecto; el valor lo fija cada manager).
- **KPI de output** por BDR y proyecto (reuniones del periodo).
- **Estado con código de color**, con criterios de sí o no:

| Actividad mínima | KPI de output | Estado |
|---|---|---|
| Cumple | Cumple | 🟢 On track |
| No cumple | Cumple | 🟢 On track (el resultado manda) |
| Cumple | No cumple | 🟡 Hay actividad, falta resultado: revisar |
| No cumple | No cumple | 🔴 Off track |

- **Ranking solo por % de consecución de KPI** (por ejemplo, quién ha estado más semanas en KPI en las últimas N semanas). Es comparable entre BDRs con objetivos distintos.

### 3.3 Vistas

- **Marcador del día**: lo que pasa hoy, casi en tiempo real. Visible para todos los BDRs.
- **Vista semanal** y **vista histórica**, con filtro de fechas.
- **Filtros**: BDR, proyecto y periodo (los tres que Ismael considera más útiles).
- **Vista de administrador**: el detalle de cada BDR y de cada proyecto, la calidad del dato y la configuración.

### 3.4 Usuarios

- **Administrador**: todas las métricas en detalle, configuración de usuarios, KPIs y números.
- **BDR**: sus métricas en detalle y el scoreboard general con el ranking de todos (transparencia, acordado en la reunión).

### 3.5 Sin envíos automáticos

La herramienta **no envía mensajes, resúmenes ni alertas** (ni Google Chat, ni Slack, ni email). Cada persona consulta su panel. Las fuentes solo se leen: no se escribe en Aircall, Notion ni Drive.

## 4. Qué necesito de vuestro lado

Esto es lo que bloquea la construcción. Sin el punto 4.1 y 4.2 no hay Fase 1.

### 4.1 Aircall

- [x] **Credenciales de API de Aircall** (API ID + API Token): recibidas y probadas el 11/12/2026. Han pasado por el chat, así que hay que regenerarlas antes de ponerlas en Render, y guardarlas solo como variables de entorno.
- [ ] **Un número de Aircall por BDR y por proyecto** (hoy no se cumple: ver tabla más abajo). Es la única forma fiable de saber de qué proyecto es cada llamada, porque hoy Aircall solo muestra el número marcado, sin contacto ni empresa (se llama desde Clay). Ismael confirmó que asume el coste de los números.
- [ ] **Tabla de asignación** (la mantiene un manager): número de Aircall → BDR → proyecto → fecha de alta y de baja.
- [ ] **No usamos el módulo de IA de Aircall para interpretar** (decisión tomada): la interpretación y el razonamiento los hace OpenAI. **Transcripts: se ven en la app de Aircall, pero la API no los da.** Probado el 11/12/2026: `GET /calls/:id/transcription` (y `summary`, `action_items`, `sentiments` y `topics`) devuelve 403 en 32 llamadas contestadas de 8 BDRs distintos, también con `mode=async` y `mode=realtime`. El endpoint existe (no da 404) y el resto de la API funciona, así que es un bloqueo de permisos de la cuenta: según la documentación, la API de Conversation Intelligence solo se abre con el paquete AI Assist o AI Assist Pro.
  - **Acción:** preguntar a Aircall (account manager o soporte) qué hace falta para acceder por API a los transcripts que ya vemos en la app, y cuánto cuesta.
  - **Mientras tanto:** las grabaciones sí se descargan bien (MP3). Se descarga la grabación, OpenAI la transcribe y OpenAI la interpreta. Si Aircall abre el acceso, se usa su transcript y se ahorra la transcripción. Hace falta que **la grabación esté activada** en todos los números (en la última semana, 34 de 50 llamadas salientes de muestra tenían grabación).
- [ ] Confirmar que los BDRs **no comparten usuario de Aircall**.
- [ ] Las **etiquetas (tags) de Aircall no son fiables** y en algunos proyectos no existen. La Fase 1 no depende de ellas: el resultado lo saca la IA del transcript. Si en el futuro se estandarizan, se aprovechan.

#### Estado actual: números de Aircall y proyectos (consultado por API el 11/12/2026)

Cruce entre Aircall (`GET /numbers` y `GET /users`) y la hoja [Estructura Organizativa de Proyectos_IVGrowth](https://docs.google.com/spreadsheets/d/1T-MQfFJDa50xLPs-iVvzmEEvhWS3OHPZUj77b1IjLmE/edit) (pestaña *Project Allocation*). La cuenta tiene **13 números y 10 usuarios**. Cada número tiene un único usuario asignado.

| BDR (usuario Aircall) | Número Aircall (nombre · ID) | Proyectos según la hoja | ¿1 número = 1 proyecto? |
|---|---|---|---|
| Luis Bacaria | Nº CIC GALEO Y OGA · 1092549 · +34 604 56 34 60 | Galeo002, OGA003 | ❌ dos proyectos |
| Luis Bacaria | Good Rebels · 1397068 · +34 604 56 69 60 | Good Rebels002 | ✅ |
| Albert Ferrer | Nº VIRTUAL CAVE y GAIN DYNAMICS · 1120228 · +34 604 56 36 56 | Virtual Cave002, Gain Dynamics004 | ❌ dos proyectos |
| Albert Ferrer | Nº IVGROWTH - Albert Ferrer · 1092550 · +34 604 56 34 61 | IVGrowth · All in (interno) | ✅ |
| Adrià Trullols | Nº IVGROWTH - Adrià Trullols · 1183509 · +34 604 56 39 81 | OGA003, Ondaloop001, QOOQER001 | ❌ tres proyectos en un número con nombre de IVGrowth |
| José Manuel Floriano | Nº FIRA · 1183505 · +34 604 56 39 80 | Fira BESTE, Fira PWS | ❌ dos proyectos (mismo cliente) |
| José Manuel Floriano | Jose Manuel Floriano · 1399887 · +34 604 56 69 75 | Virtual Cave002 (por confirmar) | ❓ |
| Arantxa Valero | Nº ROYMO y EASOR - Arantxa · 1092551 · +34 604 56 34 59 | Roymo003 (en la hoja no aparece en Easor) | ❌ dos proyectos |
| Elvira Cáceres | Nº EASOR - Elvira Cáceres · 1345373 · +34 604 56 62 58 | Easor002 | ✅ |
| Maialen Huertas | Maialen Number · 1394319 · +34 604 56 69 49 | Easor002 | ❓ nombre sin proyecto |
| Maialen Huertas | Maialen numero 2 · 1433691 · +34 604 56 73 32 | ¿? | ❓ nombre sin proyecto |
| Elena Caballero | Elena Caballero · 1441068 · +34 604 56 73 94 | ¿Easor002 o Substrate AI (Canal)? La hoja pone «EC», que puede ser Elena o Elvira | ❓ |
| Iván Nadador | Nº RINGTEACHER · 1183467 · +34 604 56 39 79 | Ringteacher no está en la hoja | ❓ |
| Ismael Olmedo | (sin número propio) | Manager | — |
| Marina Martínez (MM) | sin usuario en Aircall todavía | Substrate AI (Enterprise) | — |

Iniciales de la hoja resueltas con Aircall: AV = Arantxa Valero, MH = Maialen Huertas. Managers: SD = Sarah Downing, AA = Alex Alegría, JD = Juan de la Torre, IO = Ismael Olmedo, AB = Alessandro del Bellino. Sin resolver: MA.

**Lo que hay que hacer para tener 1 número por BDR y proyecto:**

1. Separar los cinco números compartidos: Galeo / OGA (Luis), Virtual Cave / Gain Dynamics (Albert), OGA / Ondaloop / QOOQER (Adrià), BESTE / PWS (José Manuel) y Roymo / Easor (Arantxa). Son unos 7 números nuevos.
2. Renombrar en Aircall los números que llevan nombre de persona («Maialen Number», «Maialen numero 2», «Elena Caballero», «Jose Manuel Floriano») con la convención `Nº <PROYECTO> - <BDR>`.
3. Aclarar si «EC» en la hoja es Elvira o Elena en cada fila, y dónde encajan Ringteacher (Iván) y los números de Maialen.
4. Dar de alta a Marina en Aircall con su número de Substrate.
5. Llevar la tabla `numero → BDR → proyecto` con fecha de alta y de baja, porque los números cambian de proyecto con el tiempo.

Mientras se hace, el dashboard puede funcionar ya **por BDR** (todo sale por usuario de Aircall). El reparto **por proyecto** solo será fiable en los números que ya son de un único proyecto.

### 4.2 Notion (registro de reuniones)

- [x] **Token de integración de Notion**: recibido y probado el 11/12/2026 (pasó por el chat: regenerar antes de producción).
- [x] **Base de datos**: *AE Meeting Tracker* (`19f8ed0a-a560-8096-8cdf-f1146b0ec18e`), dentro de la página [3. Analytics Dashboard - All Clients](https://www.notion.so/3-Analytics-Dashboard-All-Clients-19f8ed0aa56080aa9093cc09503a4cd7). La otra tabla de esa página es una vista enlazada de la misma base; la API no la lee y no hace falta.
- [x] **Reglas de uso**: las define el [SOP: Reporting y Resultados - Medición de KPIs en IVGrowth](https://docs.google.com/document/d/1lmySEIki6ZhXxLkLxJIpdo-nanQKpCy_po3KsfOsg7I/edit). El BDR rellena a diario los datos de la reunión agendada; el manager rellena cada semana el estado y la cualificación.

#### Cómo se interpreta cada campo (según el SOP)

| Campo de Notion | Quién / cuándo | Uso en el dashboard |
|---|---|---|
| Account Executive (persona) | BDR, diario | **BDR** que agendó. Se cruza con el usuario de Aircall por nombre o email |
| Client (desplegable) | BDR, diario | **Proyecto**. Se cruza con el número de Aircall y la hoja de asignación |
| Booking Date | BDR, diario | **Fecha que cuenta para «meetings booked»** (semana y día) |
| Meeting Date | BDR, diario | Fecha de la reunión; con Booking Date da el tiempo entre agendar y celebrar |
| Canal | BDR, diario | Cold Calling, Warm Calling, Outbound Email, Inbound Email, Linkedin. **Cold + Warm Calling = output de llamadas** de la Fase 1 |
| Meeting Type | BDR, diario | Estrategia (Workshop, Venta Directa, Entrevista…) |
| Lead Phone Number | BDR, diario | Para cruzar la reunión con la llamada de Aircall que la generó |
| Meeting Status | Manager, semanal | Scheduled, Completed, Cancelled, No-show: **show-up** |
| Cuenta Target (Facturación +10M) | Manager, semanal | **ICP fit** |
| Interlocutor Válido | Manager, semanal | **BP fit** |
| Momento Correcto, Tomador de Decisión Final, Oportunidad cualificada | Manager, semanal/mensual | Calidad de la oportunidad (Fase 2) |
| Stage Actual | Manager, semanal | Avance tras la reunión inicial (Fase 2) |

Definiciones que usa el dashboard:

- **Meeting booked** = fila con Booking Date en el periodo, del BDR y proyecto correspondientes. Para el output de llamadas, solo Canal = Cold Calling o Warm Calling.
- **Qualified Lead (QL)**, como lo define la hoja de asignación (ICP fit + BP fit + show up) = Cuenta Target = Si **y** Interlocutor Válido = Si **y** Meeting Status = Completed.
- **Consecución de KPI** = meetings booked (y QLs cuando el dato exista) de la semana ÷ KPI semanal de la hoja de asignación para ese BDR y proyecto.

#### Estado real de los datos (reuniones agendadas desde el 1/10/2026, consultado el 11/12/2026)

- **505 reuniones.** Por canal: 346 Cold Calling, 104 Outbound Email, 30 Warm Calling, 11 Inbound Email, 5 Linkedin y 9 sin canal. Las llamadas generan el 75 %.
- **Meeting Status casi no se actualiza**: 487 Scheduled, 16 Completed, 2 Cancelled y 0 No-show. Hoy **no se puede medir el show-up ni los QLs**: el manager tiene que actualizar el estado cada semana, como pide el SOP.
- **Cualificación incompleta**: Cuenta Target e Interlocutor Válido están rellenos en unas 130 de 505; Stage Actual en 39.
- **Lead Phone Number vacío en 350 de 505.** Sin teléfono no se puede comprobar con Aircall que la reunión salió de una llamada. Propuesta: que sea obligatorio cuando el canal sea Cold o Warm Calling.
- **BDRs en Notion vs Aircall**: coinciden los 8 BDRs (José Manuel aparece como «jmfloriano»). Hay 8 filas con una persona que la API no resuelve (probablemente un usuario dado de baja) y 5 de Sarah Downing.
- **Proyectos**: los clientes de Notion cubren los de la hoja de asignación (Padel World Summit = Fira PWS). Aparecen también **CIC** y **Ringteacher**, que coinciden con los números de Aircall «CIC GALEO Y OGA» y «RINGTEACHER» pero no están en la hoja.
- Solo 13 de 505 filas se crearon después de su Booking Date: el registro diario se cumple.

Lo que hay que pedir a los managers para que el output sea fiable:

- [ ] Actualizar **Meeting Status** de todas las reuniones pasadas y mantenerlo cada semana.
- [ ] Rellenar **Cuenta Target** e **Interlocutor Válido** en todas las reuniones.
- [ ] Hacer obligatorio **Lead Phone Number** en reuniones de llamada.
- [ ] Revisar las 8 filas con un usuario que no se resuelve.

### 4.3 KPIs y reglas

- [ ] **KPIs por BDR y proyecto**: actividad mínima diaria o semanal y reuniones objetivo del periodo.
- [ ] **Lista de BDRs y managers**, con el proyecto de cada uno y quién es el manager de cada proyecto.
- [ ] Confirmar las **definiciones** de la sección 3.1 (sobre todo «llamada de más de 1 minuto» medida como conversación y no como duración total).

### 4.4 IA

- [ ] **Clave de API de OpenAI** de la empresa (o uso la mía y se refactura). Un modelo barato basta para clasificar transcripts.
- [ ] Validar las **categorías de resultado** de una llamada: no contesta / buzón · no interesado · interesado (pide info o mail) · reunión agendada · número erróneo · volver a llamar.
- [ ] Visto bueno de **privacidad**: los transcripts salen a un proveedor externo para clasificarse. Guardamos solo el resultado y un resumen corto, no el transcript entero.

### 4.5 Infraestructura

- [ ] **Repositorio en GitHub** de la organización de IVGrowth y acceso para mí.
- [ ] **Cuenta de Render** de la empresa (o la uso yo y se refactura).

## 5. APIs y datos (detalle técnico)

### 5.1 Aircall API (v1)

- Base: `https://api.aircall.io/v1`, autenticación Basic con `API_ID:API_TOKEN`.
- **Límite: 60 peticiones por minuto para toda la cuenta.** Por eso no se puede consultar Aircall en directo cada vez que alguien abre el dashboard: hay que sincronizar y guardar.

| Endpoint | Para qué |
|---|---|
| `GET /calls?from=&to=&per_page=50&order=asc` | Histórico y sincronización incremental de llamadas (paginado; la dirección se filtra en código) |
| `GET /calls/:id` | Detalle de una llamada |
| `GET /users` | BDRs (usuarios de Aircall) |
| `GET /numbers` | Números de la cuenta, para mapear número → proyecto |
| `recording` de cada llamada (URL del MP3, válida 1 hora) | Audio que se manda a OpenAI para transcribirlo |
| `GET /calls/:id/transcription` | 403 en nuestra cuenta aunque el transcript se ve en la app; pendiente de que Aircall abra el acceso |
| Webhooks `call.ended` (y `call.created`, `call.answered`, `call.tagged`) | Marcador del día casi en tiempo real sin gastar peticiones |

Campos que usamos de cada llamada: `id`, `direction`, `status`, `started_at`, `answered_at`, `ended_at`, `duration`, `raw_digits` (número llamado), `user` (BDR), `number` (número de Aircall → proyecto), `missed_call_reason`, `recording`, `tags`.

Cálculos:
- **Talk time** = `ended_at − answered_at` (si no hay `answered_at`, 0). `duration` incluye el tono y no sirve para esto.
- **Llamada conectada** = tiene `answered_at`.
- **Llamada > 1 min** = talk time > 60 s.
- **Número único** = `raw_digits` normalizado a E.164, contado una vez por BDR y periodo.

> Probado: el endpoint de transcripción responde 403 en nuestra cuenta aunque el transcript se ve en la app (el acceso por API requiere AI Assist). Se usa la grabación: la URL de `recording` dura 1 hora, así que el audio se descarga en el momento de sincronizar. Si algún día se contrata AI Assist, basta con pedir el transcript a Aircall y saltarse la transcripción de OpenAI.
>
> Volumen de referencia: 796 llamadas (entrantes y salientes) en los últimos 7 días. Paginado de 50 en 50 son 16 peticiones, muy lejos del límite de 60 por minuto.
>
> **Ojo:** `GET /calls` ignora el filtro `direction` (con `direction=outbound` devuelve también entrantes). La dirección se filtra en nuestro código.
>
> **Ya existe un webhook** en la cuenta: `call.ended` hacia un escenario de Make. No hay que tocarlo; Aircall admite varios webhooks, así que el nuestro se añade aparte.
>
> Autenticación: Basic con el **API ID como usuario y el API Token como contraseña**. Hacen falta los dos.

### 5.2 Notion API

- `POST /v1/databases/19f8ed0a-a560-8096-8cdf-f1146b0ec18e/query` con filtro por `Booking Date` (y por `last_edited_time` para recoger los cambios de estado que hace el manager), cada 15 minutos.
- Mapeo BDR de Notion → usuario de Aircall por nombre o email (José Manuel aparece como «jmfloriano»).
- Mapeo Client de Notion → proyecto de la hoja de asignación (por ejemplo, Padel World Summit = Fira PWS).

### 5.3 OpenAI

- Solo para llamadas conectadas de más de X segundos (no tiene sentido gastar en buzones).
- Paso 1, transcripción: el audio de la grabación va al modelo de transcripción de OpenAI, mientras Aircall no abra su transcript por API.
- Paso 2, interpretación: el transcript va a un modelo barato de OpenAI que razona el resultado de la llamada.
- Entrada del paso 2: transcript. Salida en JSON: `resultado` (una de las categorías de 4.4), `interesado` (sí/no), `reunion_agendada` (sí/no), `resumen` (una frase), `confianza`.
- Se procesa una vez por llamada y se guarda: no se vuelve a pagar al recargar.

### 5.4 Arquitectura propuesta

En la reunión dije que no haría falta backend y que bastaba un deploy en Render. Lo corrijo: **hace falta un backend mínimo**, por tres motivos:

1. Las claves de Aircall, Notion y OpenAI **no pueden ir en un frontend** público: cualquiera las vería.
2. El límite de 60 peticiones por minuto de Aircall obliga a **sincronizar y guardar**, no a consultar en directo.
3. El histórico, las vistas semanales y el % de semanas en KPI necesitan **datos guardados**.

Sigue siendo ligero y cabe todo en Render:

```
Aircall ──sync cada 10 min────▶ ┐
Notion ───sync cada 10 min────▶ │
Sheets ───sync (opcional)─────▶ ├─▶ API pequeña (Render) ──▶ SQLite en disco (v1)
OpenAI ◀──audio → transcript ──┘                 │
          → clasificación                         └─▶ Frontend (login + dashboard)
```

Tablas principales: `bdrs`, `proyectos`, `numeros` (número → BDR → proyecto, con vigencia), `llamadas`, `clasificacion_llamada`, `reuniones`, `kpis` (BDR × proyecto × periodo).

## 6. Frontend (siguiente paso)

Se construye después de tener los datos fluyendo. Primera propuesta de pantallas:

1. **Marcador del día**: tarjeta por BDR con llamadas, únicas, > 1 min, talk time, reuniones y su color de estado.
2. **Semana / histórico**: tabla con filtros BDR, proyecto y periodo, y ranking por % de consecución de KPI.
3. **Ficha de BDR**: evolución, llamadas de la semana con el resultado de la IA y el detalle de cada una.
4. **Proyectos y calidad del dato (admin)**: reuniones por cliente frente al KPI y lo que falta corregir en Notion y Aircall.
5. **Configuración (admin)**: números → BDR → proyecto, KPIs y umbrales.

Acceso con login (email y contraseña en la v1; Google de la empresa más adelante) y dos roles: administrador y BDR.

## 7. Decisiones abiertas

- Valor de la actividad mínima diaria (la v1 usa 30 llamadas por día laborable, editable por BDR).
- Acceso por API a los transcripts de Aircall: qué pide Aircall y si compensa frente a transcribir con OpenAI.
- Fecha objetivo de la Fase 1.

## 8. Primeros pasos

1. Recibir credenciales de Aircall y Notion, y la tabla número → BDR → proyecto.
2. Sincronizar el histórico de llamadas de Aircall y validar las métricas con el informe que Ismael recibe los lunes.
3. (Opcional) Webhook de entrada `call.ended` de Aircall si hace falta más inmediatez que la sincronización cada 10 minutos.
4. Clasificación con IA sobre una muestra y validarla a mano con un manager.
5. Cargar KPIs y montar el frontend. **Hecho en la v1** (ver README del repositorio).
