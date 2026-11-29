/**
 * A small MCP server (modelcontextprotocol.io) over Streamable HTTP, for /mcp: stateless and
 * read-only, so each POST is answered on its own with JSON, with no sessions and no event stream.
 * It handles initialize, ping, tools/list and tools/call; the tools are in src/lib/mcp-tools.mjs.
 * Plain JavaScript, so the tests run it in Node (scripts/mcp.test.mjs).
 */

/** The protocol versions it speaks, newest first: it answers initialize with the client's if it's here, else the newest */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

/**
 * @typedef {{ content: { type: 'text', text: string }[], isError?: boolean }} ToolResult
 * @typedef {{
 *   name: string,
 *   title: string,
 *   description: string,
 *   inputSchema: Record<string, unknown>,
 *   run: (args: Record<string, unknown>) => Promise<string>,
 * }} Tool A tool returns its answer as text (Markdown); throwing a ToolError reports a problem with
 *   the input or a thing not found to the model, any other error a failure
 * @typedef {{ name: string, title: string, version: string, instructions: string, tools: Tool[] }} Server
 */

/** A problem the model can fix (a bad argument, a post that doesn't exist): shown to it as the tool's result */
export class ToolError extends Error {}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
};

/** @param {unknown} body @param {number} [status] */
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });

/** @param {unknown} id @param {number} code @param {string} message */
const failure = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

const isObject = (/** @type {unknown} */ v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Answers one HTTP request to the MCP endpoint
 * @param {Request} request
 * @param {Server} server
 * @returns {Promise<Response>}
 */
export async function handleMcp(request, server) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  // No event stream to open (GET) and no session to end (DELETE)
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS } });

  const version = request.headers.get('Mcp-Protocol-Version');
  if (version && !PROTOCOL_VERSIONS.includes(version)) {
    return json(failure(null, -32600, `Unsupported protocol version ${version}: this server speaks ${PROTOCOL_VERSIONS.join(', ')}`), 400);
  }

  /** @type {unknown} */
  let body;
  try {
    body = await request.json();
  } catch {
    return json(failure(null, -32700, 'Parse error: the body must be JSON-RPC'), 400);
  }
  const batch = Array.isArray(body);
  const messages = batch ? body : [body];
  if (messages.length === 0) return json(failure(null, -32600, 'Invalid request: empty batch'), 400);

  const replies = [];
  for (const message of messages) {
    const reply = await answer(message, server);
    if (reply) replies.push(reply);
  }
  // Only notifications (or responses): nothing to say back
  if (replies.length === 0) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? replies : replies[0]);
}

/**
 * The reply to one JSON-RPC message, or null for a notification or a response
 * @param {unknown} message
 * @param {Server} server
 */
async function answer(message, server) {
  if (!isObject(message) || message.jsonrpc !== '2.0') return failure(null, -32600, 'Invalid request: not JSON-RPC 2.0');
  const m = /** @type {Record<string, unknown>} */ (message);
  if (typeof m.method !== 'string') return null; // a response to a request we never send
  if (!('id' in m)) return null; // a notification, e.g. notifications/initialized
  const id = m.id;
  const params = isObject(m.params) ? /** @type {Record<string, unknown>} */ (m.params) : {};
  const ok = (/** @type {unknown} */ result) => ({ jsonrpc: '2.0', id, result });

  switch (m.method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: server.name, title: server.title, version: server.version },
        instructions: server.instructions,
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({
        tools: server.tools.map(({ name, title, description, inputSchema }) => ({
          name,
          title,
          description,
          inputSchema,
          annotations: { title, readOnlyHint: true, openWorldHint: false },
        })),
      });
    case 'tools/call': {
      const tool = server.tools.find((t) => t.name === params.name);
      if (!tool) return failure(id, -32602, `Unknown tool: ${String(params.name)}`);
      const args = isObject(params.arguments) ? /** @type {Record<string, unknown>} */ (params.arguments) : {};
      try {
        return ok({ content: [{ type: 'text', text: await tool.run(args) }] });
      } catch (err) {
        if (err instanceof ToolError) return ok({ content: [{ type: 'text', text: err.message }], isError: true });
        console.error(`mcp: ${tool.name} failed:`, err);
        return ok({ content: [{ type: 'text', text: `${tool.name} failed: the site's data couldn't be read. Try again in a minute.` }], isError: true });
      }
    }
    default:
      return failure(id, -32601, `Method not found: ${m.method}`);
  }
}
