// client/src/features/settings/ProfileSection.tsx — hồ sơ: ảnh đại diện (POST /users/me/avatar, field `avatar`, chỉ ảnh
// ≤ 10 MB), tên hiển thị (1–50 ký tự) và tên người dùng (3–30 ký tự a–z 0–9 _, server chuyển về chữ thường; trùng →
// USERNAME_ALREADY_EXISTS) lưu bằng PATCH /users/me các trường đã đổi; email chỉ đọc (server không cho đổi).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Copy, Trash2 } from 'lucide-react';
import { useMemo, useRef, type FormEvent } from 'react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { vi } from '../../i18n/vi';
import { MAX_IMAGE_SIZE_BYTES, type UpdateMeRequest, type UserMe } from '../../lib/api/contract';
import { ApiError } from '../../lib/api/http';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { ME_QUERY_KEY, authApi } from '../auth/auth.api';
import { collectErrors, displayNameError, errorFields, formErrorMessage, useForm, usernameError } from '../auth/form';
import { DisplayNameCounter } from '../auth/RegisterPage';
import { SectionSkeleton } from './SectionSkeleton';

type Field = 'displayName' | 'username';

const toPatch = (v: Record<Field, string>, base: UserMe): UpdateMeRequest => {
  const patch: UpdateMeRequest = {};
  if (v.displayName.trim() !== base.displayName) patch.displayName = v.displayName.trim();
  if (v.username !== base.username) patch.username = v.username;
  return patch;
};

const validate = (v: Record<Field, string>) =>
  collectErrors<Field>({ displayName: displayNameError(v.displayName), username: usernameError(v.username) });

function useApplyMe() {
  const queryClient = useQueryClient();
  return (user: UserMe) => {
    queryClient.setQueryData(ME_QUERY_KEY, user);
    useAuthStore.getState().setUser(user);
  };
}

function AvatarPicker({ me }: { me: UserMe }) {
  const input = useRef<HTMLInputElement>(null);
  const apply = useApplyMe();
  const pushToast = useUiStore((s) => s.pushToast);
  const upload = useMutation({
    mutationFn: authApi.uploadAvatar,
    onSuccess: (user) => {
      apply(user);
      pushToast('success', vi.settings.profile.avatarUpdated);
    },
    onError: (err) => {
      pushToast('error', formErrorMessage(err));
    },
  });
  const remove = useMutation({
    mutationFn: authApi.removeAvatar,
    onSuccess: (user) => {
      apply(user);
      pushToast('success', vi.settings.profile.avatarRemoved);
    },
    onError: (err) => {
      pushToast('error', formErrorMessage(err));
    },
  });
  const copyUsername = () => {
    void navigator.clipboard
      .writeText(`@${me.username}`)
      .then(() => {
        pushToast('success', vi.settings.profile.usernameCopied);
      })
      .catch(() => undefined);
  };
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-2/60 shadow-sm">
      <div aria-hidden="true" className="h-20 bg-gradient-to-r from-primary via-indigo-500 to-violet-600" />
      <div className="relative z-10 px-5 pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-end gap-4">
            <div className="-mt-10 inline-flex shrink-0 rounded-pill bg-surface p-1 shadow-md">
              <Avatar name={me.displayName} src={me.avatarUrl} size={76} />
            </div>
            <div className="pt-2">
              <p dir="auto" className="text-lg font-bold text-text">
                {me.displayName}
              </p>
              <button
                type="button"
                onClick={copyUsername}
                aria-label={vi.settings.profile.copyUsername}
                className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary hover:text-primary"
              >
                <span>@{me.username}</span>
                <Copy size={12} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (!file.type.startsWith('image/')) {
                  pushToast('error', vi.settings.profile.avatarNotImage);
                  return;
                }
                if (file.size > MAX_IMAGE_SIZE_BYTES) {
                  pushToast('error', vi.settings.profile.avatarTooLarge);
                  return;
                }
                upload.mutate(file);
              }}
            />
            <Button variant="secondary" loading={upload.isPending} onClick={() => input.current?.click()}>
              <Camera size={16} aria-hidden="true" />
              {vi.settings.profile.changeAvatar}
            </Button>
            {me.avatarUrl ? (
              <Button
                variant="secondary"
                loading={remove.isPending}
                disabled={upload.isPending}
                onClick={() => {
                  remove.mutate();
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                {vi.settings.profile.removeAvatar}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileForm({ me }: { me: UserMe }) {
  const initial = useMemo(() => ({ displayName: me.displayName, username: me.username }), [me]);
  const form = useForm<Field>(initial, validate);
  const apply = useApplyMe();
  const pushToast = useUiStore((s) => s.pushToast);

  const save = useMutation({
    mutationFn: authApi.updateMe,
    onSuccess: (user) => {
      apply(user);
      pushToast('success', vi.settings.saved);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'USERNAME_ALREADY_EXISTS') {
        form.setServerError('username', vi.auth.usernameTaken);
        return;
      }
      if (err instanceof ApiError && err.code === 'DISPLAY_NAME_ALREADY_EXISTS') {
        form.setServerError('displayName', vi.auth.displayNameTaken);
        return;
      }
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        const field = errorFields(err).find((f): f is Field => f === 'displayName' || f === 'username');
        if (field) {
          form.setServerError(field, field === 'username' ? vi.auth.invalidUsername : vi.common.required);
          return;
        }
      }
      pushToast('error', formErrorMessage(err));
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending || !form.checkAll()) return;
    const patch = toPatch(form.values, me);
    if (Object.keys(patch).length === 0) return;
    save.mutate(patch);
  };

  const username = form.field('username');
  const dirty = Object.keys(toPatch(form.values, me)).length > 0;
  return (
    <form aria-label={vi.settings.sections.profile} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField
        label={vi.settings.profile.displayName}
        autoComplete="name"
        hint={<DisplayNameCounter value={form.values.displayName} />}
        {...form.field('displayName')}
      />
      <TextField
        label={vi.settings.profile.username}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        hint={vi.auth.usernameHint}
        {...username}
        onChange={(e) => {
          username.onChange({ target: { value: e.target.value.toLowerCase() } });
        }}
      />
      <TextField label={vi.settings.profile.email} value={me.email} readOnly />
      <div>
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          {vi.common.save}
        </Button>
      </div>
    </form>
  );
}

export function ProfileSection() {
  const cached = useAuthStore((s) => s.user);
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: authApi.me });
  const data = me.data ?? cached;
  return (
    <section aria-labelledby="settings-profile-title" className="flex max-w-xl flex-col gap-4">
      <h2 id="settings-profile-title" className="text-lg font-semibold">
        {vi.settings.sections.profile}
      </h2>
      {data ? (
        <>
          <AvatarPicker me={data} />
          <ProfileForm key={`${data.id}:${data.username}:${data.displayName}`} me={data} />
        </>
      ) : (
        <SectionSkeleton />
      )}
    </section>
  );
}
