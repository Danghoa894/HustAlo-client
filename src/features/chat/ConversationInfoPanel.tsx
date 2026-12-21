// client/src/features/chat/ConversationInfoPanel.tsx — cột thông tin hội thoại bên phải:
// ảnh đại diện, thành viên nhóm, kho Ảnh đã chia sẻ (mở ImageLightbox khi bấm) và kho Tệp tải xuống.
import { FileText, Images, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Avatar, safeImageUrl } from '../../components/ui/Avatar';
import { IconButton } from '../../components/ui/IconButton';
import { vi } from '../../i18n/vi';
import type { Conversation, Message } from '../../lib/api/contract';
import { formatBytes } from '../../lib/time/format';
import { roomAvatar, roomName } from './ChatHeader';
import { ImageLightbox } from './ImageLightbox';

export interface ConversationInfoPanelProps {
  conversation: Conversation;
  meId: string;
  messages: readonly Message[];
  onClose: () => void;
}

export function ConversationInfoPanel({ conversation, meId, messages, onClose }: ConversationInfoPanelProps) {
  const [preview, setPreview] = useState<{ src: string; name: string } | null>(null);
  const title = roomName(conversation, meId);
  const peer = conversation.type === 'DIRECT' ? conversation.members.find((m) => m.userId !== meId)?.user : undefined;

  const { photos, files } = useMemo(() => {
    const imgList: { id: string; url: string; name: string }[] = [];
    const fileList: { id: string; url: string; name: string; size: number }[] = [];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (!m || m.recalledAt !== null || !m.file) continue;
      const url = safeImageUrl(m.file.url);
      if (!url) continue;
      if (m.type === 'IMAGE') imgList.push({ id: m.id, url, name: m.file.name });
      else if (m.type === 'FILE') fileList.push({ id: m.id, url, name: m.file.name, size: m.file.size });
    }
    return { photos: imgList, files: fileList };
  }, [messages]);

  return (
    <aside
      aria-label={vi.chat.infoPanel.title}
      className="flex h-full w-full flex-col border-l border-border bg-surface-2 md:w-80 md:shrink-0"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold text-text">{vi.chat.infoPanel.title}</h3>
        <IconButton label={vi.common.close} icon={<X size={18} aria-hidden="true" />} onClick={onClose} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        <div className="flex flex-col items-center text-center">
          <Avatar name={title} src={roomAvatar(conversation, meId)} size={72} />
          <p dir="auto" className="mt-3 text-base font-semibold text-text">
            {title}
          </p>
          {peer ? (
            <p className="text-xs text-text-secondary">@{peer.username}</p>
          ) : (
            <p className="text-xs text-text-secondary">{vi.chat.memberCount(conversation.memberCount)}</p>
          )}
        </div>

        {conversation.type === 'GROUP' ? (
          <section className="mt-6 border-t border-border pt-4">
            <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary">
              <Users size={14} aria-hidden="true" />
              {vi.chat.infoPanel.members(conversation.members.length)}
            </h4>
            <ul className="flex flex-col gap-2">
              {conversation.members.map((member) => (
                <li key={member.userId} className="flex items-center gap-2.5">
                  <Avatar name={member.user.displayName} src={member.user.avatarUrl} size={30} />
                  <span dir="auto" className="min-w-0 flex-1 truncate text-sm text-text">
                    {member.user.displayName}
                  </span>
                  {member.role === 'OWNER' ? (
                    <span className="shrink-0 rounded-pill bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {vi.groups.roles.OWNER}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-6 border-t border-border pt-4">
          <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary">
            <Images size={14} aria-hidden="true" />
            {vi.chat.infoPanel.photos(photos.length)}
          </h4>
          {photos.length === 0 ? (
            <p className="text-xs text-text-secondary">{vi.chat.infoPanel.noPhotos}</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {photos.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  aria-label={vi.chat.openImage(photo.name)}
                  onClick={() => {
                    setPreview({ src: photo.url, name: photo.name });
                  }}
                  className="aspect-square overflow-hidden rounded-md border border-border/60 bg-surface transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <img src={photo.url} alt={photo.name} loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="mt-6 border-t border-border pt-4">
          <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary">
            <FileText size={14} aria-hidden="true" />
            {vi.chat.infoPanel.files(files.length)}
          </h4>
          {files.length === 0 ? (
            <p className="text-xs text-text-secondary">{vi.chat.infoPanel.noFiles}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {files.map((f) => (
                <li key={f.id}>
                  <a
                    href={f.url}
                    download={f.name}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-surface px-2.5 py-2 text-sm transition-colors hover:bg-surface-3"
                  >
                    <FileText size={16} aria-hidden="true" className="shrink-0 text-primary" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span dir="auto" className="truncate font-medium text-text">
                        {f.name}
                      </span>
                      <span className="text-xs text-text-secondary">{formatBytes(f.size)}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {preview ? (
        <ImageLightbox
          src={preview.src}
          name={preview.name}
          onClose={() => {
            setPreview(null);
          }}
        />
      ) : null}
    </aside>
  );
}
