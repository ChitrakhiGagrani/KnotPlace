const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const CORS_ALLOWED_ORIGIN = process.env.CORS_ALLOWED_ORIGIN || '*';
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': CORS_ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Edit-Token',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
};

const VALID_KINDS = new Set(['door', 'window', 'heater', 'pillar', 'mandap']);
const VALID_WALLS = new Set(['north', 'south', 'east', 'west', 'interior']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

function logEvent(payload) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      ...payload,
    })
  );
}

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeMimeType(rawMime, dataUrlMime) {
  const candidate = String(dataUrlMime || rawMime || 'image/jpeg')
    .trim()
    .toLowerCase();
  if (candidate === 'image/jpg') return 'image/jpeg';
  return candidate;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    estimated_room_shape: {
      type: 'STRING',
      enum: ['rectangular', 'L-shaped'],
    },
    estimated_width_m: {
      type: 'NUMBER',
    },
    estimated_length_m: {
      type: 'NUMBER',
    },
    objects: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: {
            type: 'STRING',
            enum: ['door', 'window', 'heater', 'pillar', 'mandap'],
          },
          norm_x: { type: 'NUMBER' },
          norm_y: { type: 'NUMBER' },
          wall: {
            type: 'STRING',
            enum: ['north', 'south', 'east', 'west', 'interior'],
          },
          label: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
        },
        required: ['kind', 'norm_x', 'norm_y', 'wall', 'label', 'confidence'],
      },
    },
  },
  required: ['estimated_room_shape', 'estimated_width_m', 'estimated_length_m', 'objects'],
};

export async function handler(event) {
  const startedAt = Date.now();
  const method = event?.httpMethod?.toUpperCase() || 'POST';

  if (method === 'OPTIONS') {
    return jsonResponse(200, { ok: true });
  }
  if (method !== 'POST') {
    return jsonResponse(405, { error: `Method ${method} not supported on /scan-room.` });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    logEvent({
      event: 'scan_room_error',
      durationMs: Date.now() - startedAt,
      status: 500,
      reason: 'missing_gemini_api_key',
    });
    return jsonResponse(500, {
      error: 'GEMINI_API_KEY is not configured on ScanRoomFunction.',
    });
  }

  let body;
  try {
    body = event?.body ? JSON.parse(event.body) : {};
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const rawBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  if (!rawBase64) {
    return jsonResponse(400, { error: 'imageBase64 is required.' });
  }

  let dataUrlMime = null;
  let cleanBase64 = rawBase64;
  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,(.+)$/is);
  if (dataUrlMatch) {
    dataUrlMime = dataUrlMatch[1];
    cleanBase64 = dataUrlMatch[2].replace(/\s+/g, '');
  } else {
    cleanBase64 = rawBase64.replace(/\s+/g, '');
  }

  const mimeType = normalizeMimeType(body?.mimeType, dataUrlMime);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return jsonResponse(400, {
      error: `Unsupported mimeType "${mimeType}". Use image/jpeg, image/png, or image/webp.`,
    });
  }

  let decodedBytes;
  try {
    decodedBytes = Buffer.from(cleanBase64, 'base64');
  } catch {
    return jsonResponse(400, { error: 'Invalid base64 image payload.' });
  }

  if (!decodedBytes || decodedBytes.length === 0) {
    return jsonResponse(400, { error: 'Empty image payload.' });
  }
  if (decodedBytes.length > MAX_IMAGE_BYTES) {
    return jsonResponse(400, {
      error: `Image exceeds ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB decoded limit.`,
    });
  }

  const roomWidth = clamp(body?.roomWidth, 8, 60, 28);
  const roomDepth = clamp(body?.roomDepth, 8, 60, 24);

  const prompt = [
    'Analyze this photo of an indoor or semi-enclosed wedding banquet hall, lawn tent, or event room.',
    `Assume a top-down 2D floor plan view where norm_x (0.0=west/left to 1.0=east/right) and norm_y (0.0=north/top to 1.0=south/bottom) map onto an estimated hall around ${roomWidth}m wide by ${roomDepth}m deep.`,
    'Identify all visible venue elements:',
    '- "door": entrances, exits, main gates, foyer openings',
    '- "window": large glass panes, openable windows, veranda arches, cold draught openings',
    '  Distinguish real glass windows from sunlight reflections or window-shaped light patches cast onto solid painted walls; do NOT label sunlit reflections on solid walls as windows.',
    '- "heater": patio heaters, heating lamps, fireplaces, bonfires',
    '- "pillar": structural columns or pillars inside the hall',
    '- "mandap": wedding stage, mandap canopy, floral ceremonial focal platform',
    'For each detected element, estimate its normalized top-down position (norm_x, norm_y in 0.0..1.0), which wall it belongs to ("north", "south", "east", "west", or "interior"), a concise label, and confidence (0.0..1.0).',
    'Also estimate whether the room shape is "rectangular" or "L-shaped", plus estimated_width_m and estimated_length_m in meters.',
  ].join('\n');

  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    GEMINI_MODEL
  )}:generateContent`;

  try {
    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(24_000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inline_data: {
                  mime_type: mimeType,
                  data: cleanBase64,
                },
              },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });

    const geminiText = await geminiRes.text();
    let geminiPayload = null;
    try {
      geminiPayload = geminiText ? JSON.parse(geminiText) : null;
    } catch {
      geminiPayload = null;
    }

    if (!geminiRes.ok) {
      const apiErr =
        geminiPayload?.error?.message || `Gemini API returned HTTP ${geminiRes.status}.`;
      logEvent({
        event: 'scan_room_upstream_error',
        durationMs: Date.now() - startedAt,
        status: 502,
        upstreamStatus: geminiRes.status,
      });
      return jsonResponse(502, { error: apiErr });
    }

    const candidateText =
      geminiPayload?.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim() || '';

    if (!candidateText) {
      logEvent({
        event: 'scan_room_empty',
        durationMs: Date.now() - startedAt,
        status: 502,
      });
      return jsonResponse(502, {
        error: 'Gemini Vision returned an empty response for this image.',
      });
    }

    let parsed;
    try {
      parsed = JSON.parse(candidateText);
    } catch {
      logEvent({
        event: 'scan_room_parse_error',
        durationMs: Date.now() - startedAt,
        status: 502,
      });
      return jsonResponse(502, {
        error: 'Gemini Vision returned malformed JSON.',
      });
    }

    const estimatedRoomShape =
      parsed?.estimated_room_shape === 'L-shaped' ? 'L-shaped' : 'rectangular';
    const estimatedWidthM = Math.round(clamp(parsed?.estimated_width_m, 10, 50, roomWidth) * 2) / 2;
    const estimatedLengthM =
      Math.round(clamp(parsed?.estimated_length_m, 10, 50, roomDepth) * 2) / 2;

    const rawObjects = Array.isArray(parsed?.objects) ? parsed.objects.slice(0, 40) : [];
    const objects = rawObjects
      .filter((obj) => obj && VALID_KINDS.has(obj.kind))
      .map((obj, idx) => {
        const kind = obj.kind;
        const normX = Number(clamp(obj.norm_x, 0, 1, 0.5).toFixed(4));
        const normY = Number(clamp(obj.norm_y, 0, 1, 0.5).toFixed(4));
        const wall = VALID_WALLS.has(obj.wall) ? obj.wall : 'interior';
        const label =
          typeof obj.label === 'string' && obj.label.trim()
            ? obj.label.trim().slice(0, 48)
            : kind.charAt(0).toUpperCase() + kind.slice(1);
        const confidence = Number(clamp(obj.confidence, 0, 1, 0.75).toFixed(2));

        return {
          id: `scan-${idx}`,
          kind,
          label,
          normX,
          normY,
          x: Number((normX * estimatedWidthM).toFixed(2)),
          y: Number((normY * estimatedLengthM).toFixed(2)),
          wall,
          confidence,
        };
      });

    const durationMs = Date.now() - startedAt;
    logEvent({
      event: 'scan_room',
      durationMs,
      status: 200,
      model: GEMINI_MODEL,
      roomShape: estimatedRoomShape,
      objectCount: objects.length,
    });

    return jsonResponse(200, {
      estimatedRoomShape,
      estimatedWidthM,
      estimatedLengthM,
      model: GEMINI_MODEL,
      durationMs,
      objects,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    logEvent({
      event: 'scan_room_error',
      durationMs: Date.now() - startedAt,
      status: isTimeout ? 504 : 500,
      reason: isTimeout ? 'timeout' : 'exception',
    });
    return jsonResponse(isTimeout ? 504 : 500, {
      error: isTimeout
        ? 'Gemini Vision request timed out. Try a smaller photo.'
        : 'Failed to scan room photo.',
    });
  }
}
