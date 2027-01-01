import type { APIRoute } from 'astro';
import { agentSource } from '~/lib/agent-source';
import { feedSite } from '~/lib/feed';
import { handleMcp } from '~/lib/mcp.mjs';
import { instructions, siteTools } from '~/lib/mcp-tools.mjs';
import { getSiteMeta } from '~/lib/page-content';

export const prerender = false;

/**
 * skiddle.id's MCP server: read-only tools for AI assistants to search and read the posts and see
 * what Jeff is doing now (src/lib/mcp-tools.mjs), over Streamable HTTP with no sign-in
 * (src/lib/mcp.mjs). Connect a client to https://skiddle.id/mcp.
 */
export const ALL: APIRoute = async (context) => {
  const site = feedSite(context);
  const meta = await getSiteMeta();
  return handleMcp(context.request, {
    name: 'skiddle.id',
    title: `${meta.name}: skiddle.id`,
    version: __GIT_DESCRIBE__ || 'dev',
    instructions: instructions(meta.description, site),
    tools: siteTools(agentSource(site), site),
  });
};
