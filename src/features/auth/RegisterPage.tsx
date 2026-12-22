// client/src/features/auth/RegisterPage.tsx — đăng ký: POST /auth/register { email, username, password, displayName };
// trùng → 409 EMAIL_ALREADY_EXISTS / USERNAME_ALREADY_EXISTS gắn vào trường; server tự đăng nhập (trả token).
import { DISPLAY_NAME_MAX, countCodePoints } from '../../lib/api/contract';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { PasswordField } from '../../components/ui/PasswordField';
import { TextField } from '../../components/ui/TextField';
import { vi } from '../../i18n/vi';
import { ApiError } from '../../lib/api/http';
import { authApi } from './auth.api';
import { AuthCard } from './AuthCard';
import { FormError } from './FormError';
import {
  collectErrors,
  displayNameError,
  emailError,
  errorFields,
  formErrorMessage,
  passwordError,
  useForm,
  usernameError,
} from './form';
import { useCompleteAuth } from './useCompleteAuth';
import { useRetryAfter } from './useRetryAfter';

/** Bộ đếm displayName chỉ hiện khi còn ≤ 20 ký tự (ui_ux_spec.md §3.1). */
export const COUNTER_THRESHOLD = 20;

const INITIAL = { email: '', username: '', displayName: '', password: '', confirm: '' };
type Field = keyof typeof INITIAL;
const toRequest = (v: Record<Field, string>, otp: string) => {
  const trimmedOtp = otp.trim();
  return {
    email: v.email.trim(),
    username: v.username,
    displayName: v.displayName.trim(),
    password: v.password,
    ...(trimmedOtp ? { otp: trimmedOtp } : {}),
  };
};

const validate = (v: Record<Field, string>) =>
  collectErrors<Field>({
    email: emailError(v.email),
    username: usernameError(v.username),
    displayName: displayNameError(v.displayName),
    password: passwordError(v.password),
    confirm: v.confirm === '' ? vi.common.required : v.confirm !== v.password ? vi.auth.passwordMismatch : undefined,
  });

export function DisplayNameCounter({ value }: { value: string }) {
  const n = countCodePoints(value);
  if (DISPLAY_NAME_MAX - n > COUNTER_THRESHOLD) return null;
  return <span className={n > DISPLAY_NAME_MAX ? 'text-danger' : undefined}>{vi.settings.profile.counter(n)}</span>;
}

export function RegisterPage() {
  const form = useForm(INITIAL, validate);
  const complete = useCompleteAuth();
  const location = useLocation();
  const retry = useRetryAfter();
  const [formError, setFormError] = useState<string | null>(null);
  const [available, setAvailable] = useState({ username: false, displayName: false });
  const [otpVisible, setOtpVisible] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = setTimeout(() => {
      setOtpCooldown((s) => Math.max(0, s - 1));
    }, 1000);
    return () => {
      clearTimeout(t);
    };
  }, [otpCooldown]);

  const sendOtp = useMutation({
    mutationFn: (email: string) => authApi.sendOtp(email),
    onSuccess: (res) => {
      setOtpVisible(true);
      setOtpError(null);
      setOtpCooldown(60);
      setOtpNotice(res.devOtp ? vi.auth.otpDevHint(res.devOtp) : vi.auth.otpSent);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'EMAIL_ALREADY_EXISTS') {
        form.setServerError('email', vi.auth.emailTaken);
        return;
      }
      setOtpError(formErrorMessage(err));
    },
  });

  const register = useMutation({
    mutationFn: authApi.register,
    onSuccess: complete,
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'RATE_LIMITED') {
        setFormError(null);
        retry.start(err.retryAfterSec);
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_ALREADY_EXISTS') {
        form.setServerError('email', vi.auth.emailTaken);
        return;
      }
      if (err instanceof ApiError && err.code === 'USERNAME_ALREADY_EXISTS') {
        form.setServerError('username', vi.auth.usernameTaken);
        return;
      }
      if (err instanceof ApiError && err.code === 'DISPLAY_NAME_ALREADY_EXISTS') {
        form.setServerError('displayName', vi.auth.displayNameTaken);
        return;
      }
      if (
        err instanceof ApiError &&
        (err.code === 'OTP_REQUIRED' ||
          err.code === 'OTP_INVALID' ||
          err.code === 'OTP_EXPIRED' ||
          err.code === 'OTP_TOO_MANY_ATTEMPTS')
      ) {
        setOtpVisible(true);
        setOtpError(formErrorMessage(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        const field = errorFields(err).find((f): f is Field => f in INITIAL);
        if (field) {
          form.setServerError(field, validate(form.values)[field] ?? formErrorMessage(err));
          return;
        }
      }
      setFormError(formErrorMessage(err));
    },
  });

  const usernameVal = form.values.username.trim();
  const displayNameVal = form.values.displayName.trim();
  const setServerError = form.setServerError;

  useEffect(() => {
    setAvailable((prev) => ({ ...prev, username: false }));
    if (!usernameVal || usernameError(usernameVal) || register.isPending) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void authApi
        .checkAvailability({ username: usernameVal })
        .then((res) => {
          if (cancelled) return;
          if (res.usernameAvailable === false) setServerError('username', vi.auth.usernameTaken);
          else if (res.usernameAvailable === true) setAvailable((prev) => ({ ...prev, username: true }));
        })
        .catch(() => undefined);
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [usernameVal, register.isPending, setServerError]);

  useEffect(() => {
    setAvailable((prev) => ({ ...prev, displayName: false }));
    if (!displayNameVal || displayNameError(displayNameVal) || register.isPending) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void authApi
        .checkAvailability({ displayName: displayNameVal })
        .then((res) => {
          if (cancelled) return;
          if (res.displayNameAvailable === false) setServerError('displayName', vi.auth.displayNameTaken);
          else if (res.displayNameAvailable === true) setAvailable((prev) => ({ ...prev, displayName: true }));
        })
        .catch(() => undefined);
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [displayNameVal, register.isPending, setServerError]);

  const onSendOtp = () => {
    const email = form.values.email.trim();
    const err = emailError(email);
    if (err) {
      form.setServerError('email', err);
      return;
    }
    setOtpError(null);
    sendOtp.mutate(email);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (register.isPending || retry.remaining > 0) return;
    setFormError(null);
    setOtpError(null);
    if (!form.checkAll()) return;
    if (otp.trim() && !/^\d{6}$/.test(otp.trim())) {
      setOtpVisible(true);
      setOtpError(vi.auth.otpInvalidFormat);
      return;
    }
    register.mutate(toRequest(form.values, otp));
  };

  const username = form.field('username');
  const message = retry.remaining > 0 ? vi.auth.rateLimited(retry.remaining) : formError;

  return (
    <AuthCard title={vi.auth.registerTitle}>
      <form
        aria-label={vi.auth.registerTitle}
        aria-busy={register.isPending || undefined}
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-2">
          <TextField
            label={vi.auth.email}
            type="email"
            autoComplete="email"
            inputMode="email"
            {...form.field('email')}
          />
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              loading={sendOtp.isPending}
              disabled={sendOtp.isPending || otpCooldown > 0}
              onClick={onSendOtp}
            >
              {sendOtp.isPending
                ? vi.auth.sendingOtp
                : otpCooldown > 0
                  ? vi.auth.resendOtp(otpCooldown)
                  : vi.auth.sendOtp}
            </Button>
          </div>
          {otpNotice ? <p className="text-xs text-success">{otpNotice}</p> : null}
          {otpVisible ? (
            <TextField
              label={vi.auth.otpLabel}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder={vi.auth.otpPlaceholder}
              value={otp}
              error={otpError ?? undefined}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                setOtpError(null);
              }}
            />
          ) : otpError ? (
            <p role="alert" className="text-xs text-danger">
              {otpError}
            </p>
          ) : null}
        </div>
        <TextField
          label={vi.auth.username}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          hint={
            available.username ? <span className="text-success">✓ {vi.auth.nameAvailable}</span> : vi.auth.usernameHint
          }
          {...username}
          onChange={(e) => {
            username.onChange({ target: { value: e.target.value.toLowerCase() } });
          }}
        />
        <TextField
          label={vi.auth.displayName}
          autoComplete="name"
          hint={
            available.displayName ? (
              <span className="text-success">✓ {vi.auth.nameAvailable}</span>
            ) : (
              <DisplayNameCounter value={form.values.displayName} />
            )
          }
          {...form.field('displayName')}
        />
        <PasswordField
          label={vi.auth.password}
          autoComplete="new-password"
          hint={vi.auth.passwordHint}
          {...form.field('password')}
        />
        <PasswordField label={vi.auth.confirmPassword} autoComplete="new-password" {...form.field('confirm')} />
        <FormError message={message} />
        <Button type="submit" fullWidth loading={register.isPending} disabled={retry.remaining > 0}>
          {register.isPending ? vi.auth.submittingRegister : vi.auth.submitRegister}
        </Button>
      </form>
      <p className="mt-6 text-sm text-text-secondary">
        {vi.auth.haveAccount}{' '}
        <Link to={{ pathname: '/login', search: location.search }} className="font-medium text-primary underline">
          {vi.auth.goLogin}
        </Link>
      </p>
    </AuthCard>
  );
}
