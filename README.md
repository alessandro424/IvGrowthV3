# IVGrowth · Trazabilidad BDR (Fase 1)

Panel interno de actividad y output de los BDRs, basado en llamadas. Nace de la reunión «Mejoras Operativa BDR #2» (11/12/2026). Requisitos y decisiones en [docs/trazabilidad-bdr-fase1.md](docs/trazabilidad-bdr-fase1.md).

## Qué hace

- **Login** con email y contraseña y dos roles:
  - **Administrador**: scoreboard completo, ficha de cada BDR, proyectos, calidad del dato, configuración (usuarios, BDRs, KPIs, números de Aircall, festivos) y sincronización.
  - **BDR**: sus métricas en detalle y el scoreboard general (ranking de todos, sin el detalle de los demás).
- **Fuentes** (solo lectura, sincronización cada 10 minutos):
  - **Aircall**: usuarios, números y llamadas salientes.
  - **Notion**: reuniones del AE Meeting Tracker (SOP de Reporting y Resultados).
  - **Google Sheets** (opcional): hoja «Estructura Organizativa de Proyectos» para los KPIs semanales. Sin cuenta de servicio se usa la carga inicial de `config/seed.json`, tomada de esa hoja el 11/12/2026.
  - **OpenAI** (opcional): transcribe la grabación de las llamadas de más de 1 minuto y clasifica el resultado. La API de transcripts de Aircall da 403 sin AI Assist.
- **No envía mensajes**: ni resúmenes, ni alertas, ni avisos por Google Chat, Slack o email.

## Métricas

| Métrica | Definición |
|---|---|
| Llamadas | Salientes de Aircall del BDR en el periodo |
| Números únicos | Teléfonos distintos llamados |
| Conectadas | Llamadas con `answered_at` |
| Conversaciones > 1 min | Talk time > 60 s (talk time = `ended_at − answered_at`; `duration` incluye el tono) |
| Reuniones | Filas del AE Meeting Tracker con Booking Date en el periodo, sin Inbound Email. «Por llamada» = Canal Cold o Warm Calling |
| QL | Cuenta Target = Si, Interlocutor Válido = Si y Meeting Status = Completed |
| Objetivo | Suma de los KPI semanales del BDR × días laborables del periodo ÷ 5 |
| Actividad mínima | Llamadas/día laborable (30 por defecto, editable en general o por BDR) |

**Estado** (acordado en la reunión): KPI cumplido → *En objetivo* (aunque no llegue a la actividad mínima). Actividad mínima sin KPI → *Revisar*. Ni una ni otro → *Por debajo*. El **ranking** es por % de consecución del KPI, no por volumen.

Los días se cuentan en hora de Madrid. Los festivos nacionales vienen precargados y se editan en Configuración → Ajustes.

## Arrancar en local

Necesita **Node 22.13 o superior** (usa el módulo nativo `node:sqlite`; no hay dependencias que instalar).

```powershell
Copy-Item .env.example .env
```

Rellena `.env` (Aircall, Notion y el primer administrador) y:

```powershell
npm start
```

Abre http://localhost:3000. Al arrancar sincroniza 60 días de Aircall y 120 de Notion (unos 4 minutos la primera vez por el límite de 60 peticiones/minuto de Aircall).

Otros comandos:

```powershell
npm run sync
```

```powershell
npm run create-admin -- email@ivgrowth.com "Nombre"
```

```powershell
npm test
```

## Portales

| | Portal Admin (barra oscura) | Portal BDR (barra clara) |
|---|---|---|
| Scoreboard | Completo, con detalle de cada BDR | Ranking del equipo, sin detalle de los demás |
| Métricas individuales | Las de todos | Solo las suyas |
| Proyectos, calidad del dato, usuarios, KPIs, sincronización | Sí | No (la API responde 403) |

## Estado de los datos

El admin ve en el scoreboard de dónde sale cada dato, cuándo se leyó por última vez y qué falla, y puede pulsar **Sincronizar ahora**. En **Sincronización** está el historial de lecturas y el botón para recargar todo el histórico. Los BDRs solo ven cuándo se actualizaron los datos.

La primera carga trae antes los últimos 7 días y las reuniones; el histórico entra después, semana a semana, y continúa donde iba si el servicio se reinicia (con disco persistente).

## Dar acceso a los BDRs

`BDR_EMAIL`, `BDR_PASSWORD` y `BDR_LINK` crean al arrancar un primer usuario BDR. Para el resto:

Configuración → Usuarios → **Crear acceso a todos los BDRs**. Genera una contraseña por BDR y la muestra una sola vez para que se la pases. Cada uno puede cambiarla desde el menú lateral.

## Desplegar en Render

`render.yaml` define un servicio web con disco persistente (`/var/data`) para la base SQLite. En Render: New → Blueprint → este repositorio, y rellena las variables marcadas como secretas (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `AIRCALL_API_ID`, `AIRCALL_API_TOKEN`, `NOTION_TOKEN` y, si se usan, `GOOGLE_SERVICE_ACCOUNT_JSON` y `OPENAI_API_KEY`). `SESSION_SECRET` se genera solo.

**Las claves nunca van en el código ni en el repositorio.** Las credenciales de Aircall y Notion compartidas durante el desarrollo deben regenerarse antes de producción.

## Estructura

```
server.js            servidor HTTP (API + estáticos, cabeceras de seguridad)
src/config.js        variables de entorno
src/db.js            esquema SQLite
src/auth.js          scrypt, cookie de sesión firmada, límite de intentos
src/aircall.js       usuarios, números y llamadas (respeta 60 req/min)
src/notion.js        reuniones del AE Meeting Tracker
src/sheets.js        hoja de asignación (cuenta de servicio, opcional)
src/ai.js            grabación → transcripción → clasificación (opcional)
src/metrics.js       scoreboard, ficha de BDR, proyectos, calidad del dato
src/routes.js        API y permisos por rol
src/sync.js          orquestador de sincronizaciones
public/              frontend (HTML, CSS y JS sin build) con la marca IVGrowth
config/seed.json     proyectos, BDRs, KPIs y números de la carga inicial
docs/                documento de requisitos de la Fase 1
```

## Pendiente de decidir

- Valor real de la **actividad mínima diaria** (la v1 usa 30).
- **EC** aparece dos veces en Easor (KPI 4 y 8): la v1 asigna 8 a Elvira Cáceres y 4 a Elena Caballero. Confirmar.
- KPI de Maialen Huertas, Iván Nadador y de los proyectos sin KPI en la hoja.
- Números compartidos entre proyectos: con ellos no se pueden repartir las llamadas por cliente.
- Que los managers actualicen Meeting Status, Cuenta Target e Interlocutor Válido en Notion: sin ellos no hay show-up ni QL.

---

IVGrowth · Estrategias Go-To-Market B2B
