/**
 * One Assistant request ("turn"), end to end (docs/stack.md "How the
 * Assistant works"): claim the Usage Limit, append the User's message to the
 * Chat, then let Claude read and change data with its tools for up to
 * MAX_STEPS steps, streaming its text to the browser as it is written.
 *
 * The transcript is append-only: every message the API sees is stored
 * verbatim and sent back unchanged, because Claude Sonnet 5.5 rejects edited
 * history (its thinking blocks are bound to the conversation). Every
 * tool_use therefore always gets a tool_result, even when a tool fails.
 * The one exception is a Source: it is sent with its own request only and
 * stored as a short note, so later requests ask the API to drop the
 * reasoning tied to the old history (THINKING_BINDING_BETA).
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Db } from "@/db";
import type { CurrentUser } from "@/lib/auth/session";
import { usageDay } from "@/lib/core";
import {
  addUsageTokens,
  appendMessage,
  claimUsage,
  createChat,
  finishTurn,
  getChatView,
  getTranscript,
  setChatTitle,
  startTurn,
  TurnUndoneError,
} from "@/lib/data/assistant";
import { NotFoundError } from "@/lib/data/notes";
import {
  ASSISTANT_EFFORT,
  ASSISTANT_MODEL,
  FALLBACK_BETA,
  MAX_STEPS,
  MAX_TOKENS_PER_STEP,
  MAX_TURNS_PER_CHAT,
  THINKING_BINDING_BETA,
  TITLE_MODEL,
  assistantConfigured,
} from "./config";
import { sourceBlock, sourcePlaceholder, type ReadySource } from "./sources";
import { SYSTEM_PROMPT } from "./prompt";
import { TOOLS, WRITE_TOOLS, isToolName, runTool, toolActivity, type ToolName } from "./tools";

export type AssistantEvent =
  | { type: "turn"; chatId: string; turnId: string }
  | { type: "text"; text: string }
  | { type: "activity"; tool: ToolName | "unknown"; count: number }
  | { type: "changed" }
  | { type: "title"; chatId: string; title: string }
  | { type: "done"; chatId: string; turnId: string }
  | {
      type: "error";
      code:
        | "not_configured"
        | "usage_limit"
        | "chat_full"
        | "refusal"
        | "failed"
        | "source_too_long"
        | "source_too_large"
        | "source_unreadable";
      used?: number;
      limit?: number;
    };

type Emit = (event: AssistantEvent) => void;

/** A tool that threw: expected cases get a message the model can act on, anything else is logged. */
function toolError(name: string, err: unknown) {
  let message: string;
  if (err instanceof TurnUndoneError) {
    message = "The User pressed Undo on this request while you were working. Stop making changes and tell them.";
  } else if (err instanceof NotFoundError) {
    message = err.message || "Not found.";
  } else {
    console.error(`Assistant tool ${name} failed`, err);
    message = "The app hit an error running this tool. Nothing from this call was saved.";
  }
  return { content: JSON.stringify({ error: message }), isError: true };
}

/** Unparseable tool JSON is retried this many times in a row before giving up. */
const MAX_JSON_RETRIES = 2;

let client: Anthropic | undefined;
const anthropic = () => (client ??= new Anthropic());

/** What the model should know about today; it goes into the turn, so the cached prefix never changes. */
function turnContext(user: CurrentUser, now: Date): string {
  const date = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: user.timeZone,
  }).format(now);
  return `(App context, not from the User: today is ${date}. The User's menus are in ${user.uiLanguage === "th" ? "Thai" : "English"}.)`;
}

async function writeTitle(db: Db, user: CurrentUser, chatId: string, text: string, emit: Emit) {
  try {
    const response = await anthropic().messages.create({
      model: TITLE_MODEL,
      max_tokens: 40,
      messages: [
        {
          role: "user",
          content: `Write a title of 2 to 5 words, in the same language as the request, for a flashcard chat that starts with this request. Reply with the title only.\n\nRequest: """${text.slice(0, 2000)}"""`,
        },
      ],
    });
    const title = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .replace(/^["'“”]+|["'“”.]+$/g, "")
      .trim();
    if (title) {
      await setChatTitle(db, { userId: user.id, chatId, title });
      emit({ type: "title", chatId, title });
    }
  } catch (error) {
    // A missing title is cosmetic; the Chat still works.
    console.error("Chat title failed", error);
  }
}

export async function runTurn({
  db,
  user,
  chatId: existingChatId,
  text,
  source,
  emit,
  signal,
}: {
  db: Db;
  user: CurrentUser;
  chatId?: string;
  text: string;
  /** A PDF or photo for this request only (checked by the caller). */
  source?: ReadySource;
  emit: Emit;
  signal?: AbortSignal;
}): Promise<void> {
  if (!assistantConfigured()) return emit({ type: "error", code: "not_configured" });

  const now = new Date();
  if (existingChatId) {
    const view = await getChatView(db, { userId: user.id, chatId: existingChatId });
    if (view.turns.length >= MAX_TURNS_PER_CHAT) return emit({ type: "error", code: "chat_full" });
  }

  // The Usage Limit counts requests, checked and counted in one atomic step.
  const day = usageDay(now, user.timeZone).key;
  const claim = await claimUsage(db, { userId: user.id, day, limit: user.usageLimit });
  if (!claim.ok) return emit({ type: "error", code: "usage_limit", used: claim.used, limit: user.usageLimit });

  const chatId = existingChatId ?? (await createChat(db, { userId: user.id, now })).id;
  const label = source ? { kind: source.kind, name: source.name, pages: source.kind === "pdf" ? source.pages : null } : null;
  const { turnId } = await startTurn(db, { userId: user.id, chatId, text, source: label, now });
  // The Source itself is never stored: the transcript keeps this note, and this request swaps the file in.
  const placeholder = label ? sourcePlaceholder(label) : null;
  if (placeholder) {
    await appendMessage(db, { userId: user.id, chatId, turnId, role: "user", content: [{ type: "text", text: placeholder }] });
  }
  // Consecutive user messages are one turn to the API; this one only adds today's context.
  await appendMessage(db, { userId: user.id, chatId, turnId, role: "user", content: [{ type: "text", text: turnContext(user, now) }] });
  emit({ type: "turn", chatId, turnId });

  const titling = existingChatId ? null : writeTitle(db, user, chatId, text, emit);
  const ctx = { db, userId: user.id, timeZone: user.timeZone, turnId, now };

  try {
    let jsonRetries = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
      const messages = (await getTranscript(db, { userId: user.id, chatId })) as Anthropic.Beta.BetaMessageParam[];
      if (source && placeholder) {
        const at = messages.findLastIndex(
          (m) => m.role === "user" && Array.isArray(m.content) && m.content.length === 1 && m.content[0].type === "text" && m.content[0].text === placeholder
        );
        if (at >= 0) messages[at] = { role: "user", content: [sourceBlock(source)] };
      }

      const stream = anthropic().beta.messages.stream(
        {
          model: ASSISTANT_MODEL,
          max_tokens: MAX_TOKENS_PER_STEP,
          system: SYSTEM_PROMPT,
          tools: TOOLS,
          messages,
          output_config: { effort: ASSISTANT_EFFORT },
          thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
          // Caches the system prompt, tools and the Chat so far; each step re-reads them at a tenth of the price.
          cache_control: { type: "ephemeral" },
          betas: [FALLBACK_BETA, THINKING_BINDING_BETA],
          fallbacks: "default",
        },
        { signal }
      );
      stream.on("text", (delta) => emit({ type: "text", text: delta }));

      let message: Anthropic.Beta.BetaMessage;
      try {
        message = await stream.finalMessage();
        jsonRetries = 0;
      } catch (err) {
        // Only tool input the SDK couldn't parse at all is retried; API errors and aborts are real failures.
        if (err instanceof Anthropic.APIError || err instanceof Anthropic.APIUserAbortError || jsonRetries++ >= MAX_JSON_RETRIES) {
          throw err;
        }
        step--;
        continue;
      }

      const { usage } = message;
      await appendMessage(db, {
        userId: user.id,
        chatId,
        turnId,
        role: "assistant",
        content: message.content,
        model: message.model,
        usage: {
          input: usage.input_tokens,
          output: usage.output_tokens,
          cacheRead: usage.cache_read_input_tokens ?? 0,
          cacheWrite: usage.cache_creation_input_tokens ?? 0,
        },
      });
      await addUsageTokens(db, {
        userId: user.id,
        day,
        input: usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
        output: usage.output_tokens,
      });

      if (message.stop_reason === "refusal") {
        emit({ type: "error", code: "refusal" });
        break;
      }

      const calls = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (calls.length === 0) break;

      // A tool input cut off at max_tokens can still parse; never run it. Every call still gets a result.
      const truncated = message.stop_reason === "max_tokens";
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        if (truncated) {
          results.push({
            type: "tool_result",
            tool_use_id: call.id,
            is_error: true,
            content: "This call was cut off before its input was complete, so it did not run. Send fewer items per call.",
          });
          continue;
        }
        emit({ type: "activity", ...toolActivity(call.name, call.input) });
        let outcome;
        try {
          outcome = await runTool(call.name, call.input, ctx);
        } catch (err) {
          outcome = toolError(call.name, err);
        }
        results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, is_error: outcome.isError || undefined });
        if (isToolName(call.name) && WRITE_TOOLS.has(call.name) && !outcome.isError) emit({ type: "changed" });
      }
      await appendMessage(db, { userId: user.id, chatId, turnId, role: "user", content: results });
    }

    await finishTurn(db, { userId: user.id, turnId, status: "done" });
    await titling;
    emit({ type: "done", chatId, turnId });
  } catch (err) {
    await finishTurn(db, { userId: user.id, turnId, status: "error" }).catch(() => undefined);
    await titling;
    if (!(err instanceof Anthropic.APIUserAbortError)) console.error("Assistant turn failed", err);
    emit({ type: "error", code: "failed" });
  }
}
