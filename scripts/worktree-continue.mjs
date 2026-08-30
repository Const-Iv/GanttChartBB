#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { continueWorkspace } from "./workspace-cycles.mjs";
import { resolveRepoRoot } from "./worktree-history.mjs";

export const parseArgs = (argv) => {
  const args = { taskId: null, title: null, preview: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--task-id") args.taskId = argv[++index];
    else if (arg === "--title" || arg === "--reason") args.title = argv[++index];
    else if (arg === "--preflight-json") args.preview = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
};
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) console.log('npm run task:continue -- --title "<связанный запрос>" [--task-id <published-id>] [--preflight-json]');
    else console.log(JSON.stringify(continueWorkspace({ repoRoot: resolveRepoRoot(), ...args }), null, 2));
  } catch (error) { console.error(`[worktree-continue] ${error.message}`); process.exitCode = 1; }
}
