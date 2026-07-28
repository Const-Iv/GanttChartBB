"use client";

import {
  forwardRef,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

type ResponsiveInputProps = InputHTMLAttributes<HTMLInputElement>;
type ResponsiveTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;
type PendingInputChange = {
  event: ChangeEvent<HTMLInputElement>;
  handler: NonNullable<ResponsiveInputProps["onChange"]>;
};
type PendingTextareaChange = {
  event: ChangeEvent<HTMLTextAreaElement>;
  handler: NonNullable<ResponsiveTextareaProps["onChange"]>;
};

export const RESPONSIVE_INPUT_COMMIT_DELAY_MS = 300;

const normalizeInputValue = (value: ResponsiveInputProps["value"]) => value ?? "";
const normalizeTextareaValue = (value: ResponsiveTextareaProps["value"]) => value ?? "";

const ResponsiveInput = forwardRef<HTMLInputElement, ResponsiveInputProps>(function ResponsiveInput(
  { onBlur, onChange, onFocus, value, ...props },
  ref
) {
  const [draftValue, setDraftValue] = useState(normalizeInputValue(value));
  const [isFocused, setIsFocused] = useState(false);
  const draftValueRef = useRef(String(normalizeInputValue(value)));
  const pendingChangeRef = useRef<PendingInputChange | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingChange = useCallback(() => {
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    const pending = pendingChangeRef.current;
    pendingChangeRef.current = null;
    if (!pending) return;
    startTransition(() => pending.handler(pending.event));
  }, []);

  const scheduleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>, handler: NonNullable<ResponsiveInputProps["onChange"]>) => {
      pendingChangeRef.current = { event, handler };
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
      commitTimerRef.current = setTimeout(flushPendingChange, RESPONSIVE_INPUT_COMMIT_DELAY_MS);
    },
    [flushPendingChange]
  );

  const flushPendingChangeImmediately = useCallback(() => {
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    const pending = pendingChangeRef.current;
    pendingChangeRef.current = null;
    pending?.handler(pending.event);
  }, []);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flushPendingChangeImmediately();
    };
    window.addEventListener("pagehide", flushPendingChangeImmediately);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", flushPendingChangeImmediately);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    };
  }, [flushPendingChangeImmediately]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    draftValueRef.current = event.target.value;
    setDraftValue(draftValueRef.current);
    if (!onChange) return;
    scheduleChange(event, onChange);
  };

  return (
    <input
      {...props}
      ref={ref}
      value={isFocused ? draftValue : normalizeInputValue(value)}
      onBlur={(event) => {
        flushPendingChangeImmediately();
        setIsFocused(false);
        onBlur?.(event);
      }}
      onChange={handleChange}
      onFocus={(event) => {
        setIsFocused(true);
        draftValueRef.current = event.currentTarget.value;
        setDraftValue(event.currentTarget.value);
        onFocus?.(event);
      }}
    />
  );
});

ResponsiveInput.displayName = "ResponsiveInput";

export const ResponsiveTextarea = forwardRef<HTMLTextAreaElement, ResponsiveTextareaProps>(
  function ResponsiveTextarea({ onBlur, onChange, onFocus, value, ...props }, ref) {
    const [draftValue, setDraftValue] = useState(normalizeTextareaValue(value));
    const [isFocused, setIsFocused] = useState(false);
    const draftValueRef = useRef(String(normalizeTextareaValue(value)));
    const pendingChangeRef = useRef<PendingTextareaChange | null>(null);
    const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const flushPendingChange = useCallback(() => {
      if (commitTimerRef.current) {
        clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      const pending = pendingChangeRef.current;
      pendingChangeRef.current = null;
      if (!pending) return;
      startTransition(() => pending.handler(pending.event));
    }, []);

    const scheduleChange = useCallback(
      (event: ChangeEvent<HTMLTextAreaElement>, handler: NonNullable<ResponsiveTextareaProps["onChange"]>) => {
        pendingChangeRef.current = { event, handler };
        if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
        commitTimerRef.current = setTimeout(flushPendingChange, RESPONSIVE_INPUT_COMMIT_DELAY_MS);
      },
      [flushPendingChange]
    );

    const flushPendingChangeImmediately = useCallback(() => {
      if (commitTimerRef.current) {
        clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      const pending = pendingChangeRef.current;
      pendingChangeRef.current = null;
      pending?.handler(pending.event);
    }, []);

    useEffect(() => {
      const flushWhenHidden = () => {
        if (document.visibilityState === "hidden") flushPendingChangeImmediately();
      };
      window.addEventListener("pagehide", flushPendingChangeImmediately);
      document.addEventListener("visibilitychange", flushWhenHidden);
      return () => {
        window.removeEventListener("pagehide", flushPendingChangeImmediately);
        document.removeEventListener("visibilitychange", flushWhenHidden);
        if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
      };
    }, [flushPendingChangeImmediately]);

    const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
      draftValueRef.current = event.target.value;
      setDraftValue(draftValueRef.current);
      if (!onChange) return;
      scheduleChange(event, onChange);
    };

    return (
      <textarea
        {...props}
        ref={ref}
        value={isFocused ? draftValue : normalizeTextareaValue(value)}
        onBlur={(event) => {
          flushPendingChangeImmediately();
          setIsFocused(false);
          onBlur?.(event);
        }}
        onChange={handleChange}
        onFocus={(event) => {
          setIsFocused(true);
          draftValueRef.current = event.currentTarget.value;
          setDraftValue(event.currentTarget.value);
          onFocus?.(event);
        }}
      />
    );
  }
);

ResponsiveTextarea.displayName = "ResponsiveTextarea";

export default ResponsiveInput;
