// client/src/components/ui/UnreadBadge.tsx — chấm "có tin chưa đọc" trên dòng danh sách chat. Server không đếm số tin
// chưa đọc, chỉ lưu cursor đã xem → client chỉ biết có/không. aria-hidden vì trạng thái đã có trong tên truy cập.
export function UnreadBadge({ unread }: { unread: boolean }) {
  if (!unread) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="unread-badge"
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-pill bg-primary"
    />
  );
}
