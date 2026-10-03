/**
 * The Assistant's tools from the command line, for Claude Code (the /khuenjai
 * skill): same tools, same checks and the same Undo as in the app, without a
 * Claude API call. Acts as the ADMIN_EMAIL User. Each request is one Chat
 * with one turn, so it shows in the Assistant page with its changes and Undo,
 * and it never counts toward the Usage Limit (CONTEXT.md).
 *
 * Usage (prints JSON):
 *   npm run -s assistant -- rules                       the Assistant's rules and tool inputs
 *   npm run -s assistant -- start "<title>" "<request>" → { chatId, turnId }
 *   npm run -s assistant -- <tool> [--turn <turnId>] <json | @file | ->
 *   npm run -s assistant -- finish <turnId> "<recap>" [--error]
 *   npm run -s assistant -- undo <turnId>               the app's Undo for that request
 * Write tools (everything but get_deck_tree, search_notes, get_notes) need --turn.
 */
import { readFileSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { chatTurns, users } from "@/db/schema";
import { SYSTEM_PROMPT } from "@/lib/assistant/prompt";
import { TOOLS, runTool } from "@/lib/assistant/tools";
import { appendMessage, createChat, finishTurn, setChatTitle, startTurn, undoTurn } from "@/lib/data/assistant";
import { serverEnv } from "@/lib/env";

const READ_TOOLS = new Set(["get_deck_tree", "search_notes", "get_notes"]);

class UsageError extends Error {}

function readInput(arg: string | undefined): unknown {
  if (arg === undefined) return {};
  const text = arg === "-" ? readFileSync(0, "utf8") : arg.startsWith("@") ? readFileSync(arg.slice(1), "utf8") : arg;
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError("The input is not valid JSON.");
  }
}

/** Takes `--name value` (or a bare `--name` flag) out of the arguments. */
function option(args: string[], name: string, hasValue = true): string | true | undefined {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const value = hasValue ? args[i + 1] : true;
  args.splice(i, hasValue ? 2 : 1);
  if (value === undefined) throw new UsageError(`--${name} needs a value.`);
  return value;
}

async function main(argv: string[]): Promise<unknown> {
  const [command, ...args] = argv;
  if (!command) throw new UsageError("Give a command: rules, start, finish, or a tool name.");
  if (command === "rules") {
    const tools = TOOLS.map((t) =>
      [`## ${t.name}`, t.description, `Input: ${JSON.stringify(t.input_schema)}`].join("\n")
    );
    return [SYSTEM_PROMPT, "# Tools and their JSON input", ...tools].join("\n\n");
  }

  const db = getDb();
  const email = serverEnv().ADMIN_EMAIL.toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) throw new UsageError(`No User with ${email} yet. Sign in to the app once first.`);
  const now = new Date();

  if (command === "start") {
    const [title, request] = args;
    if (!title || !request) throw new UsageError('Usage: start "<title>" "<request>"');
    const chat = await createChat(db, { userId: user.id, now });
    await setChatTitle(db, { userId: user.id, chatId: chat.id, title });
    const { turnId } = await startTurn(db, { userId: user.id, chatId: chat.id, text: request, now });
    return { chatId: chat.id, turnId };
  }

  if (command === "finish") {
    const error = option(args, "error", false) === true;
    const [turnId, recap] = args;
    if (!turnId || !recap) throw new UsageError('Usage: finish <turnId> "<recap>" [--error]');
    const [turn] = await db
      .select({ chatId: chatTurns.chatId })
      .from(chatTurns)
      .where(and(eq(chatTurns.id, turnId), eq(chatTurns.userId, user.id)));
    if (!turn) throw new UsageError("Turn not found.");
    await appendMessage(db, {
      userId: user.id,
      chatId: turn.chatId,
      turnId,
      role: "assistant",
      content: [{ type: "text", text: recap }],
      model: "claude-code",
    });
    await finishTurn(db, { userId: user.id, turnId, status: error ? "error" : "done" });
    return { ok: true, chatPath: `/assistant?chat=${turn.chatId}` };
  }

  if (command === "undo") {
    if (!args[0]) throw new UsageError("Usage: undo <turnId>");
    return undoTurn(db, { userId: user.id, turnId: args[0], now });
  }

  const turn = option(args, "turn");
  if (!READ_TOOLS.has(command) && typeof turn !== "string") {
    throw new UsageError(`${command} changes data: start a request first and pass --turn <turnId>.`);
  }
  const outcome = await runTool(command, readInput(args[0]), {
    db,
    userId: user.id,
    timeZone: user.timeZone,
    turnId: typeof turn === "string" ? turn : "",
    now,
  });
  if (outcome.isError) process.exitCode = 1;
  return JSON.parse(outcome.content);
}

main(process.argv.slice(2))
  .then((result) => {
    console.log(typeof result === "string" ? result : JSON.stringify(result, null, 1));
    process.exit(process.exitCode ?? 0);
  })
  .catch((error: unknown) => {
    console.log(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    process.exit(1);
  });
