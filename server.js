import { server } from "./http.js";
server.listen(4173, "127.0.0.1", () =>
  console.log("http://127.0.0.1:4173/notice?count=2"),
);
