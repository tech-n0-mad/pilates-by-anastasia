import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

const credentialsPath = process.argv[2];
let downloadedCredentials;
if (credentialsPath) {
  try {
    downloadedCredentials = JSON.parse(await readFile(credentialsPath, "utf8")).installed;
  } catch {
    console.error("Не удалось прочитать скачанный OAuth JSON.");
    process.exit(1);
  }
}

const clientId = process.env.GOOGLE_CLIENT_ID ?? downloadedCredentials?.client_id;
const clientSecret =
  process.env.GOOGLE_CLIENT_SECRET ?? downloadedCredentials?.client_secret;
const port = 53682;
const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;

if (!clientId || !clientSecret) {
  console.error(
    "Передайте путь к скачанному OAuth JSON или добавьте GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в .env.local.",
  );
  process.exit(1);
}

const state = randomBytes(24).toString("hex");
const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
authorizationUrl.search = new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: "code",
  scope: [
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/calendar.events.owned",
  ].join(" "),
  access_type: "offline",
  prompt: "consent",
  state,
}).toString();

console.log("\nОткройте эту ссылку и разрешите отправку писем и управление событиями собственного календаря:\n");
console.log(authorizationUrl.toString());
console.log(`\nRedirect URI для OAuth-клиента: ${redirectUri}\n`);

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", redirectUri);
  if (url.pathname !== "/oauth/callback") {
    response.writeHead(404).end("Not found");
    return;
  }
  if (url.searchParams.get("state") !== state || !url.searchParams.get("code")) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Авторизация не удалась: неверный state или отсутствует code.");
    server.close();
    process.exitCode = 1;
    return;
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code: url.searchParams.get("code"),
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.refresh_token) {
      throw new Error(JSON.stringify(token));
    }

    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end("<h1>Gmail и Google Calendar подключены</h1><p>Можно закрыть эту вкладку и вернуться в терминал.</p>");
    console.log("\nСохраните это значение как секрет GOOGLE_REFRESH_TOKEN:\n");
    console.log(token.refresh_token);
    console.log("\nНе добавляйте его в Git или переписку.\n");
  } catch (error) {
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Не удалось получить refresh token.");
    console.error(error);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.listen(port, "127.0.0.1");
