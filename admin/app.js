"use strict";
// Edits mail/v1.json through GitHub's API. The rules here match the game's
// MailFeedService: a message it would skip cannot be sent from this page.
{
const API = "https://api.github.com/repos/GuppyWasShot/caravan-vantar-feed/contents/mail/v1.json";
const TOKEN_KEY = "caravan-mail-token";
const DEFAULT_SENDER = "Caravan Vantar Team";
// Starlight is missing on purpose: the game only ever sells it.
const CURRENCIES = { coins: "Coins", gold: "Gold", exp: "EXP", fabric: "Fabric", shards: "Soul Shards", metal: "Forge Hammers", hourglass: "Hourglass" };
// What the game's font can draw besides plain ASCII.
const FONT_EXTRAS = "¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýÿıŁłŒœŠšŸŽžƒˆˇˉ˘˙˚˛˜˝π–—‘’‚“”„†‡•…‰‹›€ℓ™Ω℮∂∆∏∑√∞∫≈≠≤≥◊ﬁﬂ";
const DATE = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d:[0-5]\dZ?)?$/;
const $ = (id) => document.getElementById(id);

let token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "";
let mails = [];
let editingId = null;

// Dates in the feed are UTC; the form shows the browser's own time.
const parseUtc = (text) => typeof text === "string" && DATE.test(text)
  ? Date.parse(text.length === 10 ? text + "T00:00:00Z" : text.replace(/Z?$/, "Z")) : NaN;
const toFeedDate = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
const toLocalInput = (ms) => {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const show = (ms) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function problemWith(mail) {
  for (const key of ["id", "title", "sender", "body"]) {
    if (typeof mail[key] !== "string" || !mail[key].trim()) return `The ${key} is empty.`;
  }
  const sent = parseUtc(mail.sent);
  if (!(sent > 0)) return "The send date is not valid.";
  if ("expires" in mail && !(parseUtc(mail.expires) > sent)) return "It must expire after it is sent.";
  const rewards = mail.rewards ?? [];
  if (!Array.isArray(rewards)) return "The gifts are not valid.";
  for (const reward of rewards) {
    if (!Object.hasOwn(CURRENCIES, reward?.currency_id)) return "A gift has an unknown currency.";
    if (!Number.isSafeInteger(reward.amount) || reward.amount < 1) return "Every gift needs a whole amount above 0.";
  }
  return "";
}

function stateOf(mail) {
  if (problemWith(mail)) return "broken";
  const now = Date.now();
  if ("expires" in mail && parseUtc(mail.expires) <= now) return "expired";
  return parseUtc(mail.sent) > now ? "scheduled" : "live";
}

const undrawable = (mail) => [...new Set([...mail.title + mail.sender + mail.body])]
  .filter((c) => !/[\n\x20-\x7e]/.test(c) && !FONT_EXTRAS.includes(c)).join(" ");

const giftText = (mail) => (mail.rewards ?? []).map((r) => `${Number(r.amount).toLocaleString()} ${CURRENCIES[r.currency_id] ?? r.currency_id}`).join(", ");

async function call(options = {}) {
  let response;
  try {
    response = await fetch(API, {
      ...options,
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
    });
  } catch {
    throw new Error("GitHub could not be reached. Check your connection; nothing was changed.");
  }
  if (response.ok) return response.json();
  const error = new Error({
    401: "GitHub did not accept the token. It may have expired.",
    403: "The token cannot write to this repository. It needs Contents: Read and write.",
    404: "The token cannot see the caravan-vantar-feed repository.",
  }[response.status] ?? `GitHub answered with error ${response.status}. Nothing was changed.`);
  error.status = response.status;
  throw error;
}

async function readFeed() {
  const file = await call();
  const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  let feed;
  try { feed = JSON.parse(new TextDecoder().decode(bytes)); } catch { feed = null; }
  if (feed?.version !== 1 || !Array.isArray(feed.mails)) {
    throw new Error("mail/v1.json is damaged. Restore it from its history on GitHub, then reload.");
  }
  return { feed, sha: file.sha };
}

// Applies `change` to the feed as it is now, so an edit made elsewhere is
// kept; GitHub refuses the write if the file changed in between.
async function writeFeed(message, change) {
  for (let attempt = 0; ; attempt++) {
    const { feed, sha } = await readFeed();
    change(feed.mails);
    const bytes = new TextEncoder().encode(JSON.stringify(feed, null, 2) + "\n");
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    try {
      await call({ method: "PUT", body: JSON.stringify({ message, content: btoa(binary), sha }) });
      mails = feed.mails;
      return;
    } catch (error) {
      if (error.status !== 409 || attempt === 2) throw error;
    }
  }
}

function notify(text) {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action) {
  const node = element("button", text);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function ask(title, lines, yes) {
  $("confirm-title").textContent = title;
  $("confirm-body").replaceChildren(...lines.filter(Boolean).map((line) => element("p", line)));
  $("confirm-yes").textContent = yes;
  const dialog = $("confirm");
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true }));
}

function render() {
  const sorted = [...mails].sort((a, b) => (parseUtc(b?.sent) || 0) - (parseUtc(a?.sent) || 0));
  $("empty").hidden = sorted.length > 0;
  $("list").replaceChildren(...sorted.filter((mail) => mail && typeof mail === "object").map((mail) => {
    const state = stateOf(mail);
    const item = element("li");
    const when = {
      live: "Live" + ("expires" in mail ? `, expires ${show(parseUtc(mail.expires))}` : ""),
      scheduled: `Scheduled for ${show(parseUtc(mail.sent))}`,
      expired: "Expired",
      broken: `The game skips this: ${problemWith(mail)}`,
    }[state];
    item.append(element("h3", String(mail.title)), element("p", when, `state ${state}`), element("p", String(mail.body), "body"));
    if (giftText(mail)) item.append(element("p", `Gifts: ${giftText(mail)}`));
    item.append(element("p", `From ${mail.sender}${mail.starred === true ? ", starred" : ""}`));
    const actions = element("div", undefined, "row");
    actions.append(button("Edit", () => edit(mail)), button("Copy as new", () => edit(mail, true)), button("Remove", () => remove(mail)));
    item.append(actions);
    return item;
  }));
}

function addReward(reward = { currency_id: "coins", amount: "" }) {
  const row = element("div", undefined, "reward");
  const select = element("select");
  select.setAttribute("aria-label", "Gift currency");
  for (const [id, name] of Object.entries(CURRENCIES)) select.append(new Option(name, id));
  select.value = reward.currency_id;
  const amount = element("input");
  Object.assign(amount, { type: "number", min: 1, step: 1, required: true, placeholder: "Amount", value: reward.amount });
  amount.setAttribute("aria-label", "Gift amount");
  row.append(select, amount, button("Remove", () => row.remove()));
  $("rewards").append(row);
}

function edit(mail, asNew = false) {
  editingId = mail && !asNew ? mail.id : null;
  $("form-heading").textContent = editingId ? "Edit mail" : "New mail";
  $("live-warning").hidden = !editingId || stateOf(mail) !== "live";
  $("title").value = mail?.title ?? "";
  $("sender").value = mail?.sender ?? DEFAULT_SENDER;
  $("body").value = mail?.body ?? "";
  $("sent").value = editingId && parseUtc(mail.sent) ? toLocalInput(parseUtc(mail.sent)) : "";
  $("expires").value = editingId && parseUtc(mail.expires) ? toLocalInput(parseUtc(mail.expires)) : "";
  $("starred").checked = mail?.starred === true;
  $("rewards").replaceChildren();
  for (const reward of Array.isArray(mail?.rewards) ? mail.rewards : []) addReward(reward);
  $("problem").hidden = true;
  if (mail) $("title").focus();
}

function readForm() {
  const now = Date.now();
  const original = mails.find((mail) => mail?.id === editingId);
  // An untouched date keeps its exact value; the form drops the seconds.
  const date = (id, fallback) => {
    const value = $(id).value;
    if (!value) return fallback;
    const before = parseUtc(original?.[id]);
    return before && toLocalInput(before) === value ? original[id] : toFeedDate(new Date(value).getTime());
  };
  const title = $("title").value.trim();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  const unique = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
  const mail = {
    id: editingId ?? [toFeedDate(now).slice(0, 10), slug, unique].filter(Boolean).join("-"),
    title,
    sender: $("sender").value.trim(),
    body: $("body").value.trim(),
    sent: date("sent", toFeedDate(now)),
  };
  const expires = date("expires", null);
  if (expires) mail.expires = expires;
  const rewards = [...$("rewards").children].map((row) => ({
    currency_id: row.querySelector("select").value,
    amount: Number(row.querySelector("input").value),
  }));
  if (rewards.length) mail.rewards = rewards;
  if ($("starred").checked) mail.starred = true;
  return mail;
}

async function save(event) {
  event.preventDefault();
  const mail = readForm();
  const problem = problemWith(mail) || (stateOf(mail) === "expired" ? "That expiry has already passed." : "");
  $("problem").textContent = problem;
  $("problem").hidden = !problem;
  if (problem) return;
  const scheduled = stateOf(mail) === "scheduled";
  const agreed = await ask(scheduled ? "Schedule this mail for every player?" : "Send this mail to every player?", [
    mail.title, mail.body,
    giftText(mail) ? `Gifts: ${giftText(mail)}` : "No gifts",
    undrawable(mail) ? `The game's font cannot draw: ${undrawable(mail)}` : "",
    scheduled ? `Arrives from ${show(parseUtc(mail.sent))}` : "Arrives when a player next opens the game or Mail. GitHub can take up to 15 minutes to update.",
    mail.expires ? `Expires ${show(parseUtc(mail.expires))}` : "Never expires",
    scheduled ? "The feed is public, so anyone looking can read it before then." : "Once a player has received it, it cannot be taken back.",
  ], scheduled ? "Schedule" : "Send");
  if (!agreed) return;
  const updating = editingId;
  await run(async () => {
    await writeFeed(`${updating ? "Update" : "Send"} mail: ${mail.title}`, (list) => {
      const index = list.findIndex((entry) => entry?.id === mail.id);
      if (index >= 0) list[index] = mail;
      else if (updating) throw new Error("This mail was removed somewhere else. Use Copy as new to send it again.");
      else list.push(mail);
    });
    edit(null);
    notify(scheduled ? `“${mail.title}” is scheduled.` : `“${mail.title}” is on its way. Players get it when they next open the game or Mail, once GitHub updates (up to 15 minutes).`);
  });
}

async function remove(mail) {
  const live = stateOf(mail) === "live";
  if (!await ask("Remove this mail?", [mail.title, live ? "Players who already have it keep it. Nobody else will receive it." : "Nobody else will receive it."], "Remove")) return;
  await run(async () => {
    await writeFeed(`Remove mail: ${mail.title}`, (list) => {
      const index = list.findIndex((entry) => entry?.id === mail.id);
      if (index >= 0) list.splice(index, 1);
    });
    if (editingId === mail.id) edit(null);
    notify(`“${mail.title}” was removed.`);
  });
}

// One change at a time; a failure is shown and leaves the form as it was.
async function run(action) {
  notify("Saving…");
  const buttons = [...document.querySelectorAll("#desk button")];
  buttons.forEach((b) => { b.disabled = true; });
  try { await action(); } catch (error) { notify(error.message); }
  buttons.forEach((b) => { b.disabled = false; });
  render();
}

async function connect() {
  $("connection").textContent = "Connecting…";
  try {
    mails = (await readFeed()).feed.mails;
  } catch (error) {
    $("connection").textContent = "Not connected";
    $("gate").hidden = false;
    $("desk").hidden = true;
    notify(error.message);
    return false;
  }
  $("connection").textContent = "Connected to caravan-vantar-feed";
  $("disconnect").hidden = false;
  $("gate").hidden = true;
  $("desk").hidden = false;
  notify("");
  render();
  return true;
}

$("connect").addEventListener("submit", async (event) => {
  event.preventDefault();
  token = $("token").value.trim();
  if (await connect()) {
    ($("remember").checked ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
    $("token").value = "";
  }
});
$("disconnect").addEventListener("click", () => {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  location.reload();
});
$("new").addEventListener("click", () => { edit(null); $("title").focus(); });
$("cancel").addEventListener("click", () => edit(null));
$("add-reward").addEventListener("click", () => addReward());
$("editor").addEventListener("submit", save);
$("confirm-yes").addEventListener("click", () => $("confirm").close("yes"));
$("confirm-no").addEventListener("click", () => $("confirm").close("no"));

edit(null);
if (token) connect(); else $("gate").hidden = false;
}
