"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/Icon";
import type { InviteRow, UserRow } from "@/lib/data/admin";
import { createInviteAction, revokeInviteAction, setUsageLimitAction } from "./actions";
import s from "./admin.module.css";

type Fail = "forbidden" | "invalid" | "failed";

/** Whether the phone's share sheet exists; false on the server so the first render matches. */
const noSubscribe = () => () => {};
function useCanShare() {
  return useSyncExternalStore(
    noSubscribe,
    () => typeof navigator.share === "function",
    () => false
  );
}

function useDate() {
  const format = useFormatter();
  return (date: Date) => format.dateTime(date, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Create an Invite Link, shown once with Copy and Share, then the list of every link and its status. */
export function InvitesPanel({ invites, noteMax }: { invites: InviteRow[]; noteMax: number }) {
  const t = useTranslations("admin");
  const date = useDate();
  const id = useId();
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<{ url: string; expiresAt: Date; note: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<Fail | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canShare = useCanShare();

  const create = () =>
    startTransition(async () => {
      setError(null);
      const result = await createInviteAction(note).catch((): { ok: false; error: Fail } => ({ ok: false, error: "failed" }));
      if (!result.ok) return setError(result.error);
      setCreated({ url: result.url, expiresAt: result.expiresAt, note: note.trim() });
      setCopied(false);
      setNote("");
    });

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
    } catch {
      // Clipboard can be blocked; the link stays selectable on screen.
    }
  };

  const share = async () => {
    if (!created) return;
    try {
      await navigator.share({ text: `${t("shareText")} ${created.url}` });
    } catch {
      // Closing the share sheet is not an error.
    }
  };

  const revoke = (inviteId: string) =>
    startTransition(async () => {
      setError(null);
      const result = await revokeInviteAction(inviteId).catch((): { ok: false; error: Fail } => ({ ok: false, error: "failed" }));
      setConfirming(null);
      if (!result.ok) setError(result.error);
    });

  return (
    <section className={s.panel} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className={s.heading}>
        {t("invites")}
      </h2>
      <p className={s.help}>{t("invitesHelp")}</p>

      <form
        className={s.create}
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <label className={s.label} htmlFor={`${id}-note`}>
          {t("note")}
        </label>
        <div className={s.createRow}>
          <input
            id={`${id}-note`}
            className={s.input}
            value={note}
            maxLength={noteMax}
            placeholder={t("notePlaceholder")}
            autoComplete="off"
            onChange={(e) => setNote(e.target.value)}
          />
          <button type="submit" className={s.primary} disabled={pending}>
            <Icon name="plus" size={20} />
            {pending ? t("creating") : t("create")}
          </button>
        </div>
      </form>

      {created && (
        <div className={s.newLink} role="status">
          <p className={s.newLinkTitle}>
            {t("newLink")}
            {created.note && <span> · {created.note}</span>}
          </p>
          <input
            className={s.url}
            value={created.url}
            readOnly
            aria-label={t("newLink")}
            onFocus={(e) => e.currentTarget.select()}
          />
          <div className={s.newLinkActions}>
            <button type="button" className={s.primary} onClick={copy}>
              <Icon name={copied ? "check" : "copy"} size={18} />
              {copied ? t("copied") : t("copy")}
            </button>
            {canShare && (
              <button type="button" className={s.ghost} onClick={share}>
                <Icon name="share" size={18} />
                {t("share")}
              </button>
            )}
            <span className={s.caption}>{t("worksUntil", { date: date(created.expiresAt) })}</span>
          </div>
        </div>
      )}

      {error && (
        <p className={s.error} role="alert">
          {t(error === "invalid" ? "failed" : error)}
        </p>
      )}

      {invites.length === 0 ? (
        <p className={s.empty}>{t("noInvites")}</p>
      ) : (
        <ul className={s.list}>
          {invites.map((invite) => (
            <li key={invite.id} className={s.row} data-status={invite.status}>
              <div className={s.rowMain}>
                <span className={invite.note ? s.rowTitle : s.rowTitleMuted}>{invite.note ?? t("noNote")}</span>
                <span className={s.caption}>
                  {invite.status === "used" && invite.usedBy && invite.usedAt
                    ? t("usedBy", { who: invite.usedBy.name ?? invite.usedBy.email, date: date(invite.usedAt) })
                    : invite.status === "waiting"
                      ? t("until", { date: date(invite.expiresAt) })
                      : t("created", { date: date(invite.createdAt) })}
                </span>
              </div>
              <span className={s.status} data-status={invite.status}>
                {invite.status === "used" && <Icon name="check" size={14} />}
                {t(`status.${invite.status}`)}
              </span>
              {invite.status === "waiting" &&
                (confirming === invite.id ? (
                  <div className={s.confirm} role="group" aria-label={t("revokeConfirm")}>
                    <p>{t("revokeConfirm")}</p>
                    <button type="button" className={s.ghost} onClick={() => setConfirming(null)}>
                      {t("cancel")}
                    </button>
                    <button type="button" className={s.danger} disabled={pending} onClick={() => revoke(invite.id)}>
                      {t("revoke")}
                    </button>
                  </div>
                ) : (
                  <button type="button" className={s.ghost} onClick={() => setConfirming(invite.id)}>
                    {t("revoke")}
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One User: name, email, when they joined, and their daily Usage Limit. */
function UserItem({ user, max }: { user: UserRow; max: number }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const id = useId();
  const [value, setValue] = useState(String(user.usageLimit));
  const [saved, setSaved] = useState(user.usageLimit);
  const [state, setState] = useState<"idle" | "saved" | Fail>("idle");
  const [pending, startTransition] = useTransition();
  const limit = Number(value);
  const valid = value.trim() !== "" && Number.isInteger(limit) && limit >= 0 && limit <= max;
  const changed = valid && limit !== saved;

  const save = () =>
    startTransition(async () => {
      if (!valid) return setState("invalid");
      const result = await setUsageLimitAction(user.id, limit).catch((): { ok: false; error: Fail } => ({ ok: false, error: "failed" }));
      if (!result.ok) return setState(result.error);
      setSaved(limit);
      setState("saved");
    });

  const note = !valid || state === "invalid" ? t("limitInvalid") : state === "saved" && !changed ? t("saved") : state === "failed" || state === "forbidden" ? t(state) : null;

  return (
    <li className={s.user}>
      <span className={s.avatar} aria-hidden="true">
        {(user.name ?? user.email).trim().charAt(0).toLocaleUpperCase()}
      </span>
      <div className={s.rowMain}>
        <span className={s.rowTitle}>
          {user.name ?? user.email}
          {user.role === "admin" && <span className={s.role}>{t("adminRole")}</span>}
        </span>
        <span className={s.caption}>
          {user.name && `${user.email} · `}
          {t("joined", { date: format.dateTime(user.createdAt, { day: "numeric", month: "short", year: "numeric" }) })}
        </span>
      </div>
      <form
        className={s.limit}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className={s.limitLabel} htmlFor={`${id}-limit`}>
          {t("usageLimit")}
        </label>
        <div className={s.limitRow}>
          <input
            id={`${id}-limit`}
            className={`${s.input} ${s.limitInput} num`}
            type="number"
            inputMode="numeric"
            min={0}
            max={max}
            step={1}
            value={value}
            aria-invalid={!valid || undefined}
            aria-describedby={note ? `${id}-note` : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setState("idle");
            }}
          />
          <span className={s.perDay}>{t("perDay")}</span>
          <button type="submit" className={s.ghost} disabled={!changed || pending}>
            {t("save")}
          </button>
        </div>
        {note && (
          <span id={`${id}-note`} className={state === "saved" ? s.caption : s.fieldError} role="status">
            {note}
          </span>
        )}
      </form>
    </li>
  );
}

export function UsersPanel({ users, max }: { users: UserRow[]; max: number }) {
  const t = useTranslations("admin");
  const id = useId();
  return (
    <section className={s.panel} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className={s.heading}>
        {t("users")}
      </h2>
      <p className={s.help}>{t("usersHelp")}</p>
      <ul className={s.list}>
        {users.map((user) => (
          <UserItem key={user.id} user={user} max={max} />
        ))}
      </ul>
    </section>
  );
}
