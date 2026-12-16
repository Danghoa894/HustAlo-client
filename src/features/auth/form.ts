// client/src/features/auth/form.ts — form dùng chung cho auth và cài đặt: kiểm tra phía client theo đúng ràng buộc
// Zod của server (auth.validator.ts, user.validator.ts), lỗi hiện khi blur hoặc khi submit, lỗi server gắn vào trường,
// focus trường lỗi đầu tiên sau submit thất bại.
import { useCallback, useMemo, useRef, useState } from 'react';
import { vi } from '../../i18n/vi';
import { errorMessage } from '../../i18n/errors';
import {
  DISPLAY_NAME_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_PATTERN,
} from '../../lib/api/contract';
import { ApiError, NetworkError } from '../../lib/api/http';

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

/** Gần với z.string().email() của server: một @, phần tên miền có dấu chấm, không khoảng trắng. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailError(v: string): string | undefined {
  const t = v.trim();
  if (t === '') return vi.common.required;
  return EMAIL_PATTERN.test(t) ? undefined : vi.auth.invalidEmail;
}

export function usernameError(v: string): string | undefined {
  if (v === '') return vi.common.required;
  if (v.length < USERNAME_MIN || v.length > USERNAME_MAX || !USERNAME_PATTERN.test(v)) return vi.auth.invalidUsername;
  return undefined;
}

export function passwordError(v: string): string | undefined {
  if (v === '') return vi.common.required;
  return v.length < PASSWORD_MIN || v.length > PASSWORD_MAX ? vi.auth.invalidPassword : undefined;
}

export function displayNameError(v: string): string | undefined {
  const t = v.trim();
  if (t === '') return vi.common.required;
  return t.length > DISPLAY_NAME_MAX ? vi.auth.displayNameTooLong : undefined;
}

/** Gom các lỗi khác undefined. */
export function collectErrors<K extends string>(entries: Record<K, string | undefined>): FieldErrors<K> {
  const out: FieldErrors<K> = {};
  for (const [k, v] of Object.entries(entries) as [K, string | undefined][]) if (v !== undefined) out[k] = v;
  return out;
}

/** Lỗi chung của form (FormError) cho lỗi REST không gắn với trường nào (ui_ux_spec.md §3.1). */
export function formErrorMessage(err: unknown): string {
  if (err instanceof NetworkError) return vi.auth.offline;
  if (err instanceof ApiError) {
    if (err.code === 'SERVICE_UNAVAILABLE') return vi.auth.serverBusy;
    return errorMessage(err.code);
  }
  return errorMessage(null);
}

type ErrorDetail = { path?: unknown };

/** Tên trường lỗi trong `details` của 400 VALIDATION_ERROR (issue Zod: `path` là mảng, lấy phần tử đầu). */
export function errorFields(err: ApiError): string[] {
  const d = err.details as ErrorDetail[] | undefined;
  if (!Array.isArray(d)) return [];
  return d.flatMap((x) => {
    const head: unknown = Array.isArray(x.path) ? x.path[0] : x.path;
    return typeof head === 'string' && head !== '' ? [head] : [];
  });
}

export function useForm<K extends string>(
  initial: Record<K, string>,
  validate: (v: Record<K, string>) => FieldErrors<K>,
) {
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState<Partial<Record<K, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors<K>>({});
  const refs = useRef<Partial<Record<K, HTMLInputElement | null>>>({});
  const order = useMemo(() => Object.keys(initial) as K[], [initial]);

  const clientErrors = useMemo(() => validate(values), [validate, values]);

  const errors = useMemo(() => {
    const out: FieldErrors<K> = {};
    for (const k of order) {
      const msg = serverErrors[k] ?? (touched[k] || submitted ? clientErrors[k] : undefined);
      if (msg !== undefined) out[k] = msg;
    }
    return out;
  }, [order, serverErrors, touched, submitted, clientErrors]);

  const focusFirst = useCallback(
    (errs: FieldErrors<K>) => {
      const first = order.find((k) => errs[k] !== undefined);
      if (first !== undefined) refs.current[first]?.focus();
    },
    [order],
  );

  /** true nếu hợp lệ; ngược lại hiện lỗi và focus trường lỗi đầu tiên. */
  const checkAll = useCallback(() => {
    setSubmitted(true);
    if (Object.keys(clientErrors).length === 0) return true;
    focusFirst(clientErrors);
    return false;
  }, [clientErrors, focusFirst]);

  const setServerError = useCallback(
    (k: K, msg: string) => {
      setServerErrors((s) => ({ ...s, [k]: msg }));
      focusFirst({ [k]: msg } as FieldErrors<K>);
    },
    [focusFirst],
  );

  const field = (k: K) => ({
    ref: (el: HTMLInputElement | null) => {
      refs.current[k] = el;
    },
    name: k,
    value: values[k],
    error: errors[k],
    onChange: (e: { target: { value: string } }) => {
      const v = e.target.value;
      setValues((s) => ({ ...s, [k]: v }));
      setServerErrors((s) => {
        if (s[k] === undefined) return s;
        const next: FieldErrors<K> = { ...s };
        Reflect.deleteProperty(next, k);
        return next;
      });
    },
    onBlur: () => {
      setTouched((s) => ({ ...s, [k]: true }));
    },
  });

  const reset = useCallback(() => {
    setValues(initial);
    setTouched({});
    setSubmitted(false);
    setServerErrors({});
  }, [initial]);

  return { values, setValues, errors, field, checkAll, setServerError, reset };
}
