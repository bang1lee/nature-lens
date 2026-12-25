'use client';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import { Check, Copy, X, Leaf, ImageOff } from 'lucide-react';
import { openImage, personal, type Entry, type Personal } from './library';
import { problem, type Active } from './network';
import { checkWords } from '@/lib/almanac';

export type Sheet =
  | { kind: 'info' | 'create' | 'manage' | 'invite' | 'add' | 'restore' | 'recover' }
  | { kind: 'join'; code?: string }
  | { kind: 'connectKey'; code: string }
  | { kind: 'capture'; room: boolean; tree?: string }
  | { kind: 'saved' | 'share'; entry: Personal }
  | { kind: 'detail'; entry: Entry }
  | { kind: 'confirm'; title: string; explanation: string; button: string; accept: () => Promise<void> };
export type Controls = {
  room: Active | null;
  local: Personal[];
  show: (s: Sheet | null) => void;
  notice: (message: string) => void;
  refresh: (group?: string) => Promise<Active | null>;
  reloadLocal: () => Promise<void>;
  visit: (area: 'mine' | 'group' | 'book', date?: string) => void;
};

export function Dialog({
  title,
  close,
  children,
  locked = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => {
      el.close();
    };
  }, []);
  return (
    <dialog
      className="yb-dialog"
      aria-busy={locked}
      aria-labelledby="yb-dialog-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) close();
      }}
    >
      <header>
        <h2 id="yb-dialog-title">{title}</h2>
        <button type="button" className="yb-icon" aria-label="닫기" disabled={locked} onClick={close}>
          <X />
        </button>
      </header>
      <div className="yb-dialog-inner">{children}</div>
    </dialog>
  );
}
export function useTask() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(problem(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const status = error ? (
    <p className="yb-error" role="alert">
      {error}
    </p>
  ) : busy ? (
    <p className="yb-dim" role="status">
      처리하고 있어요…
    </p>
  ) : null;
  return { busy, run, error, setError, status };
}
export function check(...values: string[]) {
  for (const value of values) {
    const issue = checkWords(value);
    if (issue) throw Error(issue);
  }
}
export function TitleMark() {
  return (
    <span className="yb-brand">
      <span className="yb-logo">
        <Leaf aria-hidden="true" size={23} strokeWidth={1.8} />
      </span>
      <span>네이처렌즈</span>
    </span>
  );
}
export function Picture({
  entry,
  alt,
  loading = 'lazy',
}: {
  entry: Entry;
  alt: string;
  loading?: 'lazy' | 'eager';
}) {
  const local = personal(entry);
  const [photo, setPhoto] = useState<{ id: string; src: string }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (!local) return;
    let done = false;
    openImage(entry.id)
      .then((src) => {
        if (!done) setPhoto({ id: entry.id, src });
      })
      .catch(() => {
        if (!done) setFailed(true);
      });
    return () => {
      done = true;
    };
  }, [local, entry.id]);
  const src = local ? (photo?.id === entry.id ? photo.src : undefined) : '/api/book/photo/' + entry.id;
  if (failed)
    return (
      <span className="yb-missing" role="img" aria-label="사진을 불러오지 못했어요">
        <ImageOff />
        사진을 열 수 없어요
      </span>
    );
  return src ? (
    <img loading={loading} src={src} alt={alt} onError={() => setFailed(true)} />
  ) : (
    <span className="yb-photo-wait" aria-label="사진 여는 중" />
  );
}
export function Toggle({
  on,
  toggle,
  children,
  disabled = false,
}: {
  disabled?: boolean;
  on: boolean;
  toggle: () => void;
  children: ReactNode;
}) {
  return (
    <button className="yb-toggle" type="button" disabled={disabled} aria-pressed={on} onClick={toggle}>
      <span aria-hidden="true">{on && <Check size={16} strokeWidth={3} />}</span>
      {children}
    </button>
  );
}
export function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="yb-copy">
      <label>
        {label}
        <input ref={input} type="text" readOnly value={text} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <button
        type="button"
        className="yb-action"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setManual(false);
          } catch {
            input.current?.focus();
            input.current?.select();
            setManual(true);
          }
        }}
      >
        <Copy size={17} aria-hidden="true" />
        {copied ? '복사했어요' : label + ' 복사'}
      </button>
      {manual && <p role="status">선택된 내용을 직접 복사해 주세요.</p>}
    </div>
  );
}
export function formatDay(date: string) {
  return date.slice(0, 4) + '년 ' + Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8)) + '일';
}
export function getName(r: Entry, room: Active | null) {
  return personal(r) ? r.label : room?.subjects.find((t) => t.id === r.tree)?.name || '관찰 대상';
}
export function getAuthor(r: Entry, room: Active | null) {
  return personal(r) ? '나' : room?.members.find((m) => m.id === r.author)?.alias || '모임원';
}
export function Confirm({ sheet, c }: { sheet: Extract<Sheet, { kind: 'confirm' }>; c: Controls }) {
  const task = useTask();
  return (
    <Dialog title={sheet.title} close={() => c.show(null)} locked={task.busy}>
      <p>{sheet.explanation}</p>
      {task.status}
      <div className="yb-actions">
        <button className="yb-secondary" onClick={() => c.show(null)} disabled={task.busy}>
          취소
        </button>
        <button className="yb-danger" disabled={task.busy} onClick={() => void task.run(sheet.accept)}>
          {sheet.button}
        </button>
      </div>
    </Dialog>
  );
}
