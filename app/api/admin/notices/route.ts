import { collectionRoutes } from "@/lib/post-routes";

/** 공지사항 목록·작성(gateway#417). */
export const { GET, POST } = collectionRoutes("notices");
