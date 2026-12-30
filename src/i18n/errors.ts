// client/src/i18n/errors.ts — ánh xạ mã lỗi của hustalo-server (ApiError, error.middleware.ts, ACK socket) → chuỗi
// hiển thị. Không bao giờ hiển thị error.message của server; mã không biết → UNKNOWN_ERROR_MESSAGE.
export const UNKNOWN_ERROR_MESSAGE = 'Đã có lỗi xảy ra. Vui lòng thử lại.';

export const ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  INVALID_INPUT: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  INVALID_ID: 'Không tìm thấy nội dung bạn yêu cầu.',
  NOT_FOUND: 'Không tìm thấy nội dung bạn yêu cầu.',
  AUTH_REQUIRED: 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.',
  INVALID_ACCESS_TOKEN: 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.',
  INVALID_REFRESH_TOKEN: 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.',
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng',
  INVALID_CURRENT_PASSWORD: 'Mật khẩu hiện tại không đúng',
  SAME_PASSWORD: 'Mật khẩu mới phải khác mật khẩu hiện tại',
  EMAIL_ALREADY_EXISTS: 'Email này đã được sử dụng',
  USERNAME_ALREADY_EXISTS: 'Tên người dùng đã tồn tại',
  DISPLAY_NAME_ALREADY_EXISTS: 'Tên hiển thị đã tồn tại',
  OTP_REQUIRED: 'Vui lòng nhập mã xác thực OTP đã gửi tới email.',
  OTP_INVALID: 'Mã xác thực OTP không chính xác.',
  OTP_EXPIRED: 'Mã xác thực OTP đã hết hạn. Vui lòng gửi lại mã mới.',
  OTP_TOO_MANY_ATTEMPTS: 'Bạn đã nhập sai mã OTP quá nhiều lần. Vui lòng gửi lại mã mới.',
  DUPLICATE_VALUE: 'Dữ liệu đã tồn tại.',
  USER_NOT_FOUND: 'Không tìm thấy người dùng.',
  INVALID_TARGET: 'Không thể thực hiện thao tác này với chính bạn.',
  RATE_LIMITED: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
  // Bạn bè / chặn
  ALREADY_FRIENDS: 'Hai bạn đã là bạn bè.',
  REQUEST_EXISTS: 'Đã có lời mời kết bạn giữa hai bạn.',
  REQUEST_NOT_FOUND: 'Lời mời kết bạn không còn tồn tại.',
  FRIENDSHIP_BLOCKED: 'Không thể kết bạn vì một trong hai người đã chặn người kia.',
  USER_BLOCKED: 'Không thể nhắn tin hoặc gọi vì một trong hai người đã chặn người kia.',
  BLOCK_NOT_FOUND: 'Bạn chưa chặn người này.',
  // Hội thoại / nhóm
  CONVERSATION_FORBIDDEN: 'Bạn không còn là thành viên của cuộc trò chuyện này.',
  CONVERSATION_NOT_FOUND: 'Không tìm thấy cuộc trò chuyện.',
  NOT_ENOUGH_MEMBERS: 'Nhóm cần ít nhất 2 thành viên khác ngoài bạn.',
  INVALID_MEMBERS: 'Có người dùng không tồn tại trong danh sách đã chọn.',
  GROUP_REQUIRED: 'Thao tác này chỉ dùng cho nhóm.',
  OWNER_REQUIRED: 'Chỉ trưởng nhóm mới thực hiện được thao tác này.',
  OWNER_CANNOT_REMOVE_SELF: 'Trưởng nhóm không thể tự xóa mình khỏi nhóm.',
  MEMBER_NOT_FOUND: 'Người này không còn trong nhóm.',
  // Tin nhắn / tệp
  MESSAGE_NOT_FOUND: 'Tin nhắn không còn tồn tại.',
  MESSAGE_FORBIDDEN: 'Bạn chỉ có thể sửa hoặc thu hồi tin nhắn của mình.',
  MESSAGE_RECALLED: 'Tin nhắn đã bị thu hồi.',
  EDIT_WINDOW_EXPIRED: 'Chỉ có thể sửa tin nhắn trong 15 phút sau khi gửi.',
  RECALL_WINDOW_EXPIRED: 'Chỉ có thể thu hồi tin nhắn trong 24 giờ sau khi gửi.',
  INVALID_REPLY: 'Tin nhắn được trả lời không thuộc cuộc trò chuyện này.',
  FILE_REQUIRED: 'Vui lòng chọn tệp.',
  FILE_TYPE_NOT_ALLOWED: 'Không được gửi tệp thực thi (.exe, .bat, .sh…).',
  UPLOAD_ERROR: 'Không tải được tệp lên (tệp quá lớn hoặc không hợp lệ).',
  // Cuộc gọi
  CALL_NOT_FOUND: 'Cuộc gọi không còn tồn tại.',
  SOCKET_ERROR: 'Không thực hiện được thao tác. Vui lòng thử lại.',
  SERVICE_UNAVAILABLE: 'Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau.',
  INTERNAL_SERVER_ERROR: UNKNOWN_ERROR_MESSAGE,
};

export function errorMessage(code: string | undefined | null): string {
  return (code && ERROR_MESSAGES[code]) || UNKNOWN_ERROR_MESSAGE;
}
