import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getRuntimeEnv } from "@/lib/runtime-env";

export async function getAuthorizedAdmin() {
  const user = await getChatGPTUser();
  const adminEmail = getRuntimeEnv().ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!user || !adminEmail || user.email.toLocaleLowerCase("en-US") !== adminEmail) {
    return null;
  }
  return user;
}
