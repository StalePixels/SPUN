import { mcpMethodNotAllowed } from "@/lib/mcphttp";
import { mcpPost } from "@/lib/mcpserver";

export const POST = mcpPost;
export const GET = mcpMethodNotAllowed;
export const DELETE = mcpMethodNotAllowed;
