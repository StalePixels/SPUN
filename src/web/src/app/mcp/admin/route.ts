import { adminMcpPost } from "@/lib/adminmcpserver";
import { mcpMethodNotAllowed } from "@/lib/mcphttp";

export const POST = adminMcpPost;
export const GET = mcpMethodNotAllowed;
export const DELETE = mcpMethodNotAllowed;
