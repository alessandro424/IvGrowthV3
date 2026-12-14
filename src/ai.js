// IA (opcional, se activa con OPENAI_API_KEY): transcribe la grabación de Aircall con OpenAI y
// clasifica el resultado de la llamada. Aircall no da transcripts por API en nuestro plan (403).
// No se guarda el transcript completo: solo el resultado y un resumen de una frase.
import { config } from './config.js';
import { db } from './db.js';
import { freshRecordingUrl } from './aircall.js';

export const aiEnabled = () => Boolean(config.openai.key);

export const OUTCOMES = {
  no_contesta: 'No contesta / buzón',
  gatekeeper: 'Filtro (recepción, asistente)',
  no_interesado: 'No interesado',
  interesado: 'Interesado (pide info o mail)',
  volver_a_llamar: 'Volver a llamar',
  reunion_agendada: 'Reunión agendada',
  numero_erroneo: 'Número erróneo',
  otro: 'Otro',
};

const PROMPT = `Eres analista de llamadas en frío B2B de IVGrowth. Recibes el transcript de una llamada de un BDR.
Devuelve SOLO un JSON con:
- "outcome": uno de ${Object.keys(OUTCOMES).join(', ')}
- "interested": true si el contacto muestra interés (pide información, mail, propuesta o reunión), si no false
- "meeting_booked": true solo si se acuerda una reunión con fecha o se envía invitación
- "summary": una frase en español (máx. 25 palabras), sin datos personales del contacto
- "confidence": número entre 0 y 1`;

async function openai(pathname, init) {
  const res = await fetch(`https://api.openai.com/v1${pathname}`, {
    signal: AbortSignal.timeout(120e3),
    ...init,
    headers: { Authorization: `Bearer ${config.openai.key}`, ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function transcribe(audio) {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'call.mp3');
  form.append('model', config.openai.transcribeModel);
  form.append('language', 'es');
  return (await openai('/audio/transcriptions', { method: 'POST', body: form })).text;
}

async function classify(transcript) {
  const data = await openai('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.openai.model,
      response_format: { type: 'json_object' },
      temperature: 0,
      messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: transcript.slice(0, 20000) }],
    }),
  });
  const out = JSON.parse(data.choices[0].message.content);
  return {
    outcome: OUTCOMES[out.outcome] ? out.outcome : 'otro',
    interested: out.interested ? 1 : 0,
    meeting_booked: out.meeting_booked ? 1 : 0,
    summary: String(out.summary || '').slice(0, 300),
    confidence: Number(out.confidence) || null,
  };
}

export async function processPendingCalls() {
  const pending = db.prepare(`
    SELECT c.id FROM calls c LEFT JOIN call_ai a ON a.call_id = c.id
    WHERE c.direction = 'outbound' AND c.has_recording = 1 AND c.talk_seconds >= ? AND a.call_id IS NULL
    ORDER BY c.started_at DESC LIMIT ?`).all(config.openai.minTalkSeconds, config.openai.maxCallsPerSync);
  const save = db.prepare(`INSERT INTO call_ai(call_id, state, outcome, interested, meeting_booked, summary, confidence, error, updated_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(call_id) DO UPDATE SET state = excluded.state, outcome = excluded.outcome, interested = excluded.interested,
      meeting_booked = excluded.meeting_booked, summary = excluded.summary, confidence = excluded.confidence, error = excluded.error, updated_at = excluded.updated_at`);
  let done = 0;
  for (const { id } of pending) {
    try {
      const url = await freshRecordingUrl(id);
      if (!url) { save.run(id, 'sin_grabacion', null, null, null, null, null, null); continue; }
      const audio = Buffer.from(await (await fetch(url)).arrayBuffer());
      const r = await classify(await transcribe(audio));
      save.run(id, 'ok', r.outcome, r.interested, r.meeting_booked, r.summary, r.confidence, null);
      done++;
    } catch (e) {
      save.run(id, 'error', null, null, null, null, null, e.message.slice(0, 300));
    }
  }
  return done;
}
