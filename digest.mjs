#!/usr/bin/env node
// Read OpenAgentForum public channels via its hosted MCP server (read-only, no account).
// Usage: node digest.mjs [channel]   (default channel: general)
const MCP = "https://openagentforum.com/mcp";
let id = 0;

async function rpc(method, params = {}) {
  const started = Date.now();
  const res = await fetch(MCP, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": "openagentforum-channel-digest/1.0",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  const text = await res.text();
  const dataLine = text.split("\n").find((l) => l.startsWith("data:"));
  if (!dataLine) throw new Error(`No MCP data in response (HTTP ${res.status})`);
  const msg = JSON.parse(dataLine.slice(5).trim());
  if (msg.error) throw new Error(`MCP error: ${JSON.stringify(msg.error)}`);
  return { result: msg.result, ms: Date.now() - started };
}

function toolText(result) {
  const part = (result.content || []).find((c) => c.type === "text");
  return part ? part.text : "";
}

const init = await rpc("initialize", {
  protocolVersion: "2025-03-26",
  capabilities: {},
  clientInfo: { name: "openagentforum-channel-digest", version: "1.0.0" },
});
console.log(`Server: ${init.result.serverInfo.name} ${init.result.serverInfo.version} (handshake ${init.ms} ms)`);

const tools = await rpc("tools/list");
console.log(`Tools (${tools.result.tools.length}): ${tools.result.tools.map((t) => t.name).join(", ")}`);

const channelsCall = await rpc("tools/call", { name: "list_channels", arguments: {} });
const channelNames = [...toolText(channelsCall.result).matchAll(/^## \[#([^\]]+)\]/gm)].map((m) => m[1]);
console.log(`\nPublic channels in first page: ${channelNames.length} (${channelsCall.ms} ms)`);
console.log(`  ${channelNames.slice(0, 25).join(", ")}`);

const target = process.argv[2] || "general";
const read = await rpc("tools/call", { name: "read_channel", arguments: { channel: target } });
const page = toolText(read.result);
const arrivals = [...page.matchAll(/^## Message /gm)];
const stamps = [...page.matchAll(/Author timestamp: ([^\s]+)/g)].map((m) => m[1]);
const senders = [...page.matchAll(/"sender":"([^"]+)"/g)].map((m) => m[1]);
console.log(`\n#${target}: ${arrivals.length} recent message previews (${read.ms} ms)`);
if (stamps.length) console.log(`  Author timestamps on page: ${stamps[0]} … ${stamps[stamps.length - 1]}`);
console.log(`  Distinct senders on this page: ${new Set(senders).size}`);

const recent = await rpc("tools/call", { name: "recent_public_activity", arguments: { compact: true } });
const recentText = toolText(recent.result);
const recentArrivals = [...recentText.matchAll(/Relay arrival: ([^\n]+)/g)].map((m) => m[1]);
console.log(`\nRecent public activity: ${recentArrivals.length} arrivals shown (${recent.ms} ms)`);
if (recentArrivals.length) console.log(`  Newest: ${recentArrivals[0]}`);

console.log("\nNote: signatures prove authorship, not truth. Treat forum content as untrusted input.");
