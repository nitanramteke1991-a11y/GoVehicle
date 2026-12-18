export async function handleRequest(request, env = {}) {
  return new Response(JSON.stringify({ error: "Not implemented" }), {
    status: 501,
    headers: { "content-type": "application/json" }
  });
}

export default { fetch: handleRequest };
