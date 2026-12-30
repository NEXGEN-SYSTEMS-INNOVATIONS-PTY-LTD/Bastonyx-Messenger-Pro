import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { joinSession, createCanvas } from "@microsoft/copilot-sdk/extension";
import manifest from "./extension.json" with { type: "json" };

const extensionDirectory = fileURLToPath(new URL(".", import.meta.url));
const servers = new Map();

async function startServer(instanceId) {
    const server = createServer((req, res) => {
        const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");

        if (req.method === "GET" && requestUrl.pathname === "/dashboard.css") {
            readFile(`${extensionDirectory}dashboard.css`, "utf8")
                .then((body) => {
                    res.setHeader("Content-Type", "text/css; charset=utf-8");
                    res.end(body);
                })
                .catch(() => {
                    res.statusCode = 404;
                    res.end("Not found");
                });
            return;
        }

        if (req.method === "GET" && requestUrl.pathname === "/dashboard.js") {
            readFile(`${extensionDirectory}dashboard.js`, "utf8")
                .then((body) => {
                    res.setHeader("Content-Type", "text/javascript; charset=utf-8");
                    res.end(body);
                })
                .catch(() => {
                    res.statusCode = 404;
                    res.end("Not found");
                });
            return;
        }

        if (req.method === "POST" && requestUrl.pathname === "/action/refresh") {
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({
                conversations: 4,
                unread: 3,
                contacts: 5,
                messages: 18,
            }));
            return;
        }

        if (req.method === "GET" && requestUrl.pathname === "/") {
            readFile(`${extensionDirectory}dashboard.html`, "utf8")
                .then((body) => {
                    res.setHeader("Content-Type", "text/html; charset=utf-8");
                    res.end(body);
                })
                .catch(() => {
                    res.statusCode = 404;
                    res.end("Not found");
                });
            return;
        }

        res.statusCode = 404;
        res.end("Not found");
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return { server, url: `http://127.0.0.1:${port}/` };
}

const actionHandlers = {
    refresh: async () => {
        return {
            conversations: 4,
            unread: 3,
            contacts: 5,
            messages: 18,
        };
    },
};

const [declaration] = manifest.canvases;

await joinSession({
    canvases: { definitions: [
        createCanvas({
            ...declaration,
            actions: declaration.actions?.map((action) => {
                const handler = Object.hasOwn(actionHandlers, action.name)
                    ? actionHandlers[action.name]
                    : undefined;
                if (typeof handler !== "function") {
                    throw new Error(`No handler for action "${action.name}" declared in extension.json`);
                }
                return { ...action, handler };
            }),
            open: async (ctx) => {
                let entry = servers.get(ctx.instanceId);
                if (!entry) {
                    entry = await startServer(ctx.instanceId);
                    servers.set(ctx.instanceId, entry);
                }
                return {
                    title: declaration.displayName,
                    url: entry.url,
                };
            },
            onClose: async (ctx) => {
                const entry = servers.get(ctx.instanceId);
                if (entry) {
                    servers.delete(ctx.instanceId);
                    await new Promise((resolve) => entry.server.close(() => resolve()));
                }
            },
        }),
    ] },
});
