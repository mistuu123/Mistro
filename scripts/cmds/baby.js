const axios = require('axios');

const APIS = "https://raw.githubusercontent.com/aryannix/stuffs/master/raw/apis.json";
const SECONDARY_API = "https://noobs-api.top/dipto";
let PRIMARY_API = null;

async function baseApiUrl() {
    if (PRIMARY_API) return PRIMARY_API;
    const { data } = await axios.get(APIS, { timeout: 15000 });
    if (!data || typeof data.api !== "string" || !data.api.trim()) {
        throw new Error("Invalid JSON format or missing 'api' field in GitHub.");
    }
    PRIMARY_API = data.api.trim().replace(/\/+$/, "");
    return PRIMARY_API;
}

function looksLikeErrorPayload(raw) {
    if (!raw || typeof raw !== "object") return true;
    if (raw.error) return true;
    const text = `${raw.reply ?? ""} ${raw.message ?? ""}`;
    return /cannot read propert|undefined|is not a function|internal server error|^error:/i.test(text);
}

function normalize(raw, source) {
    return {
        ...raw,
        reply: raw.reply ?? "🤔 I couldn't come up with a reply.",
        message: raw.message ?? "✅ Done (the API didn't send a confirmation message).",
        _source: source
    };
}

async function callApi(endpoint, params = {}, useFallback = true, trustPrimary = false) {
    let firstError;
    try {
        const base = await baseApiUrl();
        const { data } = await axios.get(`${base}${endpoint}`, { params, timeout: 20000 });
        if (trustPrimary && data && typeof data === "object") return normalize(data, "apisx");
        if (!looksLikeErrorPayload(data)) return normalize(data, "apisx");
        firstError = new Error(`baby-apisx returned a bad payload: ${JSON.stringify(data)}`);
    } catch (e) {
        firstError = e;
        PRIMARY_API = null;
    }

    if (!useFallback) throw firstError;

    try {
        const { data } = await axios.get(`${SECONDARY_API}${endpoint}`, { params, timeout: 20000 });
        if (!looksLikeErrorPayload(data)) return normalize(data, "dipto");
        throw new Error(`Dipto API returned a bad payload: ${JSON.stringify(data)}`);
    } catch (e) {
        console.log("baby: baby-apisx failed ->", firstError?.message);
        console.log("baby: dipto failed ->", e.message);
        throw new Error("Both baby APIs are currently unavailable. Please try again later.");
    }
}

const utils = {
    realMention: (name, uid, message) => {
        const finalMessage = `『 ${name} 』\n\n${message}`;
        return { body: finalMessage, mentions: [{ tag: name, id: uid }] };
    }
};

const triggers = ["baby", "pakhi", "nubri", "jan", "babu", "janu", "bot", "sabu", "sraboni", "hinata", "kotti", "alya"];

const ATTACHMENT_ENDPOINTS = {
    sticker: "sticker",
    photo: "picture",
    animated_image: "picture",
    video: "video",
    audio: "voice"
};

const TEACH_TYPES = ["sticker", "picture", "video", "voice"];

function withNotice(data, text) {
    if (data && data.updateMsg) return `${text}\n\n${data.updateMsg}`;
    return text;
}

function sendReplyable(api, event, message) {
    return api.sendMessage(message, event.threadID, (error, info) => {
        if (info) {
            global.GoatBot.onReply.set(info.messageID, {
                commandName: module.exports.config.name,
                type: "reply",
                messageID: info.messageID,
                author: event.senderID
            });
        }
    }, event.messageID);
}

function getAttachmentEndpoint(attachments) {
    if (!attachments || attachments.length === 0) return null;
    return ATTACHMENT_ENDPOINTS[attachments[0]?.type] || null;
}

async function sendAttachmentReply(api, event, attachments) {
    const endpoint = getAttachmentEndpoint(attachments);
    if (!endpoint) return false;
    try {
        const data = await callApi(`/baby/${endpoint}`, { senderID: event.senderID, font: 1 }, false);
        await sendReplyable(api, event, withNotice(data, data.reply || "No response."));
        return true;
    } catch (e) {
        console.log("baby: attachment reply failed ->", e.message);
        return false;
    }
}

function splitFirstDash(str) {
    const idx = str.indexOf("-");
    if (idx === -1) return [str.trim(), ""];
    return [str.slice(0, idx).trim(), str.slice(idx + 1).trim()];
}

async function getTeacherName(usersData, uid) {
    try {
        return (await usersData.getName(uid)) || "Unknown";
    } catch (_) {
        return "Unknown";
    }
}

module.exports.config = {
    name: "baby",
    aliases: ["bby"],
    version: "13.1",
    author: "xalman",
    countDown: 0,
    role: 0,
    description: "api by Aryan Mugdho || dipto",
    category: "BOX CHAT",
    guide: {
        en: "{pn} [anyMessage] OR\nteach [YourMessage] - [Reply1], [Reply2], [Reply3]... OR\nteach react [YourMessage] - [react1], [react2]... OR\nteach amar [YourMessage] - [reply] OR\nteach sticker - [Reply1], [Reply2]... OR\nteach picture - [Reply1], [Reply2]... OR\nteach video - [Reply1], [Reply2]... OR\nteach voice - [Reply1], [Reply2]... OR\nedit [YourMessage] - [OldReply] - [NewReply] OR\nmsg [YourMessage] OR\nlist OR\nlist all"
    }
};

module.exports.onStart = async ({ api, event, args, usersData }) => {
    try {
        const input = args.join(" ").toLowerCase();
        const uid = event.senderID;

        if (!args[0]) {
            if (event.attachments && event.attachments.length > 0) {
                const handled = await sendAttachmentReply(api, event, event.attachments);
                if (handled) return;
            }
            const ran = ["Bolo baby", "hum", "type help baby", "type !baby hi"];
            return sendReplyable(api, event, ran[Math.floor(Math.random() * ran.length)]);
        }

        if (args[0] === 'list') {
            const data = await callApi('/baby', { list: 'all' }, true, true);
            if (args[1] === 'all') {
                const limit = parseInt(args[2]) || 100;
                const limited = data?.teacher?.teacherList?.slice(0, limit) || [];
                const teachers = await Promise.all(limited.map(async (item) => {
                    const number = Object.keys(item)[0];
                    const value = item[number];
                    const name = await usersData.getName(number).catch(() => number) || number;
                    return { name, value };
                }));
                teachers.sort((a, b) => b.value - a.value);
                const output = teachers.map((t, i) => `${i + 1}/ ${t.name}: ${t.value}`).join('\n');
                return sendReplyable(api, event, withNotice(data, `Total Teach = ${data.length}\n👑 | List of Teachers of baby\n${output}`));
            }
            return sendReplyable(api, event, withNotice(data, `❇️ | Total Teach = ${data.length || "api off"}\n♻️ | Total Response = ${data.responseLength || "api off"}`));
        }

        if (args[0] === 'msg') {
            const key = input.replace(/^msg\s*/, "").trim();
            if (!key) return sendReplyable(api, event, '❌ | Invalid format! Use: msg [YourMessage]');
            const data = await callApi('/baby', { list: key });
            return sendReplyable(api, event, withNotice(data, `Message ${key} = ${data.data}`));
        }

        if (args[0] === 'edit') {
            const parts = input.replace(/^edit\s*/, "").split(/\s*-\s*/);
            const editKey = parts[0]?.trim();
            const oldReply = parts[1]?.trim();
            const newReply = parts[2]?.trim();
            if (!editKey || !oldReply || !newReply) {
                return sendReplyable(api, event, '❌ | Invalid format! Use: edit [YourMessage] - [OldReply] - [NewReply]');
            }
            const data = await callApi('/baby', { edit: editKey, oldReply, replace: newReply, senderID: uid });
            return sendReplyable(api, event, withNotice(data, `${data.message}`));
        }

        if (args[0] === 'teach' && TEACH_TYPES.includes(args[1])) {
            const type = args[1];
            const rest = input.replace(new RegExp(`^teach\\s+${type}\\s*`), "").replace(/^-\s*/, "").trim();
            if (!rest) return sendReplyable(api, event, `❌ | Invalid format! Use: teach ${type} - [Reply1], [Reply2]...`);
            const data = await callApi(`/baby/${type}`, { teach: 1, reply: rest, senderID: uid }, false);
            return sendReplyable(api, event, withNotice(data, `✅ ${data.message}`));
        }

        if (args[0] === 'teach' && args[1] === 'amar') {
            const [left, reply] = splitFirstDash(input.replace(/^teach\s+amar\s*/, ""));
            if (!left || !reply || reply.length < 2) return sendReplyable(api, event, '❌ | Invalid format! Use: teach amar [YourMessage] - [reply]');
            const data = await callApi('/baby', { teach: left, senderID: uid, reply, key: 'intro' });
            return sendReplyable(api, event, withNotice(data, `✅ Intro reply added: ${data.message}`));
        }

        if (args[0] === 'teach' && args[1] === 'react') {
            const [left, react] = splitFirstDash(input.replace(/^teach\s+react\s*/, ""));
            if (!left || !react || react.length < 2) return sendReplyable(api, event, '❌ | Invalid format! Use: teach react [YourMessage] - ❤️, 😀');
            const data = await callApi('/baby', { teach: left, react });
            return sendReplyable(api, event, withNotice(data, `✅ Reacts added: ${data.message}`));
        }

        if (args[0] === 'teach') {
            const [left, reply] = splitFirstDash(input.replace(/^teach\s*/, ""));
            if (!left || !reply || reply.length < 2) return sendReplyable(api, event, '❌ | Invalid format! Use: teach [YourMessage] - [Reply1], [Reply2]');
            const data = await callApi('/baby', { teach: left, reply, senderID: uid, threadID: event.threadID });
            const teacherName = await getTeacherName(usersData, uid);
            return sendReplyable(api, event, withNotice(data, `✅ Replies added: ${data.message}\n👤 Teacher: ${teacherName}\n📚 Total Teachs: ${data.teachs || 0}`));
        }

        if (/amar name ki|amr nam ki|amar nam ki|amr name ki|whats my name/.test(input)) {
            const data = await callApi('/baby', { text: 'amar name ki', senderID: uid, key: 'intro' });
            return sendReplyable(api, event, withNotice(data, data.reply || "No response."));
        }

        const data = await callApi('/baby', { text: input, senderID: uid, threadID: event.threadID, font: 1 });
        return sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    } catch (e) {
        console.log(e);
        return sendReplyable(api, event, `Error: ${e.message}`);
    }
};

module.exports.onReply = async ({ api, event }) => {
    try { if (global.botLock === true) 
        if (event.type !== "message_reply") return;

        if (event.attachments && event.attachments.length > 0) {
            const handled = await sendAttachmentReply(api, event, event.attachments);
            if (handled) return;
        }

        const body = event.body?.toLowerCase() || "";
        if (!body.trim()) return;

        const data = await callApi('/baby', { text: body, senderID: event.senderID, threadID: event.threadID, font: 1 });
        await sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    } catch (err) {
        return sendReplyable(api, event, `Error: ${err.message}`);
    }
};

module.exports.onChat = async ({ api, event, usersData }) => {
   try { if (global.botLock === true) return;
    
    
    
        const body = event.body ? event.body.toLowerCase().trim() : "";
        const trigger = triggers.find(t => body === t || body.startsWith(`${t} `));
        if (!trigger) return;

        if (event.attachments && event.attachments.length > 0) {
            const handled = await sendAttachmentReply(api, event, event.attachments);
            if (handled) return;
        }

        const arr = body.slice(trigger.length).trim();
        const uid = event.senderID;

        if (!arr) {
            const senderName = (await usersData.getName(uid).catch(() => null)) || "User";
            const baseReplies = [
                "༺ আমারে ডাক দিলা কেন? আমি এখন , hentai খুঁজি ডিস্টার্ব করো না। ༻ 👀😒", "𝐚𝐦𝐫 𝐧𝐚𝐦 𝐛𝐨𝐭 𝐧𝐚 𝐚𝐦𝐫 𝐚𝐤𝐭𝐚 𝐜𝐮𝐭𝐞 𝐧𝐚𝐦𝐞 𝐚𝐬𝐞 𝐬𝐚𝐛𝐮 𝐨𝐢𝐭𝐡𝐚 𝐝𝐡𝐨𝐫𝐞 𝐝𝐚𝐤𝐨 😒", "𝐓𝐨𝐦𝐫 𝐟𝐚𝐯𝐨𝐮𝐫𝐢𝐭𝐞 𝐰𝐚𝐢𝐟𝐮 𝐤𝐞 𝐚𝐧𝐢𝐦𝐞 𝐠𝐢𝐫𝐥𝐬? ", "𝐇𝐮𝐦 𝐁𝐨𝐥𝐨 ",
                "𝐁𝐞𝐛𝐲 𝐭𝐨𝐦𝐢 𝐤𝐨𝐢 𝐭𝐨𝐦𝐫𝐞 ビスサム 𝐨𝐧𝐤 𝐦𝐢𝐬𝐬 🥺 𝐤𝐨𝐫𝐭𝐚𝐬𝐢, 𝐭𝐨𝐦𝐫𝐚 𝐤𝐢 𝐣𝐚𝐧𝐨 𝐚𝐦𝐫 𝐁𝐚𝐛𝐲 𝐤𝐨𝐢 𝐚𝐬𝐞 ?", "𝐇𝐚 𝐁𝐨𝐥𝐨 𝐒𝐡𝐮𝐧𝐭𝐚𝐬𝐢", "(⁠｡⁠♡⁠‿⁠♡⁠｡⁠)💗🌸 𝐊𝐨𝐭𝐭𝐚 𝐀𝐢𝐬𝐨𝐬 𝐓𝐮𝐢 𝐀𝐭𝐨𝐤𝐡𝐧 𝐏𝐨𝐫𝐞 𝐌𝐨𝐧𝐞 𝐏𝐨𝐫𝐥𝐨 𝐀𝐦𝐫 𝐊𝐨𝐭𝐡𝐚 🌸💗(⁠｡⁠♡⁠‿⁠♡⁠｡⁠)", "ha bolo  amr pise na lagre ki toder hoina bolto 😒 ", 
                " 𝐤𝐢 𝐡𝐨𝐢𝐬𝐞 𝐦𝐞𝐭𝐚𝐥 𝐚𝐭𝐨 𝐝𝐚𝐤𝐨𝐬 𝐤𝐧 🙄",  "✦ Hmm? Bσlσ Kí Hσísє? ✦", "𝐃𝐚𝐫𝐥𝐢𝐧𝐠... 𝐊𝐢 𝐡𝐨𝐢𝐬𝐞? ╰⁠(⁠⸝⁠⸝⁠⸝⁠´⁠꒳⁠`⁠⸝⁠⸝⁠⸝⁠)⁠╯", "(⁠≧⁠▽⁠≦⁠) 𝐀𝐦𝐢 𝐀𝐧𝐢𝐦𝐞 𝐃𝐞𝐤𝐡𝐭𝐚𝐬𝐢 𝐃𝐢𝐬𝐭𝐮𝐫𝐛 𝐊𝐨𝐫𝐢𝐬 𝐍𝐚 𝐓𝐨 (⁠≧⁠▽⁠≦⁠)🍿📺",
                "বেবি না ডাইকা আমার বস ★༒︎𝚂𝙰𝙼𝚄༒︎★ একটা গার্লফ্রেন্ড খুঁজে দেও, আর মেয়ে হইলে তুমিই হইয়া যাও-🥺", "𝐇𝐮𝐦", "𝐚𝐦𝐫 𝐧𝐚𝐦 𝐛𝐨𝐭 𝐧𝐚,  💕𝐚𝐤𝐭𝐚 𝐜𝐮𝐭𝐞 𝐧𝐚𝐦𝐞 𝐚𝐬𝐞 𝐬𝐚𝐛𝐮, 𝐨𝐢𝐫𝐚 𝐝𝐡𝐨𝐫𝐞 𝐝𝐚𝐤𝐨💫 🌸", "(⁠≧⁠▽⁠≦⁠) 𝐎𝐧𝐢𝐢-𝐜𝐡𝐚𝐧! 𝐄𝐤𝐭𝐮 𝐏𝐨𝐫𝐞 𝐀𝐬𝐨, 𝐀𝐦𝐢 𝐀𝐧𝐢𝐦𝐞 𝐃𝐞𝐤𝐡𝐭𝐚𝐬𝐢! 🍿",
                "ঘুমাইতেছিলাম রে ভাই, ডাক দিয়া শান্তি নষ্ট করলি-🥱😡", "𝐇𝐚 𝐁𝐨𝐥𝐨 ", "(⁠｡⁠•̀⁠ᴗ⁠-⁠)⁠✧ ビスサム-𝐤𝐮𝐧, 𝐀𝐦𝐢 𝐒𝐨𝐛𝐬𝐨𝐦𝐨𝐲 𝐓𝐨𝐦𝐚𝐤𝐞 𝐃𝐞𝐤𝐡𝐭𝐚𝐬𝐢! ✧",
                "𝐛𝐞𝐛𝐲 𝐭𝐨𝐦𝐢 ビスサム 𝐤𝐢 𝐚𝐬𝐨 𝐚𝐢 𝐠𝐫𝐨𝐮𝐩 𝐞 𝐧𝐚 𝐭𝐡𝐚𝐤𝐥𝐞 𝐫𝐞𝐩𝐥𝐲 𝐝𝐢𝐛𝐨 𝐧𝐚", "𝐊𝐲𝐚𝐚! 𝐊𝐢 𝐡𝐨𝐢𝐬𝐞? 𝐓𝐮𝐦𝐢 𝐞𝐭𝐨 𝐜𝐮𝐭𝐞 𝐤𝐧!😫 ", " 𝐓𝐨𝐦𝐢 𝐀𝐦𝐫 𝐓𝐲𝐩𝐞 𝐃𝐞𝐤𝐡𝐞 𝐏𝐫𝐞𝐦𝐞 𝐏𝐨𝐫𝐨 𝐍𝐚, 𝐓𝐨𝐦𝐢 𝐀𝐤𝐡𝐧 𝐆𝐞𝐧𝐣𝐮𝐭𝐬𝐮 𝐓𝐞 𝐀𝐬𝐨 🤧", "𝐇𝐮𝐦 𝐊𝐢 𝐇𝐨𝐢𝐬𝐞 ",
                "তোমর ডাক শুনে আমার ভিজে গেছে টা-🥵 মানে চোখ তুমি কি ভাবতেছ যা দুষ্টু", "💗 𝐤𝐨𝐢 𝐭𝐨𝐦𝐢 ビスサム 𝐬𝐨𝐧𝐚 🥺", "🎀 𝐌𝐦𝐦𝐦... 𝐓𝐮𝐦𝐢 𝐀𝐦𝐚𝐫 𝐎𝐧𝐢𝐢-𝐂𝐡𝐚𝐧 ビスサム 𝐄𝐫 𝐌𝐨𝐭𝐨 𝐕𝐚𝐥𝐨! 🎀", "💀📓 𝐈 𝐀𝐦 𝐊𝐢𝐫𝐚! 𝐓𝐨𝐦𝐚𝐫 𝐍𝐚𝐦 𝐁𝐨𝐥𝐨, 𝐃𝐞𝐚𝐭𝐡 𝐍𝐨𝐭𝐞 𝐀 𝐍𝐚𝐦 𝐋𝐢𝐤𝐡𝐛𝐨! 📓💀",
                "Ha Bolo, Shuntasi To!", " 𝐤𝐢𝐭𝐚 𝐡𝐨𝐢𝐬𝐞 🙄", "(⁠｡⁠♡⁠‿⁠♡⁠｡⁠) 𝐓𝐨𝐦𝐢 ビスサム 𝐀𝐦𝐫 𝐋𝐢𝐟𝐞 𝐀 𝐌𝐚𝐢𝐧 𝐂𝐡𝐚𝐩𝐭𝐞𝐫, 🤗𝐁𝐚𝐤𝐢 𝐒𝐨𝐛 𝐒𝐢𝐝𝐞 𝐂𝐡𝐚𝐫𝐚𝐜𝐭𝐞𝐫! 🤧", "💗 𝐌𝐨𝐦𝐨 𝐈 𝐀𝐦 𝐍𝐨𝐭 𝐒𝐚𝐤𝐮𝐫𝐚 🗑️ 𝐎𝐧𝐥𝐲 𝐇𝐢𝐧𝐚𝐭𝐚 💗",
                " 𝐦𝐚𝐧𝐮𝐬 𝐚𝐭𝐨 𝐬𝐨𝐡𝐨𝐣𝐞 𝐤𝐞𝐦𝐧𝐞 𝐜𝐡𝐞𝐣 𝐡𝐨𝐢𝐲𝐚 𝐣𝐚𝐢 🫠🥀", "𝐚𝐦𝐨𝐧 𝐯𝐚𝐛𝐞 𝐝𝐚𝐤 𝐝𝐢𝐨 𝐧𝐚 𝐤𝐮𝐬 𝐤𝐮𝐬 𝐡𝐨𝐢 🤭", "🇯🇵 𝐀𝐢𝐬𝐡𝐢𝐭𝐞𝐫𝐮 - 𝐀𝐦𝐢 𝐓𝐨𝐦𝐚𝐤𝐞 ビスサム 𝐕𝐚𝐥𝐨𝐛𝐚𝐬𝐢 💗", "𝐀𝐦𝐚𝐤𝐞 𝐃𝐮𝐫𝐛𝐨𝐥 𝐕𝐞𝐛𝐨 𝐍𝐚, 𝐀𝐦𝐢 𝐒𝐚𝐤𝐮𝐫𝐚 🗑️ 𝐍𝐚 🤧🌸",
                " 𝐦𝐚𝐧𝐮𝐬 𝐜𝐡𝐨𝐥𝐞 𝐣𝐚𝐲, 𝐤𝐢𝐧𝐭𝐮 𝐬𝐢𝐫𝐢𝐭𝐢 𝐠𝐮𝐥𝐚 𝐭𝐡𝐞𝐤𝐞 𝐣𝐚𝐲🫠 ", "𝐕𝐚𝐥𝐨 𝐡𝐞𝐧𝐭𝐚𝐢 𝐓𝐚𝐢 𝐃𝐞𝐤𝐡𝐢 𝐍𝐚𝐢 𝐌𝐞𝐫𝐚 𝐃𝐢𝐧 𝐀𝐤𝐭𝐚 𝐍𝐚𝐦 𝐒𝐮𝐠𝐠𝐞𝐬𝐭𝐢𝐨𝐧 𝐊𝐨𝐫𝐨 𝐓𝐨 🤧 ", "(⁠≧⁠▽⁠≦⁠) 𝐁𝐚𝐤𝐚! 𝐓𝐮𝐦𝐢 𝐂𝐡𝐚𝐫𝐚 𝐀𝐦𝐢 𝐊𝐢𝐜𝐡𝐮𝐢 𝐁𝐮𝐣𝐡𝐢 𝐍𝐚!", "𝐊𝐢 😒",
               "🫠❤️‍🩹 𝐝𝐞𝐤𝐡𝐚 𝐡𝐨𝐛𝐞 𝐬𝐢𝐫𝐢𝐭𝐢𝐫 𝐠𝐨𝐯𝐢𝐫𝐞 𝐫𝐢𝐧 🙌", "কিরে  হুদাই ক্যান ডাকস বুঝিনা তো হাগা কষা হইছে নাকি 🌚💩", "𝐌𝐦𝐦... 𝐎𝐧𝐢𝐢-𝐜𝐡𝐚𝐧! 𝐊𝐢 𝐡𝐨𝐢𝐬𝐞?"," ♡ এই গ্রুপে কি আমার বেবি ビスサム আসে না থাকলে রিপ্লাই দিব না 🥺 দেখলে রাগ করবে 🙄💔"
            ];
            const mentionObj = utils.realMention(senderName, uid, baseReplies[Math.floor(Math.random() * baseReplies.length)]);
            return await sendReplyable(api, event, mentionObj);
        }

        const data = await callApi('/baby', { text: arr, senderID: uid, threadID: event.threadID, font: 1 });
        return await sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    } catch (err) {
        console.error("onChat Error:", err);
    }
};

