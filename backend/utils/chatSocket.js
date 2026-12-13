const Message = require("../models/message");
const Chat = require("../models/chat");

const userRoom = (id) => `user:${id}`;

module.exports = (io) => {
  io.on("connection", async (socket) => {
    const userId = String(socket.user.id);

    socket.join(userRoom(userId));

    try {
      const chats = await Chat.find({
        $or: [{ student: userId }, { instructor: userId }],
        deletedBy: { $ne: userId },
      }).select("_id");

      chats.forEach((chat) => socket.join(String(chat._id)));
    } catch (err) {
      console.error("Failed to join user chat rooms:", err);
    }

    socket.on("joinChat", async (chatId) => {
      try {
        const chat = await Chat.findById(chatId);
        if (!chat) return;
        const isParticipant =
          String(chat.student) === userId || String(chat.instructor) === userId;
        if (!isParticipant) {
          return socket.emit(
            "errorMsg",
            "You do not have permission to access this chat",
          );
        }
        socket.join(String(chatId));
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("leaveChat", (chatId) => socket.leave(String(chatId)));

    socket.on("sendMessage", async ({ chatId, content }, callback) => {
      try {
        const chat = await Chat.findById(chatId);
        if (!chat) return;

        const student = String(chat.student);
        const instructor = String(chat.instructor);
        if (userId !== student && userId !== instructor) return;

        const receiverId = userId === student ? instructor : student;

        const message = await Message.create({
          chat: chatId,
          sender: userId,
          content,
        });

        await Chat.updateOne(
          { _id: chatId },
          {
            $set: { lastMessage: message._id },
            $pull: { deletedBy: { $in: [userId, receiverId] } },
          },
        );

        const populated = await message.populate(
          "sender",
          "firstName lastName image",
        );

        io.to(String(chatId))
          .to(userRoom(receiverId))
          .to(userRoom(userId))
          .emit("newMessage", populated);

        if (callback) callback({ success: true, message: populated });
      } catch (err) {
        console.error(err);
        if (callback) callback({ success: false, error: "Failed to send message" });
      }
    });

    socket.on("markRead", async ({ messageId, chatId }) => {
      try {
        await Message.findByIdAndUpdate(messageId, { isRead: true });
        socket.to(String(chatId)).emit("messageRead", { messageId, readBy: userId });
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("typing", ({ chatId, isTyping }) => {
      socket.to(String(chatId)).emit("userTyping", { userId, isTyping });
    });

    socket.on("disconnect", () => {});
  });
};