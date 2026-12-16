// client/src/features/auth/LoginPage.tsx — đăng nhập: POST /auth/login { email, password }; sai thông tin →
// 401 INVALID_CREDENTIALS; quá giới hạn (30 lần/phút/IP) → đếm ngược.
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { PasswordField } from '../../components/ui/PasswordField';
import { TextField } from '../../components/ui/TextField';
import { vi } from '../../i18n/vi';
import { ApiError } from '../../lib/api/http';
import { authApi } from './auth.api';
import { AuthCard } from './AuthCard';
import { FormError } from './FormError';
import { collectErrors, emailError, formErrorMessage, useForm } from './form';
import { useCompleteAuth } from './useCompleteAuth';
import { useRetryAfter } from './useRetryAfter';

const INITIAL = { email: '', password: '' };
type Field = keyof typeof INITIAL;

const validate = (v: Record<Field, string>) =>
  collectErrors<Field>({ email: emailError(v.email), password: v.password === '' ? vi.common.required : undefined });

export function LoginPage() {
  const form = useForm(INITIAL, validate);
  const complete = useCompleteAuth();
  const location = useLocation();
  const retry = useRetryAfter();
  const [formError, setFormError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: complete,
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'RATE_LIMITED') {
        setFormError(null);
        retry.start(err.retryAfterSec);
      } else if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') {
        setFormError(vi.auth.invalidCredentials);
      } else {
        setFormError(formErrorMessage(err));
      }
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (login.isPending || retry.remaining > 0) return;
    setFormError(null);
    if (!form.checkAll()) return;
    login.mutate({ email: form.values.email.trim(), password: form.values.password });
  };

  const message = retry.remaining > 0 ? vi.auth.rateLimited(retry.remaining) : formError;

  return (
    <AuthCard title={vi.auth.loginTitle}>
      <form
        aria-label={vi.auth.loginTitle}
        aria-busy={login.isPending || undefined}
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
      >
        <TextField label={vi.auth.email} type="email" autoComplete="email" inputMode="email" {...form.field('email')} />
        <PasswordField label={vi.auth.password} autoComplete="current-password" {...form.field('password')} />
        <FormError message={message} />
        <Button type="submit" fullWidth loading={login.isPending} disabled={retry.remaining > 0}>
          {login.isPending ? vi.auth.submittingLogin : vi.auth.submitLogin}
        </Button>
      </form>
      <p className="mt-6 text-sm text-text-secondary">
        {vi.auth.noAccount}{' '}
        <Link to={{ pathname: '/register', search: location.search }} className="font-medium text-primary underline">
          {vi.auth.goRegister}
        </Link>
      </p>
    </AuthCard>
  );
}
