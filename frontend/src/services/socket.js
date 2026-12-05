import { io } from "socket.io-client";
import { APP_URL } from "../utils/appUrl";
let socket = null;
export const SOCKET_URL = APP_URL.replace(/\/api\/?$/, "");
export const initSocket = (token) => {
  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ["websocket", "polling"],
  });

  socket.on("connect", () => {
    console.log("Socket connected:", socket.id);
  });

  socket.on("connect_error", (error) => {
    console.error("Socket error:", error.message);
  });

  socket.on("disconnect", (reason) => {
    console.log("Socket disconnected:", reason);
  });

  return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
  if (socket) socket.disconnect();
};