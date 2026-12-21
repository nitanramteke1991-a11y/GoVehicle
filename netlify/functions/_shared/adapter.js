'use strict';

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(payload)
  };
}

function createNetlifyHandler(apiHandler) {
  return async function netlifyHandler(event = {}) {
    const method = event.httpMethod || event.requestContext?.http?.method || 'GET';
    const headers = {};
    for (const [name, value] of Object.entries(event.headers || {})) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(',') : String(value);
    }

    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64')
      : Buffer.from(event.body || '', 'utf8');

    if (method === 'POST' && !String(headers['content-type'] || '').toLowerCase().includes('application/json')) {
      return jsonResponse(415, { error: 'Content-Type must be application/json.' });
    }

    let body = {};
    if (rawBody.length) {
      try {
        body = JSON.parse(rawBody.toString('utf8'));
      } catch (_) {
        return jsonResponse(400, { error: 'Request body must contain valid JSON.' });
      }
    }

    const req = { method, headers, body, rawBody };
    let statusCode = 200;
    let responseHeaders = {};
    let responseBody = '';
    const res = {
      status(code) { statusCode = code; return this; },
      setHeader(name, value) { responseHeaders[name.toLowerCase()] = value; return this; },
      end(value) { responseBody = value === undefined ? '' : String(value); }
    };

    try {
      await apiHandler(req, res);
      return {
        statusCode,
        headers: { 'cache-control': 'no-store', ...responseHeaders },
        body: responseBody
      };
    } catch (error) {
      return jsonResponse(error.status || 500, {
        error: error.status ? error.message : 'Request could not be completed.'
      });
    }
  };
}

module.exports = { createNetlifyHandler, jsonResponse };
