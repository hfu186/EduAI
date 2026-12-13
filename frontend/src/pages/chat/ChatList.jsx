/* eslint-disable react/prop-types */
import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSwipeable } from "react-swipeable";
import { getMyChats, deleteChat } from "../../services/operations/chatAPI";
import { BsChatDots, BsSearch, BsTrash } from "react-icons/bs";
import { clearChatUnread } from "../../slices/messageSlice";
import { toast } from "react-hot-toast";
import useAlertDialog from "../../hooks/useAlertDialog";
import { getSocket, initSocket } from "../../services/socket";

const DELETE_WIDTH = 96;

const ChatItem = ({
  chat,
  other,
  unreadCount,
  formatTime,
  onDelete,
  onOpenChat,
  isDeleting,
  t,
}) => {
  const [offset, setOffset] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  const handlers = useSwipeable({
    onSwiping: (e) => {
      if (e.dir === "Left") {
        setOffset(Math.min(Math.abs(e.deltaX), DELETE_WIDTH));
      } else if (e.dir === "Right" && isOpen) {
        setOffset(Math.max(DELETE_WIDTH - Math.abs(e.deltaX), 0));
      }
    },
    onSwipedLeft: (e) => {
      if (Math.abs(e.deltaX) > DELETE_WIDTH * 0.4) {
        setOffset(DELETE_WIDTH);
        setIsOpen(true);
      } else {
        setOffset(0);
        setIsOpen(false);
      }
    },
    onSwipedRight: () => {
      setOffset(0);
      setIsOpen(false);
    },
    onTap: () => {
      if (isOpen) {
        setOffset(0);
        setIsOpen(false);
      } else {
        onOpenChat();
      }
    },
    trackMouse: true,
    preventScrollOnSwipe: true,
    delta: 10,
  });

  const last = chat.lastMessage;
  let preview = t("pages.chat.start_conversation");
  if (last?.content) {
    preview = last.content;
  } else if (last?.messageType === "image") {
    preview = t("pages.chat.sent_image", "Đã gửi một hình ảnh");
  } else if (last?.messageType === "file") {
    preview = t("pages.chat.sent_file", "Đã gửi một tệp");
  }

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div
        className="absolute inset-y-0 right-0 flex items-center justify-center bg-red-600 transition-opacity"
        style={{
          width: DELETE_WIDTH,
          opacity: offset > 0 ? 1 : 0,
        }}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete(chat._id);
          }}
          disabled={isDeleting}
          className="flex flex-col items-center justify-center gap-1 text-white w-full h-full disabled:opacity-60"
        >
          <BsTrash className="text-xl text-yellow-100" />
          <span className="text-xs font-medium text-red-100">
            {isDeleting ? "..." : t("pages.chat.delete", "Xóa")}
          </span>
        </button>
      </div>

      <div
        {...handlers}
        className={`group relative z-10 flex items-center gap-4 p-4 cursor-pointer border transition-transform duration-150 ease-out ${
          unreadCount > 0
            ? "bg-yellow border-red shadow-lg shadow-black/20"
            : "bg-richblack-800 border-transparent hover:bg-richblack-700 hover:border-richblack-600 hover:shadow-lg hover:shadow-black/20"
        }`}
        style={{
          transform: `translateX(-${offset}px)`,
        }}
      >
        <div className="relative flex-shrink-0">
          <img
            src={
              other.image ||
              `https://api.dicebear.com/7.x/initials/svg?seed=${other.firstName}%20${other.lastName}&backgroundColor=7c3aed`
            }
            alt={`${other.firstName} ${other.lastName}`}
            className="w-14 h-14 rounded-full object-cover ring-2 ring-richblack-700 group-hover:ring-yellow-50/40 transition-all duration-200"
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <h3
              className={`truncate transition-colors ${
                unreadCount > 0
                  ? "font-bold text-white"
                  : "font-semibold text-richblack-5 group-hover:text-yellow-50"
              }`}
            >
              {other.firstName} {other.lastName}
            </h3>
            {last?.createdAt && (
              <span
                className={`shrink-0 whitespace-nowrap text-xs ${
                  unreadCount > 0
                    ? "font-semibold text-yellow-50"
                    : "text-richblack-500"
                }`}
              >
                {formatTime(last.createdAt)}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-3">
            <p
              className={`truncate text-sm ${
                unreadCount > 0
                  ? "font-semibold text-richblack-5"
                  : "text-richblack-400"
              }`}
            >
              {preview}
            </p>
            {unreadCount > 0 && (
              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-500 px-1.5 text-[11px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const ChatList = () => {
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const chatsRef = useRef([]);

  const { token } = useSelector((state) => state.auth);
  const { user } = useSelector((state) => state.profile);
  const { unreadChats = {} } = useSelector((state) => state.messages);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const confirm = useAlertDialog();

  const locale = i18n.language?.startsWith("vi") ? "vi-VN" : "en-US";

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  const reloadChats = useCallback(async () => {
    try {
      const res = await getMyChats(token);
      setChats(res || []);
    } catch (error) {
      console.error(error);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;

    const fetchChats = async () => {
      setLoading(true);
      try {
        const res = await getMyChats(token);
        setChats(res || []);
      } catch (error) {
        console.error(error);
        setChats([]);
      } finally {
        setLoading(false);
      }
    };
    fetchChats();
  }, [token]);

  useEffect(() => {
    if (!token) return;

    const socket = getSocket() || initSocket(token);

    const handleNewMessage = (message) => {
      const chatId = String(message.chat);
      const exists = chatsRef.current.some((c) => String(c._id) === chatId);

      if (!exists) {
        reloadChats();
        return;
      }

      setChats((prev) => {
        const index = prev.findIndex((c) => String(c._id) === chatId);
        if (index === -1) return prev;
        return [
          { ...prev[index], lastMessage: message },
          ...prev.filter((c) => String(c._id) !== chatId),
        ];
      });
    };

    socket.on("newMessage", handleNewMessage);

    return () => {
      socket.off("newMessage", handleNewMessage);
    };
  }, [token, reloadChats]);

  const getOtherPerson = (chat) => {
    if (!user?._id) return null;
    return String(chat.student?._id) === String(user._id)
      ? chat.instructor
      : chat.student;
  };

  const formatTime = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const diff = (new Date() - date) / 1000;

    if (diff < 60) return t("pages.chat.just_now");
    if (diff < 3600)
      return `${Math.floor(diff / 60)} ${t("pages.chat.minutes")}`;
    if (diff < 86400)
      return date.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
      });
    if (diff < 604800)
      return date.toLocaleDateString(locale, { weekday: "short" });
    return date.toLocaleDateString(locale, {
      day: "2-digit",
      month: "2-digit",
    });
  };

  const filteredChats = chats.filter((chat) => {
    const other = getOtherPerson(chat);
    if (!other) return false;
    const name = `${other.firstName} ${other.lastName}`.toLowerCase();
    return name.includes(searchTerm.toLowerCase());
  });

  const handleDeleteChat = async (chatId) => {
    const confirmed = await confirm({
      title: t("pages.chat.confirm_delete_title", "Xóa cuộc trò chuyện?"),
      description: t(
        "pages.chat.confirm_delete_desc",
        ),
      confirmText: t("pages.chat.delete", "Xóa"),
      isDestructive: true,
    });

    if (!confirmed) return;

    try {
      setDeletingId(chatId);
      await deleteChat(chatId, user._id, token);
      setChats((prev) => prev.filter((c) => c._id !== chatId));
      dispatch(clearChatUnread(chatId));
      toast.success(t("pages.chat.deleted", "Đã xóa cuộc trò chuyện."));
    } catch (error) {
      console.error("Delete chat failed:", error);
      toast.error(
        t("pages.chat.delete_failed", "Xóa thất bại. Vui lòng thử lại."),
      );
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="w-full max-w-2xl mx-auto px-4 ">
        <div className="h-8 w-40 bg-richblack-700 rounded-lg mb-8 animate-pulse" />
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex items-center gap-4 p-4 rounded-2xl bg-richblack-800/60 animate-pulse"
            >
              <div className="w-14 h-14 rounded-full bg-richblack-700" />
              <div className="flex-1 space-y-2">
                <div className="h-4 bg-richblack-700 rounded w-1/3" />
                <div className="h-3 bg-richblack-700 rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-2 items-center justify-center">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold text-richblack-5 tracking-tight">
          {t("pages.chat.messages")}
        </h1>
      </div>

      <div className="relative mb-4">
        <BsSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-richblack-400 text-lg" />
        <input
          type="text"
          placeholder={t("pages.chat.search_placeholder")}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-richblack-800 border border-richblack-700 rounded-2xl py-3.5 pl-12 pr-4 text-richblack-5 placeholder:text-richblack-500 focus:outline-none focus:ring-2 focus:ring-yellow-50/30 focus:border-yellow-50/50 transition-all duration-200"
        />
      </div>

      {filteredChats.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-24 h-24 rounded-full bg-gradient-to-br from-richblack-800 to-richblack-900 flex items-center justify-center mb-6 shadow-lg">
            <BsChatDots className="text-5xl text-richblack-500" />
          </div>
          <h3 className="text-xl font-semibold text-richblack-100 mb-2">
            {searchTerm
              ? t("pages.chat.no_results")
              : t("pages.chat.no_conversations")}
          </h3>
          <p className="text-richblack-400 max-w-xs">
            {searchTerm
              ? t("pages.chat.try_search")
              : t("pages.chat.start_conversation")}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredChats.map((chat) => {
            const other = getOtherPerson(chat);
            if (!other) return null;

            return (
              <ChatItem
                key={chat._id}
                chat={chat}
                other={other}
                unreadCount={unreadChats?.[chat._id] || 0}
                formatTime={formatTime}
                isDeleting={deletingId === chat._id}
                t={t}
                onDelete={handleDeleteChat}
                onOpenChat={() => {
                  dispatch(clearChatUnread(chat._id));
                  navigate(`/chat/${chat._id}`);
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ChatList;