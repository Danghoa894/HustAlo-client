// client/src/features/settings/SecuritySection.tsx — đổi mật khẩu tài khoản (POST /auth/change-password).
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { PasswordField } from '../../components/ui/PasswordField';
import { vi } from '../../i18n/vi';
import { ApiError } from '../../lib/api/http';
import { useUiStore } from '../../stores/ui.store';
import { authApi } from '../auth/auth.api';
import { FormError } from '../auth/FormError';
import { collectErrors, formErrorMessage, passwordError, useForm } from '../auth/form';

const INITIAL = { currentPassword: '', newPassword: '', confirmNewPassword: '' };
type Field = keyof typeof INITIAL;

const validate = (v: Record<Field, string>) =>
  collectErrors<Field>({
    currentPassword: v.currentPassword === '' ? vi.common.required : undefined,
    newPassword: passwordError(v.newPassword),
    confirmNewPassword:
      v.confirmNewPassword === ''
        ? vi.common.required
        : v.confirmNewPassword !== v.newPassword
          ? vi.auth.passwordMismatch
          : undefined,
  });

export function SecuritySection() {
  const form = useForm(INITIAL, validate);
  const pushToast = useUiStore((s) => s.pushToast);
  const [formError, setFormError] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: () => {
      pushToast('success', vi.settings.security.changed);
      setFormError(null);
      form.field('currentPassword').onChange({ target: { value: '' } });
      form.field('newPassword').onChange({ target: { value: '' } });
      form.field('confirmNewPassword').onChange({ target: { value: '' } });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'INVALID_CURRENT_PASSWORD') {
        form.setServerError('currentPassword', formErrorMessage(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'SAME_PASSWORD') {
        form.setServerError('newPassword', formErrorMessage(err));
        return;
      }
      setFormError(formErrorMessage(err));
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (change.isPending) return;
    setFormError(null);
    if (!form.checkAll()) return;
    change.mutate({
      currentPassword: form.values.currentPassword,
      newPassword: form.values.newPassword,
    });
  };

  return (
    <section aria-labelledby="settings-security-heading" className="flex max-w-xl flex-col gap-5">
      <div>
        <h2 id="settings-security-heading" className="mb-1 text-xl font-semibold">
          {vi.settings.security.title}
        </h2>
        <p className="text-sm text-text-secondary">{vi.settings.security.hint}</p>
      </div>
      <form
        aria-label={vi.settings.security.title}
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-4 rounded-xl border border-border bg-surface-2/60 p-5"
      >
        <PasswordField
          label={vi.settings.security.currentPassword}
          autoComplete="current-password"
          {...form.field('currentPassword')}
        />
        <PasswordField
          label={vi.settings.security.newPassword}
          autoComplete="new-password"
          hint={vi.auth.passwordHint}
          {...form.field('newPassword')}
        />
        <PasswordField
          label={vi.settings.security.confirmNewPassword}
          autoComplete="new-password"
          {...form.field('confirmNewPassword')}
        />
        <FormError message={formError} />
        <div>
          <Button type="submit" loading={change.isPending}>
            {change.isPending ? vi.settings.security.submitting : vi.settings.security.submit}
          </Button>
        </div>
      </form>
    </section>
  );
}
